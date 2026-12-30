export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

export function fmtClock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60);
}

export function weekdayCN(ts) {
  return '周' + '日一二三四五六'.charAt(new Date(ts).getDay());
}

export function fmtDateTime(ts) {
  const d = new Date(ts);
  return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

export function fmtMinutes(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  if (s < 60) return '不到 1 分钟';
  return '约 ' + Math.round(s / 60) + ' 分钟';
}
