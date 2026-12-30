// 训练记录只保存在当前浏览器的 localStorage 里，不上传、不关联账号。
const KEY = 'rehab_records_web_v1';
const MAX_RECORDS = 80;

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

export function dateKey(ts) {
  const d = new Date(ts);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

export function startOfDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// 周一为一周的开始
export function startOfWeek(ts) {
  const d = new Date(startOfDay(ts));
  const day = d.getDay();
  const diff = day === 0 ? 6 : day - 1;
  d.setDate(d.getDate() - diff);
  return d.getTime();
}

export function getRecords() {
  let list = [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) list = JSON.parse(raw);
  } catch (e) {
    list = [];
  }
  return Array.isArray(list) ? list : [];
}

function save(list) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch (e) {
    // 浏览器禁用存储或空间已满时，不打断训练流程
  }
}

export function addRecord(rec) {
  const list = getRecords();
  const item = Object.assign({
    id: String(rec.ts || Date.now()) + '_' + Math.floor(Math.random() * 1000),
    ts: Date.now(),
    topicId: '',
    topicName: '',
    single: false,
    actionName: '',
    actions: 0,
    sets: 0,
    seconds: 0
  }, rec);
  list.unshift(item);
  if (list.length > MAX_RECORDS) list.length = MAX_RECORDS;
  save(list);
  return item;
}

export function clearRecords() {
  try {
    window.localStorage.removeItem(KEY);
  } catch (e) {
    // ignore
  }
}

export function getSummary(now) {
  const ts = now || Date.now();
  const list = getRecords();
  const today = dateKey(ts);
  const weekStart = startOfWeek(ts);
  let todayCount = 0;
  let weekCount = 0;
  let totalSeconds = 0;
  let weekSeconds = 0;
  for (const r of list) {
    const rTs = Number(r.ts) || 0;
    const sec = Math.max(0, Number(r.seconds) || 0);
    totalSeconds += sec;
    if (dateKey(rTs) === today) todayCount += 1;
    if (rTs >= weekStart) {
      weekCount += 1;
      weekSeconds += sec;
    }
  }
  return {
    totalCount: list.length,
    todayCount,
    weekCount,
    totalSeconds,
    weekSeconds,
    last: list.length ? list[0] : null
  };
}

export function getDayFlags(now, days) {
  const n = days || 14;
  const flags = [];
  const todayStart = new Date(now || Date.now());
  todayStart.setHours(0, 0, 0, 0);
  const trained = {};
  for (const r of getRecords()) trained[dateKey(Number(r.ts) || 0)] = true;
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(todayStart.getTime());
    d.setDate(d.getDate() - i);
    const key = dateKey(d.getTime());
    flags.push({
      key,
      day: d.getDate(),
      weekday: '日一二三四五六'.charAt(d.getDay()),
      done: !!trained[key],
      isToday: i === 0
    });
  }
  return flags;
}
