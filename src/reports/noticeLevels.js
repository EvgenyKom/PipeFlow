// Видимость сообщения в форме и его значимость для ведомости независимы.
const information = new Set(['CKTI_747_AVAILABLE', 'CKTI_ALT', 'SATURATED_LIQUID_FLASHING']);
const blocked = new Set(['STO_BLOCKED', 'CKTI_NO_REGIME', 'CKTI_INVALID_REGIME',
  'CKTI_STEAM_LIMIT', 'CKTI_STALE_VARIANT', 'CKTI_CHOICE']);

export function noticeLevel(code) {
  if (information.has(code)) return 'info';
  if (blocked.has(code)) return 'blocked';
  return 'warning';
}

export function needsReview(level) {
  return level === 'warning' || level === 'blocked';
}
