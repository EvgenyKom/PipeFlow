import { cubicMetersPerSecondToPerHour, kgPerSecondToTonnesPerHour } from '../units/flow.js';
import { metersToMillimeters } from '../units/length.js';
import { pressureFromPa } from '../units/pressure.js';
import { kelvinToCelsius } from '../units/temperature.js';
import { number, mm, pipeSize } from './format.js';
import { phases, velocityStatus, warningMessages } from '../reports/labels.js';
import { stoMessage } from '../reports/sto.js';

const byId = id => document.getElementById(id);

export function clearResult() {
  byId('stoNotice').hidden = true;
  byId('result').hidden = true;
  for (const id of ['selected', 'selectionMode', 'acceptance', 'selectionInfo', 'pipeCaption',
    'pipeOuter', 'pipeWall', 'velocity', 'q', 'density', 'pabs', 'stateInfo', 'lineInfo']) {
    byId(id).textContent = '';
  }
}

function displayLimits(sto) {
  const panel = byId('stoNotice');
  panel.hidden = !sto?.excludedIds.length;
  byId('stoOverride').checked = Boolean(sto?.override);
  if (panel.hidden) return;
  panel.classList.toggle('blocked', sto.blocked);
  let title = 'Исключено типоразмеров по условиям СТО — ' + sto.excludedIds.length;
  if (sto.blocked) title = sto.manualExcluded ? 'Выбранный вручную размер вне условий СТО' : 'Подбор труб приостановлен';
  if (sto.override) title = warningMessages.STO_OVERRIDE;
  byId('stoTitle').textContent = title;
  byId('stoReasons').textContent = stoMessage(sto);
}

// Средние 60 % шкалы соответствуют заданному интервалу. Дальние значения ограничены краями.
export function speedPosition(speed, { minMS, maxMS }) {
  if (minMS === maxMS) return speed === minMS ? 50 : speed < minMS ? 0 : 100;
  return Math.max(0, Math.min(100, 20 + 60 * ((speed - minMS) / (maxMS - minMS))));
}

function renderGauge(result) {
  const { selected, velocityRange } = result;
  const gauge = byId('speedGauge');
  gauge.hidden = !selected;
  if (!selected) return;
  const { minMS, maxMS } = velocityRange;
  const label = value => String(value).replace('.', ',');
  byId('speedMin').textContent = label(minMS) + ' м/с';
  byId('speedMax').textContent = label(maxMS) + ' м/с';
  gauge.style.setProperty('--speed', speedPosition(selected.velocityMS, velocityRange) + '%');
  gauge.setAttribute('aria-label', 'Скорость ' + number(selected.velocityMS, 3)
    + ' м/с. Диапазон ' + label(minMS) + '–' + label(maxMS) + ' м/с. ' + velocityStatus(selected, result));
}

export function renderResult(result, values) {
  const { selected, state, diameterRange, selectionMode } = result;
  const manual = selectionMode === 'manual';
  const blocked = result.sto?.blocked;
  displayLimits(result.sto);
  renderGauge(result);
  const title = byId('selected');
  title.classList.toggle('empty', !selected);
  title.textContent = blocked ? 'Подбор приостановлен' : selected ? pipeSize(selected) : 'Нет подходящего размера';
  byId('scheme').style.visibility = selected ? 'visible' : 'hidden';
  byId('acceptance').hidden = !selected;
  if (selected) {
    const unit = document.createElement('span');
    unit.textContent = 'мм';
    title.append(' ', unit);
    byId('pipeCaption').textContent = `dвн ${mm(selected.innerDiameterM)} мм`;
    byId('pipeOuter').textContent = `D ${mm(selected.outerDiameterM)} мм`;
    byId('pipeWall').textContent = `s ${mm(selected.wallThicknessM)} мм`;
    byId('acceptance').classList.toggle('outside', !selected.velocityAccepted);
    byId('acceptance').textContent = selected.velocityAccepted ? '✓ В диапазоне скоростей' : velocityStatus(selected, result);
  }
  byId('selectionMode').textContent = blocked ? 'Ограничения СТО' : manual ? 'Ручной выбор' : 'Автоподбор';
  byId('autoSelect').hidden = !manual && !(blocked && result.rows.length);
  const lo = number(metersToMillimeters(diameterRange.minM), 1);
  const hi = number(metersToMillimeters(diameterRange.maxM), 1);
  byId('selectionInfo').textContent = `Требуемый внутренний диаметр ${lo}–${hi} мм`;
  byId('velocity').textContent = selected ? number(selected.velocityMS, 3) : '—';
  byId('q').textContent = number(cubicMetersPerSecondToPerHour(result.volumeFlowM3S));
  byId('density').textContent = number(state.densityKgM3);
  byId('pabs').textContent = number(pressureFromPa(state.pressureAbsPa, 'mpa'), 6);
  byId('stateInfo').textContent = [
    phases[state.phase], number(kelvinToCelsius(state.temperatureK)) + ' °C',
    state.mode === 'pt' && (state.saturationTemperatureK == null
      ? 'Температура насыщения не рассчитывается'
      : 'Температура насыщения ' + number(kelvinToCelsius(state.saturationTemperatureK)) + ' °C'),
    'IF97, область ' + state.region, 'ν = ' + number(state.specificVolumeM3Kg, 8) + ' м³/кг',
  ].filter(Boolean).join('   ·   ');
  byId('lineInfo').textContent = [
    values.pipeSystem.trim(), values.name.trim() || 'Трубопровод',
    number(kgPerSecondToTonnesPerHour(result.massFlowKgS)) + ' т/ч',
    'Pизб ' + values.pressure.trim() + ' ' + byId('unit').selectedOptions[0].textContent,
  ].filter(Boolean).join(' · ');
  byId('result').hidden = false;
}
