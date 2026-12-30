// 单例音频管理：同一时间只播一条语音；浏览器拦截自动播放时进入 blocked 状态，
// 页面会保留“听讲解”按钮让用户主动点一次。
let el = null;
let listener = null;
let token = 0;
const state = {
  src: '',
  playing: false,
  paused: false,
  blocked: false,
  error: false
};
let lastPlayAt = 0;

function ensure() {
  if (el) return el;
  el = new Audio();
  el.preload = 'auto';
  el.addEventListener('playing', () => {
    state.playing = true;
    state.paused = false;
    state.blocked = false;
    state.error = false;
    emit();
  });
  el.addEventListener('pause', () => {
    // 手动暂停或 stop 已经更新过状态；这里只处理外部原因导致的暂停
    if (!state.src || !state.playing) return;
    if (Date.now() - lastPlayAt < 500) return;
    if (el.paused && !el.ended) {
      state.playing = false;
      state.paused = true;
      emit();
    }
  });
  el.addEventListener('ended', () => {
    state.playing = false;
    state.paused = false;
    emit();
  });
  el.addEventListener('error', () => {
    if (!state.src) return;
    state.playing = false;
    state.paused = false;
    state.error = true;
    emit();
  });
  return el;
}

function emit() {
  if (listener) listener(Object.assign({}, state));
}

export const audio = {
  setListener(fn) {
    listener = fn || null;
  },

  getState() {
    return Object.assign({}, state);
  },

  play(src) {
    if (!src) return;
    const a = ensure();
    const myToken = ++token;
    lastPlayAt = Date.now();
    if (state.src !== src) {
      state.src = src;
      a.src = src;
    }
    state.playing = true;
    state.paused = false;
    state.blocked = false;
    state.error = false;
    try {
      if (a.ended) a.currentTime = 0;
    } catch (e) {
      // ignore
    }
    emit();
    let p;
    try {
      p = a.play();
    } catch (e) {
      state.playing = false;
      state.error = true;
      emit();
      return;
    }
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        if (myToken !== token) return;
        state.playing = false;
        state.paused = false;
        state.blocked = true;
        state.error = false;
        emit();
      });
    }
  },

  pause() {
    if (!el) return;
    token += 1;
    if (state.playing) {
      state.playing = false;
      state.paused = true;
      state.blocked = false;
      try {
        el.pause();
      } catch (e) {
        // ignore
      }
      emit();
    }
  },

  stop() {
    token += 1;
    if (el) {
      try {
        el.pause();
        el.currentTime = 0;
      } catch (e) {
        // ignore
      }
    }
    state.src = '';
    state.playing = false;
    state.paused = false;
    state.blocked = false;
    state.error = false;
    emit();
  },

  // 同一个音频：播放中则暂停，暂停/被拦截则继续；不同音频则切换。
  toggle(src) {
    if (!src) return;
    if (state.src === src && state.playing) {
      this.pause();
      return;
    }
    this.play(src);
  },

  isPlaying(src) {
    return state.playing && state.src === src;
  }
};
