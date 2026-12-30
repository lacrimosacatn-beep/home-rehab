import { TOPICS } from './data.js';
import { audio } from './audio.js';
import * as store from './store.js';
import { escapeHtml as esc, fmtClock, fmtDateTime, weekdayCN, fmtMinutes } from './format.js';

const appEl = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');
const REST_SEC = 20;
const CUES = {
  rest: 'assets/audio/cues/rest.mp3',
  finish: 'assets/audio/cues/finish.mp3'
};

const ICONS = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>'
};

// ---------- 基础工具 ----------
const decoratedCache = new Map();

function rawTopic(id) {
  return TOPICS.find((t) => t.id === id) || null;
}

function getTopic(id) {
  if (!rawTopic(id)) return null;
  if (decoratedCache.has(id)) return decoratedCache.get(id);
  const t = rawTopic(id);
  const decorated = Object.assign({}, t, {
    actions: t.actions.map((a) => Object.assign({}, a, {
      audioSrc: 'assets/audio/' + id + '/' + a.id + '.mp3',
      imgA: 'assets/img/' + id + '/' + a.id + '_a.png',
      imgB: 'assets/img/' + id + '/' + a.id + '_b.png'
    }))
  });
  decoratedCache.set(id, decorated);
  return decorated;
}

function findAction(topic, id) {
  return topic.actions.find((a) => a.id === id) || null;
}

function preloadImages(topic) {
  for (const a of topic.actions) {
    for (const src of [a.imgA, a.imgB]) {
      const img = new Image();
      img.src = src;
    }
  }
}

function vibrate(ms) {
  try {
    if (navigator.vibrate) navigator.vibrate(ms);
  } catch (e) {
    // ignore
  }
}

// ---------- 弹窗 ----------
let activeModalKeyHandler = null;

function closeModal() {
  if (activeModalKeyHandler) {
    document.removeEventListener('keydown', activeModalKeyHandler);
    activeModalKeyHandler = null;
  }
  modalRoot.innerHTML = '';
}

function showModal({ title, content, confirmText = '确定', cancelText = '取消', danger = false, hideCancel = false, onConfirm, onCancel }) {
  closeModal();
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <h2 id="modal-title">${esc(title)}</h2>
      <p>${esc(content)}</p>
      <div class="modal-actions">
        ${hideCancel ? '' : `<button type="button" class="modal-btn" data-modal="cancel">${esc(cancelText)}</button>`}
        <button type="button" class="modal-btn ${danger ? 'danger' : 'primary'}" data-modal="confirm">${esc(confirmText)}</button>
      </div>
    </div>`;
  modalRoot.appendChild(wrap);

  const finish = (confirmed) => {
    const cb = confirmed ? onConfirm : onCancel;
    closeModal();
    if (cb) cb();
  };
  wrap.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-modal]');
    if (btn) {
      finish(btn.dataset.modal === 'confirm');
    } else if (e.target === wrap) {
      finish(false);
    }
  });
  activeModalKeyHandler = (e) => {
    if (e.key === 'Escape') finish(false);
  };
  document.addEventListener('keydown', activeModalKeyHandler);
  const focusTarget = wrap.querySelector('[data-modal="cancel"]') || wrap.querySelector('[data-modal="confirm"]');
  if (focusTarget) focusTarget.focus({ preventScroll: true });
}

// ---------- 顶栏 ----------
function topbarHome() {
  return `
    <header class="topbar">
      <a class="brand" href="#/" data-link aria-label="回到首页">
        <span class="brand-mark" aria-hidden="true">练</span>
        <span class="brand-name">居家康复训练</span>
      </a>
      <a class="pill-link" href="#/records" data-link>我的记录</a>
    </header>`;
}

function topbarSub(title, { rightRecords = false } = {}) {
  return `
    <header class="topbar">
      <button type="button" class="icon-btn" data-action="go-back" aria-label="返回">${ICONS.back}</button>
      <h1 class="topbar-title">${esc(title)}</h1>
      ${rightRecords ? '<a class="pill-link" href="#/records" data-link>记录</a>' : '<span class="topbar-spacer"></span>'}
    </header>`;
}

function setTopbar(html) {
  document.getElementById('topbar').innerHTML = html;
}

// ---------- 路由 ----------
let navIndex = history.state && Number.isInteger(history.state.idx) ? history.state.idx : 0;
let currentCleanup = null;
let lastRenderedHash = null;

function parseRoute() {
  const raw = location.hash || '#/';
  const hash = raw.startsWith('#') ? raw.slice(1) : raw;
  const [pathPart, queryPart] = hash.replace(/^\/+/, '').split('?');
  const parts = pathPart.split('/').filter(Boolean);
  const query = new URLSearchParams(queryPart || '');
  const route = { name: 'home', query };
  if (parts[0] === 'topic' && getTopic(parts[1])) {
    route.name = 'topic';
    route.id = parts[1];
  } else if (parts[0] === 'player' && getTopic(parts[1])) {
    route.name = 'player';
    route.id = parts[1];
    route.mode = query.get('mode') === 'single' ? 'single' : 'all';
    route.index = Math.max(0, Number(query.get('index')) || 0);
  } else if (parts[0] === 'records') {
    route.name = 'records';
  } else if (parts[0] === 'safety') {
    route.name = 'safety';
  }
  return route;
}

function navigate(path, { replace = false } = {}) {
  const target = path.startsWith('#') ? path : '#' + (path.startsWith('/') ? path : '/' + path);
  if (location.hash === target) {
    window.scrollTo(0, 0);
    return;
  }
  navIndex += 1;
  const state = { idx: navIndex, path: target };
  if (replace) history.replaceState(state, '', target);
  else history.pushState(state, '', target);
  window.scrollTo(0, 0);
  render();
}

function goBack(fallback = '#/') {
  const idx = history.state && Number.isInteger(history.state.idx) ? history.state.idx : 0;
  if (idx > 0) {
    history.back();
  } else {
    navigate(fallback, { replace: true });
  }
}

function render() {
  if (currentCleanup) {
    try {
      currentCleanup();
    } catch (e) {
      console.error(e);
    }
    currentCleanup = null;
  }
  audio.stop();
  closeModal();
  appEl.classList.remove('has-bottombar');
  lastRenderedHash = location.hash || '#/';
  appEl.innerHTML = '<div id="topbar"></div><div id="view" class="view"></div>';
  const route = parseRoute();
  let cleanup = null;
  if (route.name === 'topic') cleanup = mountTopic(route.id);
  else if (route.name === 'player') cleanup = mountPlayer(route);
  else if (route.name === 'records') cleanup = mountRecords();
  else if (route.name === 'safety') cleanup = mountSafety();
  else cleanup = mountHome();
  currentCleanup = cleanup || null;
}

function onLocationChange() {
  const hash = location.hash || '#/';
  if (hash === lastRenderedHash) return;
  render();
  window.scrollTo(0, 0);
}

// ---------- 首页 ----------
function mountHome() {
  const summary = store.getSummary(Date.now());
  let recordTitle = '还没有练习记录';
  let recordSub = '选一个不舒服的地方，开始第一次';
  if (summary.last) {
    recordTitle = '上次练了：' + summary.last.topicName + (summary.last.single ? '（单练）' : '');
    recordSub = summary.todayCount > 0
      ? '今天已经练了 ' + summary.todayCount + ' 次，保持这个节奏'
      : '今天还没有练，花 10 分钟动一动';
  }
  setTopbar(topbarHome());
  const view = document.getElementById('view');
  document.title = '居家康复训练';
  view.innerHTML = `
    <section class="hero">
      <span class="eyebrow">50+ 居家运动辅助</span>
      <h1 class="hero-title">今天，想练哪里？</h1>
      <p class="hero-desc">选一个不舒服的地方，跟着语音，在家慢慢练。</p>
      <div class="hero-tags">
        <span class="tag">每次 10 到 15 分钟</span>
        <span class="tag">在家就能练</span>
      </div>
    </section>

    <a class="safety-strip" href="#/safety" data-link>
      <span class="safety-icon" aria-hidden="true">!</span>
      <span class="safety-text">训练不能代替医生诊断。疼痛明显、麻木无力、胸痛气短，请先就医。</span>
      <span class="safety-arrow" aria-hidden="true">${ICONS.arrow}</span>
    </a>

    <div class="section-head">
      <h2 class="section-title">选择不舒服的地方</h2>
      <span class="section-hint">点一下，看适合的动作</span>
    </div>

    <div class="topic-list">
      ${TOPICS.map((t) => `
        <button type="button" class="topic-card" data-action="go-topic" data-id="${t.id}">
          <span class="topic-badge" style="background:${t.tint};color:${t.color}">${esc(t.badge)}</span>
          <span class="topic-main">
            <span class="topic-name">${esc(t.name)}</span>
            <span class="topic-sub">${esc(t.subtitle)}</span>
            <span class="topic-meta">
              <span class="meta-pill">${esc(t.duration)}</span>
              <span class="meta-equip">${esc(t.equipmentShort)}</span>
            </span>
          </span>
          <span class="topic-arrow" style="color:${t.color}" aria-hidden="true">${ICONS.arrow}</span>
        </button>`).join('')}
    </div>

    <a class="record-card" href="#/records" data-link>
      <span class="record-left">
        <span class="record-kicker">我的练习</span>
        <span class="record-main">${esc(recordTitle)}</span>
        <span class="record-sub">${esc(recordSub)}</span>
      </span>
      <span class="record-right">
        <span class="record-count"><span class="record-num">${summary.weekCount}</span><span class="record-unit">次</span></span>
        <span class="record-count-label">本周</span>
      </span>
    </a>

    <p class="foot-link-wrap"><a class="foot-link" href="#/safety" data-link>训练须知与安全说明</a></p>
  `;

  const onClick = (e) => {
    const btn = e.target.closest('[data-action="go-topic"]');
    if (btn) navigate('#/topic/' + btn.dataset.id);
  };
  appEl.addEventListener('click', onClick);
  return () => appEl.removeEventListener('click', onClick);
}

// ---------- 方案页 ----------
function mountTopic(topicId) {
  const topic = getTopic(topicId);
  if (!topic) return mountHome();
  preloadImages(topic);
  document.title = topic.name + ' · 居家康复训练';
  setTopbar(topbarSub(topic.name, { rightRecords: true }));

  const view = document.getElementById('view');
  let expandedId = null;
  let lastAudio = audio.getState();

  view.innerHTML = `
    <section class="topic-hero">
      <span class="hero-badge" style="background:${topic.tint};color:${topic.color}">${esc(topic.badge)}</span>
      <div class="hero-main">
        <h1 class="topic-title">${esc(topic.name)}</h1>
        <p class="topic-subtitle">${esc(topic.subtitle)}</p>
      </div>
    </section>

    <section class="info-card">
      <div class="info-row"><span class="info-key">建议时长</span><span class="info-val info-strong">${esc(topic.duration)}</span></div>
      <div class="info-row"><span class="info-key">练习频率</span><span class="info-val">${esc(topic.frequency)}</span></div>
      <div class="info-row"><span class="info-key">需要器材</span><span class="info-val">${esc(topic.equipment)}</span></div>
    </section>

    <section class="intro-card">
      <p class="intro-text">${esc(topic.intro)}</p>
      <div class="suit-row"><span class="suit-label">适合</span><span class="suit-text">${esc(topic.suitable)}</span></div>
    </section>

    <section class="warn-card">
      <div class="warn-head"><span class="warn-icon" aria-hidden="true">!</span><h2 class="warn-title">这些情况先别练，先问医生</h2></div>
      <ul class="warn-list">${topic.seeFirst.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <p class="warn-rule">${esc(topic.rule)}</p>
    </section>

    <div class="list-head">
      <h2 class="list-title">跟练动作 <span class="list-count">${topic.actions.length} 个</span></h2>
      <p class="list-hint">点动作看步骤和注意事项</p>
    </div>

    <div id="act-list"></div>
    <div class="bottom-gap" aria-hidden="true"></div>
  `;

  const actList = document.getElementById('act-list');

  function actionBodyHTML(a) {
    return `
      <div class="act-body">
        <div class="pose-row">
          <figure class="pose-box">
            <img class="pose-img" src="${a.imgA}" alt="${esc(a.name)}起始姿势示意图" width="600" height="460" loading="lazy">
            <figcaption class="pose-label">起始</figcaption>
          </figure>
          <figure class="pose-box">
            <img class="pose-img" src="${a.imgB}" alt="${esc(a.name)}完成姿势示意图" width="600" height="460" loading="lazy">
            <figcaption class="pose-label pose-label-end">完成</figcaption>
          </figure>
        </div>

        <div class="detail-block">
          <h3 class="detail-title">这样做</h3>
          <div class="steps">
            ${a.steps.map((step, i) => `<div class="step-item"><span class="step-no">${i + 1}</span><span class="step-text">${esc(step)}</span></div>`).join('')}
          </div>
        </div>

        <div class="mini-box">
          <div class="mini-row"><span class="mini-title">呼吸</span><span class="mini-text">${esc(a.breathing)}</span></div>
          <div class="mini-row"><span class="mini-title">应该感觉</span><span class="mini-text">${esc(a.feel)}</span></div>
        </div>

        <div class="avoid-box">
          <h3 class="avoid-title">不要这样</h3>
          <ul>${a.avoid.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        </div>

        <div class="easier-box"><span class="easier-label">更简单</span><span class="easier-text">${esc(a.easier)}</span></div>

        <div class="act-actions">
          <button type="button" class="btn btn-ghost btn-small" id="listen-btn-${a.id}" data-action="toggle-audio" data-id="${a.id}">
            <span class="btn-label">听语音讲解</span>
          </button>
          <button type="button" class="btn btn-sage btn-small" data-action="start-single" data-id="${a.id}">只练这个动作</button>
        </div>
        <p class="listen-tip" id="listen-tip-${a.id}" hidden>正在播放语音讲解，可以跟着文字一起看</p>
        <p class="audio-error" id="listen-error-${a.id}" hidden>语音播放失败，请检查网络或音量后再点一次；也可以直接看文字步骤。</p>
      </div>`;
  }

  function renderList() {
    actList.innerHTML = topic.actions.map((a, i) => {
      const expanded = expandedId === a.id;
      return `
        <article class="act-card ${expanded ? 'act-open' : ''}" id="act-${a.id}">
          <button type="button" class="act-head" data-action="toggle-expand" data-id="${a.id}" aria-expanded="${expanded}">
            <img class="act-thumb" src="${a.imgB}" alt="" width="128" height="98" loading="lazy">
            <span class="act-main">
              <span class="act-no">动作 ${i + 1}</span>
              <span class="act-name">${esc(a.name)}</span>
              <span class="act-dose">${esc(a.dose)}</span>
            </span>
            <span class="act-toggle">${expanded ? '收起' : '看步骤'}</span>
          </button>
          ${expanded ? actionBodyHTML(a) : ''}
        </article>`;
    }).join('');
    syncAudioUI(lastAudio);
  }

  function syncAudioUI(s) {
    lastAudio = s || audio.getState();
    if (!expandedId) return;
    const a = findAction(topic, expandedId);
    if (!a) return;
    const btn = document.getElementById('listen-btn-' + a.id);
    if (!btn) return;
    const active = !!(lastAudio.src && lastAudio.src === a.audioSrc);
    let label = '听语音讲解';
    if (active && lastAudio.playing) label = '暂停讲解';
    else if (active && lastAudio.paused) label = '继续听讲解';
    else if (active && lastAudio.blocked) label = '点这里播放讲解';
    else if (active && lastAudio.error) label = '重新播放讲解';
    btn.querySelector('.btn-label').textContent = label;
    btn.classList.toggle('is-playing', !!(active && lastAudio.playing));
    const tip = document.getElementById('listen-tip-' + a.id);
    if (tip) tip.hidden = !(active && lastAudio.playing);
    const err = document.getElementById('listen-error-' + a.id);
    if (err) err.hidden = !(active && lastAudio.error);
  }

  function toggleExpand(id) {
    const wasExpanded = expandedId === id;
    audio.stop();
    expandedId = wasExpanded ? null : id;
    renderList();
    if (!wasExpanded) {
      requestAnimationFrame(() => {
        const card = document.getElementById('act-' + id);
        if (!card) return;
        const top = card.getBoundingClientRect().top + window.scrollY;
        if (top < 68 || top > 190) {
          window.scrollTo({ top: Math.max(0, top - 76), behavior: 'smooth' });
        }
      });
    }
  }

  const onClick = (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    if (action === 'go-back') {
      audio.stop();
      goBack('#/');
    } else if (action === 'toggle-expand') {
      toggleExpand(target.dataset.id);
    } else if (action === 'toggle-audio') {
      const a = findAction(topic, target.dataset.id);
      if (a) audio.toggle(a.audioSrc);
    } else if (action === 'start-single') {
      const a = findAction(topic, target.dataset.id);
      if (!a) return;
      audio.stop();
      navigate('#/player/' + topic.id + '?mode=single&index=' + topic.actions.indexOf(a));
    } else if (action === 'start-all') {
      audio.stop();
      navigate('#/player/' + topic.id + '?mode=all');
    }
  };

  appEl.addEventListener('click', onClick);
  audio.setListener(syncAudioUI);
  appEl.classList.add('has-bottombar');
  view.insertAdjacentHTML('beforeend', `
    <div class="bottom-bar">
      <div class="bb-info">
        <span class="bb-main">共 ${topic.actions.length} 个动作</span>
        <span class="bb-sub">${esc(topic.duration)}，跟着语音一步一步做</span>
      </div>
      <button type="button" class="btn btn-primary bb-start" data-action="start-all">开始跟练</button>
    </div>`);
  renderList();
  return () => {
    appEl.removeEventListener('click', onClick);
    audio.setListener(null);
    appEl.classList.remove('has-bottombar');
  };
}

// ---------- 跟练页 ----------
function getSideLabel(action, remaining) {
  if (!action || !action.timed || !action.switchAt) return '';
  return remaining > action.switchAt ? '第一侧' : '换另一侧';
}

function mountPlayer(route) {
  const topic = getTopic(route.id);
  if (!topic) return mountHome();
  const single = route.mode === 'single';
  let built;
  if (single) {
    const idx = Math.min(Math.max(0, Number(route.index) || 0), topic.actions.length - 1);
    built = [topic.actions[idx]];
  } else {
    built = topic.actions;
  }
  const totalSets = built.reduce((sum, a) => sum + (Number(a.sets) || 1), 0);
  preloadImages(topic);

  const view = document.getElementById('view');
  const topbarEl = document.getElementById('topbar');

  let state = 'ready';
  let actionIndex = 0;
  let setIndex = 0;
  let action = built[0];
  let timed = !!action.timed;
  let clockText = fmtClock(action.setSec);
  let progressPct = 0;
  let hint = '';
  let sideLabel = '';
  let poseAlt = false;
  let restLeft = REST_SEC;
  let restPct = 100;
  let restNextText = '';
  let doneSummary = null;

  let tickTimer = null;
  let poseTimer = null;
  let setStartAt = 0;
  let setEndAt = 0;
  let restEndAt = 0;
  let lastShown = null;
  let lastRestShown = null;
  let pastHint = false;
  let finishing = false;
  let done = false;
  let pending = null;
  const sessionStartAt = Date.now();
  let lastAudio = audio.getState();

  document.title = (single ? built[0].name : topic.name) + ' · 居家康复训练';

  function clearTimers() {
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    if (poseTimer) {
      clearInterval(poseTimer);
      poseTimer = null;
    }
  }

  function scrollTop() {
    window.scrollTo(0, 0);
  }

  function segRowHTML() {
    return `<div class="seg-row" aria-hidden="true">${built.map((a, i) => `<span class="seg ${i < actionIndex ? 'seg-done' : (i === actionIndex ? 'seg-now' : '')}"></span>`).join('')}</div>`;
  }

  function renderPlayerTopbar() {
    let left;
    let right;
    if (state === 'done') {
      left = `<span class="pt-topic">今天完成</span><span class="pt-step">${esc(topic.name)}</span>`;
      right = '';
    } else {
      left = `<span class="pt-topic">${single ? '单练一个动作' : esc(topic.name)}</span><span class="pt-step">第 ${actionIndex + 1} 个动作，共 ${built.length} 个</span>`;
      right = '<button type="button" class="pill-btn pill-btn-exit" data-action="exit-practice">结束练习</button>';
    }
    topbarEl.innerHTML = `<header class="topbar topbar-player"><div class="pt-left">${left}</div>${right}</header>`;
  }

  function readyHTML() {
    return `
      ${segRowHTML()}
      <section class="p-card">
        <div class="p-kicker">准备一下</div>
        <h1 class="p-title">${esc(action.name)}</h1>
        <div class="p-chips">
          <span class="chip chip-coral">${esc(action.dose)}</span>
          <span class="chip">${esc(action.equipment)}</span>
        </div>
        <div class="pose-row">
          <figure class="pose-box">
            <img class="pose-img" src="${action.imgA}" alt="${esc(action.name)}起始姿势示意图" width="600" height="460">
            <figcaption class="pose-label">起始</figcaption>
          </figure>
          <figure class="pose-box">
            <img class="pose-img" src="${action.imgB}" alt="${esc(action.name)}完成姿势示意图" width="600" height="460">
            <figcaption class="pose-label pose-label-end">完成</figcaption>
          </figure>
        </div>
        <div class="ready-steps">
          <h2 class="block-title">动作要点</h2>
          <div class="steps">
            ${action.steps.map((step, i) => `<div class="step-item"><span class="step-no">${i + 1}</span><span class="step-text">${esc(step)}</span></div>`).join('')}
          </div>
          <div class="ready-extra"><span class="extra-key">呼吸</span><span class="extra-val">${esc(action.breathing)}</span></div>
          <div class="ready-extra"><span class="extra-key">更简单</span><span class="extra-val">${esc(action.easier)}</span></div>
        </div>
        <p class="audio-error" id="explain-error" hidden>语音暂时没播出来，请检查网络或手机音量后再试，也可以直接看文字要点。</p>
        <p class="audio-blocked" id="explain-blocked" hidden>浏览器拦截了自动播放，点下面的“点这里听讲解”就能听。</p>
      </section>`;
  }

  function doingHTML() {
    const showA = !timed;
    const showB = timed;
    return `
      ${segRowHTML()}
      <section class="p-card doing-card">
        <div class="doing-top">
          <div class="doing-title">
            <h1 class="doing-name">${esc(action.name)}</h1>
            <div class="doing-dose">${esc(action.dose)}</div>
          </div>
          <span class="doing-set">第 ${setIndex + 1} 组，共 ${action.sets} 组</span>
        </div>
        <div class="doing-visual">
          <img class="doing-img pose-a ${showA ? 'show' : ''}" id="pose-a" src="${action.imgA}" alt="${esc(action.name)}示意图" width="600" height="460">
          <img class="doing-img pose-b ${showB ? 'show' : ''}" id="pose-b" src="${action.imgB}" alt="" width="600" height="460" aria-hidden="true">
          <span class="side-chip" id="side-chip" ${sideLabel ? '' : 'hidden'}>${esc(sideLabel || '第一侧')}</span>
        </div>
        <div class="timer-wrap">
          <div class="timer" id="timer">${clockText}</div>
          <div class="timer-sub">${timed ? '保持住，时间到会自动进入休息' : '建议用时 ' + action.setSec + ' 秒，按自己的节奏来'}</div>
        </div>
        <div class="bar-track"><div class="bar-fill" id="bar-fill" style="width:${progressPct}%"></div></div>
        <div class="doing-hint" id="doing-hint">${esc(hint)}</div>
      </section>`;
  }

  function restHTML() {
    return `
      ${segRowHTML()}
      <section class="p-card rest-card">
        <div class="rest-kicker">休息一下</div>
        <div class="rest-ring" id="rest-ring" style="--pct:${restPct}">
          <div class="rest-ring-inner"><span class="rest-num" id="rest-num">${restLeft}</span><span class="rest-unit">秒</span></div>
        </div>
        <h1 class="rest-next" id="rest-next">${esc(restNextText)}</h1>
        <div class="bar-track rest-track"><div class="bar-fill rest-fill" id="rest-bar" style="width:${restPct}%"></div></div>
        <p class="rest-tip">慢慢呼吸，肩膀放松。时间到会自动继续。</p>
        <button type="button" class="btn btn-ghost p-skip-btn" data-action="skip-rest">跳过休息</button>
      </section>`;
  }

  function doneHTML() {
    const s = doneSummary;
    return `
      <section class="p-card done-card">
        <div class="done-mark" aria-hidden="true">✓</div>
        <h1 class="p-title done-title">今天练完了</h1>
        <p class="done-sub">${s.single ? '单练了「' + esc(s.actionName) + '」' : esc(s.topicName)}</p>
        <div class="done-stats">
          <div class="done-stat"><span class="done-num">${s.actions}</span><span class="done-label">个动作</span></div>
          <span class="done-divider"></span>
          <div class="done-stat"><span class="done-num">${s.sets}</span><span class="done-label">组</span></div>
          <span class="done-divider"></span>
          <div class="done-stat"><span class="done-num">${s.minutes}</span><span class="done-label">分钟</span></div>
        </div>
        <p class="done-note">已经记在本机记录里，不用登录，也不会上传。</p>
        <p class="done-tip">今天的感觉怎么样？如果疼痛比练前明显加重，下次先减量或咨询医生。</p>
      </section>`;
  }

  function bottomBarHTML() {
    if (state === 'ready') {
      return `
        <div class="bottom-bar">
          <button type="button" class="btn btn-ghost bb-side" id="explain-btn" data-action="toggle-explain"><span class="btn-label">听讲解</span></button>
          <button type="button" class="btn btn-primary bb-main" data-action="start-set">开始第 1 组</button>
        </div>`;
    }
    if (state === 'doing') {
      return `
        <div class="bottom-bar">
          <button type="button" class="btn ${timed ? 'btn-sage' : 'btn-primary'} bb-main" data-action="finish-set">完成这一组</button>
        </div>`;
    }
    if (state === 'done') {
      return `
        <div class="bottom-bar">
          <button type="button" class="btn btn-ghost bb-side" data-action="restart">再练一次</button>
          <button type="button" class="btn btn-primary bb-main" data-action="go-home">回到首页</button>
        </div>`;
    }
    return '';
  }

  function syncExplainUI(s) {
    lastAudio = s || audio.getState();
    if (state !== 'ready') return;
    const btn = view.querySelector('#explain-btn');
    if (!btn) return;
    const active = !!(lastAudio.src && lastAudio.src === action.audioSrc);
    let label = '听讲解';
    if (active && lastAudio.playing) label = '暂停讲解';
    else if (active && lastAudio.paused) label = '继续听讲解';
    else if (active && lastAudio.blocked) label = '点这里听讲解';
    else if (active && lastAudio.error) label = '重新播放讲解';
    btn.querySelector('.btn-label').textContent = label;
    btn.classList.toggle('is-playing', !!(active && lastAudio.playing));
    const err = view.querySelector('#explain-error');
    if (err) err.hidden = !(active && lastAudio.error);
    const blocked = view.querySelector('#explain-blocked');
    if (blocked) blocked.hidden = !(active && lastAudio.blocked);
  }

  function onAudioState(s) {
    lastAudio = s;
    syncExplainUI(s);
  }

  function renderPhase() {
    renderPlayerTopbar();
    if (state === 'ready') view.innerHTML = readyHTML();
    else if (state === 'doing') view.innerHTML = doingHTML();
    else if (state === 'rest') view.innerHTML = restHTML();
    else view.innerHTML = doneHTML();
    view.insertAdjacentHTML('beforeend', bottomBarHTML());
    appEl.classList.toggle('has-bottombar', state === 'ready' || state === 'doing' || state === 'done');
    if (state === 'ready') syncExplainUI(lastAudio);
  }

  function enterReady(index, autoplay = true) {
    clearTimers();
    finishing = false;
    pending = null;
    actionIndex = index;
    action = built[index];
    setIndex = 0;
    timed = !!action.timed;
    state = 'ready';
    clockText = fmtClock(action.setSec);
    progressPct = 0;
    hint = '';
    sideLabel = '';
    poseAlt = false;
    restLeft = REST_SEC;
    restPct = 100;
    lastShown = null;
    pastHint = false;
    renderPhase();
    scrollTop();
    if (autoplay) audio.play(action.audioSrc);
  }

  function startSet() {
    if (state !== 'ready') return;
    beginSet(setIndex);
  }

  function beginSet(idx) {
    clearTimers();
    audio.stop();
    state = 'doing';
    pending = null;
    setIndex = idx;
    timed = !!action.timed;
    const now = Date.now();
    setStartAt = now;
    setEndAt = timed ? now + action.setSec * 1000 : 0;
    pastHint = false;
    finishing = false;
    lastShown = null;
    clockText = fmtClock(timed ? action.setSec : 0);
    progressPct = 0;
    hint = timed
      ? '保持住，自然呼吸'
      : (action.perSide ? '一侧做完再做另一侧，完成后点下方按钮' : '按自己的节奏做，完成了点下方按钮');
    sideLabel = timed ? getSideLabel(action, action.setSec) : '';
    poseAlt = false;
    renderPhase();
    scrollTop();
    tickTimer = setInterval(tick, 500);
    if (!timed) startPoseLoop();
  }

  function startPoseLoop() {
    if (poseTimer) clearInterval(poseTimer);
    poseTimer = setInterval(() => {
      if (state !== 'doing' || timed) return;
      poseAlt = !poseAlt;
      const a = view.querySelector('#pose-a');
      const b = view.querySelector('#pose-b');
      if (a && b) {
        a.classList.toggle('show', !poseAlt);
        b.classList.toggle('show', poseAlt);
      }
    }, 1300);
  }

  function updateDoingDom() {
    const timerEl = view.querySelector('#timer');
    if (timerEl) timerEl.textContent = clockText;
    const bar = view.querySelector('#bar-fill');
    if (bar) bar.style.width = progressPct + '%';
    const hintEl = view.querySelector('#doing-hint');
    if (hintEl) hintEl.textContent = hint;
    const sideEl = view.querySelector('#side-chip');
    if (sideEl) {
      sideEl.textContent = sideLabel || '';
      sideEl.hidden = !sideLabel;
    }
  }

  function updateRestDom() {
    const num = view.querySelector('#rest-num');
    if (num) num.textContent = String(restLeft);
    const bar = view.querySelector('#rest-bar');
    if (bar) bar.style.width = restPct + '%';
    const ring = view.querySelector('#rest-ring');
    if (ring) ring.style.setProperty('--pct', String(restPct));
  }

  function tick() {
    if (state === 'doing') {
      const now = Date.now();
      if (timed) {
        const remainMs = setEndAt - now;
        if (remainMs <= 0) {
          finishSet();
          return;
        }
        const remaining = Math.ceil(remainMs / 1000);
        const pct = Math.min(100, Math.max(0, ((action.setSec - remaining) / action.setSec) * 100));
        const side = getSideLabel(action, remaining);
        if (remaining !== lastShown || side !== sideLabel) {
          lastShown = remaining;
          clockText = fmtClock(remaining);
          progressPct = pct;
          sideLabel = side;
          updateDoingDom();
        }
      } else {
        const elapsed = Math.max(0, Math.floor((now - setStartAt) / 1000));
        let changed = false;
        if (elapsed !== lastShown) {
          lastShown = elapsed;
          clockText = fmtClock(elapsed);
          changed = true;
        }
        if (elapsed >= action.setSec && !pastHint) {
          pastHint = true;
          hint = '到建议时间了，完成这组请点下方按钮';
          changed = true;
          vibrate(20);
        }
        const pct = Math.min(100, (Math.min(elapsed, action.setSec) / action.setSec) * 100);
        if (changed || pct !== progressPct) {
          progressPct = pct;
          updateDoingDom();
        }
      }
      return;
    }
    if (state === 'rest') {
      const leftMs = restEndAt - Date.now();
      if (leftMs <= 0) {
        proceedFromRest();
        return;
      }
      const left = Math.ceil(leftMs / 1000);
      if (left !== lastRestShown) {
        lastRestShown = left;
        restLeft = left;
        restPct = Math.round((left / REST_SEC) * 100);
        updateRestDom();
      }
    }
  }

  function finishSet() {
    if (state !== 'doing' || finishing) return;
    finishing = true;
    clearTimers();
    audio.stop();
    const lastSetOfAction = setIndex + 1 >= action.sets;
    const lastAction = actionIndex >= built.length - 1;
    if (lastSetOfAction && lastAction) {
      finishSession();
      return;
    }
    const nextActionIndex = lastSetOfAction ? actionIndex + 1 : actionIndex;
    const nextSetIndex = lastSetOfAction ? 0 : setIndex + 1;
    pending = { actionIndex: nextActionIndex, setIndex: nextSetIndex, newAction: lastSetOfAction };
    state = 'rest';
    restLeft = REST_SEC;
    restPct = 100;
    restNextText = lastSetOfAction
      ? '休息一下，接下来练「' + built[nextActionIndex].name + '」'
      : '休息一下，接下来做第 ' + (nextSetIndex + 1) + ' 组';
    restEndAt = Date.now() + REST_SEC * 1000;
    lastRestShown = REST_SEC;
    renderPhase();
    scrollTop();
    tickTimer = setInterval(tick, 500);
    audio.play(CUES.rest);
  }

  function proceedFromRest() {
    if (state !== 'rest' || !pending) return;
    clearTimers();
    audio.stop();
    const p = pending;
    if (p.newAction) {
      enterReady(p.actionIndex);
    } else {
      beginSet(p.setIndex);
    }
  }

  function finishSession() {
    if (done) return;
    done = true;
    clearTimers();
    const seconds = Math.max(1, Math.round((Date.now() - sessionStartAt) / 1000));
    store.addRecord({
      ts: Date.now(),
      topicId: topic.id,
      topicName: topic.name,
      single,
      actionName: single ? built[0].name : '',
      actions: built.length,
      sets: totalSets,
      seconds
    });
    doneSummary = {
      actions: built.length,
      sets: totalSets,
      seconds,
      minutes: Math.max(1, Math.round(seconds / 60)),
      topicName: topic.name,
      actionName: built[0].name,
      single
    };
    state = 'done';
    renderPhase();
    scrollTop();
    audio.play(CUES.finish);
    vibrate(30);
  }

  function restart() {
    if (state !== 'done') return;
    audio.stop();
    done = false;
    pending = null;
    doneSummary = null;
    enterReady(0);
  }

  function exitToTopic() {
    audio.stop();
    const fallback = '#/topic/' + topic.id;
    const idx = history.state && Number.isInteger(history.state.idx) ? history.state.idx : 0;
    if (idx > 0) history.back();
    else navigate(fallback, { replace: true });
  }

  function exitPractice() {
    if (state === 'done') {
      navigate('#/', { replace: true });
      return;
    }
    const curState = state;
    const wasExplaining = curState === 'ready' && audio.isPlaying(action.audioSrc);
    clearTimers();
    audio.stop();
    showModal({
      title: '结束这次练习？',
      content: '已经做了的进度不会记入练习记录。',
      confirmText: '结束',
      cancelText: '继续练',
      danger: true,
      onConfirm: exitToTopic,
      onCancel: () => {
        if (curState === 'ready') {
          if (wasExplaining) audio.play(action.audioSrc);
          return;
        }
        if (state === 'doing' || state === 'rest') {
          tickTimer = setInterval(tick, 500);
          if (state === 'doing' && !timed) startPoseLoop();
          tick();
        }
      }
    });
  }

  const onClick = (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const act = target.dataset.action;
    if (act === 'toggle-explain') {
      if (state === 'ready') audio.toggle(action.audioSrc);
    } else if (act === 'start-set') {
      startSet();
    } else if (act === 'finish-set') {
      if (state === 'doing') finishSet();
    } else if (act === 'skip-rest') {
      proceedFromRest();
    } else if (act === 'restart') {
      restart();
    } else if (act === 'go-home') {
      navigate('#/', { replace: true });
    } else if (act === 'exit-practice') {
      exitPractice();
    }
  };

  audio.setListener(onAudioState);
  appEl.addEventListener('click', onClick);
  enterReady(0);

  return () => {
    clearTimers();
    appEl.removeEventListener('click', onClick);
    audio.setListener(null);
    appEl.classList.remove('has-bottombar');
  };
}

// ---------- 记录页 ----------
function mountRecords() {
  setTopbar(topbarSub('我的练习记录'));
  document.title = '我的练习记录 · 居家康复训练';
  const now = Date.now();
  const summary = store.getSummary(now);
  const flags = store.getDayFlags(now, 14);
  const lookup = {};
  for (const t of TOPICS) lookup[t.id] = t;
  const records = store.getRecords().map((r) => {
    const topic = lookup[r.topicId] || {};
    const meta = r.single
      ? '单练 ' + (r.actionName || '') + '，' + (Number(r.sets) || 1) + ' 组'
      : '完成 ' + (Number(r.actions) || 0) + ' 个动作，' + (Number(r.sets) || 0) + ' 组';
    return {
      badge: topic.badge || '练',
      tint: topic.tint || '#E1EEE8',
      color: topic.color || '#2F5D52',
      topicName: r.topicName || '居家训练',
      single: !!r.single,
      when: fmtDateTime(r.ts) + ' ' + weekdayCN(r.ts),
      meta,
      duration: fmtMinutes(r.seconds)
    };
  });
  const weekMinutes = summary.weekCount > 0 ? Math.max(1, Math.round(summary.weekSeconds / 60)) : 0;
  const totalMinutes = summary.totalCount > 0 ? Math.max(1, Math.round(summary.totalSeconds / 60)) : 0;

  const view = document.getElementById('view');
  view.innerHTML = `
    <section class="rec-head">
      <h1 class="rec-title">我的练习记录</h1>
      <p class="rec-note">只保存在这台设备的浏览器里，不会上传，也不需要登录。</p>
    </section>

    <section class="stat-card">
      <div class="stat-cell"><div class="stat-num">${summary.weekCount}</div><div class="stat-label">本周次数</div></div>
      <span class="stat-divider"></span>
      <div class="stat-cell"><div class="stat-num">${summary.totalCount}</div><div class="stat-label">累计次数</div></div>
      <span class="stat-divider"></span>
      <div class="stat-cell"><div class="stat-num">${totalMinutes}</div><div class="stat-label">累计分钟</div></div>
    </section>

    <section class="day-card">
      <h2 class="day-title">最近 14 天</h2>
      <div class="day-grid">
        ${flags.map((f) => `<div class="day-item ${f.done ? 'day-done' : ''} ${f.isToday ? 'day-today' : ''}"><span class="day-week">${f.weekday}</span><span class="day-num">${f.day}</span><span class="day-mark">${f.done ? '✓' : ''}</span></div>`).join('')}
      </div>
    </section>

    ${records.length ? `
      <div class="list-head list-head-row">
        <h2 class="list-title">练习明细</h2>
        <span class="list-count">共 ${summary.totalCount} 次</span>
      </div>
      <div class="record-list">
        ${records.map((r) => `
          <div class="record-row">
            <span class="row-badge" style="background:${r.tint};color:${r.color}">${esc(r.badge)}</span>
            <div class="row-main">
              <div class="row-name">${esc(r.topicName)}${r.single ? '<span class="row-single">单练</span>' : ''}</div>
              <div class="row-when">${esc(r.when)}</div>
              <div class="row-meta">${esc(r.meta)}，${esc(r.duration)}</div>
            </div>
          </div>`).join('')}
      </div>
      <button type="button" class="clear-btn" data-action="clear-all">清空本机记录</button>
      <p class="rec-local-note">本周累计约 ${weekMinutes} 分钟。换浏览器、换手机或清除浏览器数据后，记录不会同步。</p>
    ` : `
      <section class="empty-card">
        <div class="empty-icon" aria-hidden="true">练</div>
        <h2 class="empty-title">还没有练习记录</h2>
        <p class="empty-desc">选一个不舒服的地方，练完一次就会记在这里。</p>
        <a class="btn btn-primary empty-btn" href="#/" data-link>去选一个练习</a>
      </section>`}
  `;

  const onClick = (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    if (target.dataset.action === 'go-back') {
      goBack('#/');
    } else if (target.dataset.action === 'clear-all') {
      showModal({
        title: '清空练习记录？',
        content: '只清空这台设备浏览器里的记录，不影响以后继续练。',
        confirmText: '清空',
        cancelText: '先留着',
        danger: true,
        onConfirm: () => {
          store.clearRecords();
          render();
          window.scrollTo(0, 0);
        }
      });
    }
  };
  appEl.addEventListener('click', onClick);
  return () => appEl.removeEventListener('click', onClick);
}

// ---------- 安全说明页 ----------
function mountSafety() {
  setTopbar(topbarSub('训练须知与安全说明'));
  document.title = '训练须知与安全说明 · 居家康复训练';
  const view = document.getElementById('view');
  view.innerHTML = `
    <section class="s-head">
      <h1 class="s-title">先看这些，再开始练</h1>
      <p class="s-lead">这套内容面向 50 到 65 岁、能自己走动的朋友。动作以安全、缓慢、在家能做为原则。它不是诊断，也不是治疗方案。</p>
    </section>

    <section class="s-card danger-card">
      <h2 class="s-card-title">出现这些情况，先别练，尽快就医</h2>
      <ul class="danger-list">
        <li>胸痛、胸闷、气短、出冷汗，或心慌明显</li>
        <li>突然剧烈疼痛，或受伤后不能站立、不能走路</li>
        <li>手臂或腿明显麻木、无力，拿不住东西，走路拖步</li>
        <li>大小便控制异常，或会阴部麻木</li>
        <li>关节明显红肿、发热，或伴有发烧</li>
        <li>头晕、眼前发黑、站立不稳，或休息后疼痛仍持续加重</li>
      </ul>
      <p class="danger-note">拿不准能不能练，就先问医生或康复师。</p>
    </section>

    <section class="s-card">
      <h2 class="s-card-title">开始前</h2>
      <ol class="s-list">
        <li class="s-item"><span class="s-dot">1</span><span class="s-text">疼痛原因还不清楚，或正在急性疼痛期，先请医生或康复师评估。</span></li>
        <li class="s-item"><span class="s-dot">2</span><span class="s-text">找一把稳固、不滑、不带轮子的椅子。地面清空，穿防滑鞋或防滑袜。</span></li>
        <li class="s-item"><span class="s-dot">3</span><span class="s-text">站立动作旁边要有墙、桌子或椅背可以扶。刚吃完饭先休息半小时。</span></li>
      </ol>
    </section>

    <section class="s-card">
      <h2 class="s-card-title">练习时怎么把握强度</h2>
      <ol class="s-list">
        <li class="s-item"><span class="s-dot">1</span><span class="s-text">动作慢，配合呼吸，不要憋气。用力时呼气，还原时吸气。</span></li>
        <li class="s-item"><span class="s-dot">2</span><span class="s-text">第一次练可以从 1 组开始，适应几天后再加到 2 组。宁可少做，不要硬撑。</span></li>
        <li class="s-item"><span class="s-dot">3</span><span class="s-text">疼痛按 0 到 10 分算。轻微酸胀、不超过 3 分可以继续；超过 3 分、越练越痛就停下。</span></li>
        <li class="s-item"><span class="s-dot">4</span><span class="s-text">练完半小时内疼痛通常会缓解，第二天不明显加重。否则下次减量，或咨询医生。</span></li>
      </ol>
    </section>

    <section class="s-card">
      <h2 class="s-card-title">关于体态和“矫正”</h2>
      <p class="s-para">骨盆前倾、圆肩驼背都很常见，不等于生病，也不一定引起疼痛。目前研究对“矫正体态就能治好疼痛”的看法并不一致。</p>
      <p class="s-para">所以这里的训练重点放在：让关节活动开、让周围肌肉更有力、让日常动作更省力。我们不承诺改变外形，也不承诺治愈疼痛。</p>
    </section>

    <section class="s-card">
      <h2 class="s-card-title">内容依据</h2>
      <p class="s-para">动作和注意事项根据以下公开康复资料整理，并结合居家场景做了简化：</p>
      <ul class="src-list">
        <li>世界卫生组织《关于身体活动和久坐行为的指南》（2020）</li>
        <li>英国 NHS 多家医院的患者康复指导，包括颈部疼痛、肩周炎、膝髋骨关节炎、下背痛和肩袖问题</li>
        <li>美国 UCSF 骨科与运动康复肩部力量训练资料，以及 Mass General、AAOS 的肩髋训练资料</li>
        <li>骨盆姿态与腰痛、运动干预效果的系统综述和荟萃分析</li>
      </ul>
      <p class="src-note">完整来源链接和每条内容的对应关系见项目仓库里的 <code>CONTENT_SOURCES.md</code>。内容尚未经过执业康复治疗师逐条审校，正式上线前建议请专业人士审核。</p>
    </section>

    <section class="s-card">
      <h2 class="s-card-title">隐私说明</h2>
      <p class="s-para">不需要登录，不收集姓名、手机号、头像，不请求定位、相册或麦克风权限。练习记录只保存在当前浏览器的本地存储里，不会上传到任何服务器；换浏览器、换设备或清除浏览器数据后，记录不会同步。</p>
    </section>

    <p class="s-foot">本页面仅作居家运动辅助，不构成医疗诊断、治疗或用药建议。若症状持续、加重或反复，请及时就医。</p>
  `;

  const onClick = (e) => {
    const target = e.target.closest('[data-action]');
    if (target && target.dataset.action === 'go-back') goBack('#/');
  };
  appEl.addEventListener('click', onClick);
  return () => appEl.removeEventListener('click', onClick);
}

// ---------- 启动 ----------
function boot() {
  if (!location.hash) {
    history.replaceState({ idx: 0, path: '#/' }, '', '#/');
  } else if (!(history.state && Number.isInteger(history.state.idx))) {
    history.replaceState({ idx: 0, path: location.hash }, '', location.hash);
  }
  navIndex = history.state && Number.isInteger(history.state.idx) ? history.state.idx : 0;

  window.addEventListener('popstate', onLocationChange);
  window.addEventListener('hashchange', onLocationChange);

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-link]');
    if (!a) return;
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(a.getAttribute('href'));
  });

  render();
}

boot();
