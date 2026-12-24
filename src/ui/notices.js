import { stoMessage } from '../reports/sto.js';
import { noticeLevel } from '../reports/noticeLevels.js';
import { describe } from './diagnostics.js';

const byId = id => document.getElementById(id);
// Эти сообщения уже видны в карточке, подробностях или блоке выбора режима.
const contextual = new Set(['STO_BLOCKED', 'STO_OVERRIDE', 'CKTI_CHOICE', 'CKTI_INVALID_REGIME',
  'CKTI_NO_REGIME', 'CKTI_WATER_LIMIT', 'MANUAL_VELOCITY_OUT_OF_RANGE']);

export function formNotices(result) {
  return result.warnings.filter(item => !contextual.has(item.code) && noticeLevel(item.code) !== 'info')
    .map(item => {
      if (item.code === 'PURPOSE_PHASE_MISMATCH') {
        if (result.state.phase === 'supercritical') return 'Проверьте назначение для сверхкритической среды.';
        return result.state.region === 2 ? 'Выбран трубопровод воды. При заданных параметрах среда — пар.'
          : 'Выбран паропровод. При заданных параметрах среда — вода.';
      }
      if (item.code === 'MANUAL_PIPE_NOT_FOUND') return 'Прежний размер отсутствует. Показан автоподбор.';
      if (item.code === 'CKTI_STAR') return 'Уточните условия поставки стали со звёздочкой в справке.';
      return describe(item);
    });
}

export function renderNotices(result) {
  const warning = byId('warnings');
  const advice = byId('advice');
  const lines = result ? formNotices(result) : [];
  for (const mode of result?.modes ?? []) {
    if (mode.primary) continue;
    for (const item of mode.warnings) {
      if (item.code === 'MODE_VELOCITY_OUT_OF_RANGE' || noticeLevel(item.code) === 'info') continue;
      let text = describe(item);
      if (item.code === 'CKTI_INVALID_REGIME') {
        const reasons = { medium: 'среда', pressure: 'давление', temperature: 'температура' };
        text = 'Не подходит таблица ЦКТИ основного режима. Проверьте параметры — '
          + mode.ckti.reasons.map(key => reasons[key]).join(', ') + '.';
      }
      if (item.code === 'STO_BLOCKED' || item.code === 'STO_OVERRIDE') text = stoMessage(mode.sto);
      lines.push(mode.label + ' — ' + text);
    }
  }
  warning.hidden = !lines.length;
  warning.classList.toggle('blocked', result?.warnings.some(item => noticeLevel(item.code) === 'blocked'
    && !contextual.has(item.code)) ?? false);
  warning.replaceChildren(...lines.map(text => {
    const p = document.createElement('p');
    p.textContent = text;
    return p;
  }));
  advice.hidden = true;
  advice.replaceChildren();
  if (!result) return;
  const to747 = result.warnings.some(item => item.code === 'CKTI_747_AVAILABLE');
  if (!to747 && !result.sto?.cktiAvailable) return;
  const standard = to747 ? 'СТО 747' : 'ЦКТИ';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Перейти к ' + standard;
  button.onclick = () => {
    const select = byId('standard');
    select.value = to747 ? '747' : 'ckti';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    select.focus();
  };
  if (result.modes) advice.append('Основной режим · ');
  advice.append('По давлению и температуре доступен подбор по ' + standard + '.', button);
  advice.hidden = false;
}
