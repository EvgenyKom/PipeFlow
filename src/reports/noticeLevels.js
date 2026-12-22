import { warningMessages } from './labels.js';

// Видимость сообщения в форме и его значимость для ведомости независимы.
const information = new Set(['CKTI_747_AVAILABLE', 'CKTI_ALT', 'SATURATED_LIQUID_FLASHING']);
const blocked = new Set(['STO_BLOCKED', 'CKTI_NO_REGIME', 'CKTI_INVALID_REGIME',
  'CKTI_STEAM_LIMIT', 'CKTI_STALE_VARIANT', 'CKTI_CHOICE']);

export function noticeLevel(code) {
  if (information.has(code)) return 'info';
  if (blocked.has(code)) return 'blocked';
  return 'warning';
}

// Предложение перейти к СТО 747 относится только к работе с формой.
export function reportNotices(codes) {
  const warnings = [];
  const information = [];
  for (const code of codes) {
    if (code === 'CKTI_747_AVAILABLE') continue;
    const target = noticeLevel(code) === 'info' ? information : warnings;
    target.push(warningMessages[code] ?? code);
  }
  return { warnings, information };
}

export function needsReview(level) {
  return level === 'warning' || level === 'blocked';
}
