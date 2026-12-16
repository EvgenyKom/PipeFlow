import limits from '../data/stoLimits.json' with { type: 'json' };
import { pressureFromPa } from '../units/pressure.js';

const mpa = pa => String(pressureFromPa(pa, 'mpa')).replace('.', ',') + ' МПа';

export function tableLimits(number) {
  const rule = limits.tables[number];
  const pressure = rule.maxPressurePa == null
    ? '< ' + mpa(limits.pressureExclusivePa) : '≤ ' + mpa(rule.maxPressurePa);
  return 'Ризб ' + pressure + ' · t ≤ ' + rule.maxTemperatureC + ' °C · п. ' + rule.section;
}

export function generalMessage(general) {
  const causes = [];
  if (general.pressure) causes.push('Рабочее избыточное давление должно быть ниже ' + mpa(limits.pressureExclusivePa) + '.');
  if (general.temperature) causes.push('Температура превышает ' + limits.maxTemperatureC + ' °C.');
  return causes.length ? limits.standard + ' не поддерживается при этих параметрах (раздел 1). '
    + causes.join(' ') : '';
}

export function stoMessage(sto) {
  if (!sto?.excludedIds.length) return '';
  const general = generalMessage(sto.general);
  if (general) return general;
  const tables = sto.rejected.map(({ number, pressure, temperature }) => {
    const rule = limits.tables[number];
    const reasons = [];
    if (pressure) reasons.push('Ризб > ' + mpa(rule.maxPressurePa));
    if (temperature) reasons.push('t > ' + rule.maxTemperatureC + ' °C');
    return 'табл. ' + number + ' (' + reasons.join(', ') + ')';
  });
  return 'За пределами условий ' + limits.standard + ' — ' + tables.join(', ') + '.';
}
