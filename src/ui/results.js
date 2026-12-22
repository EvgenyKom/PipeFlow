import { cubicMetersPerSecondToPerHour } from '../units/flow.js';
import { metersToMillimeters } from '../units/length.js';
import { displayPressures } from '../reports/pressures.js';
import { kelvinToCelsius } from '../units/temperature.js';
import { number, mm, pipeSize } from './format.js';
import { noFitLabels, thermalLabels, phases, velocityStatus, warningMessages } from '../reports/labels.js';
import { steelLabel } from '../reports/ckti.js';
import { stoMessage } from '../reports/sto.js';

const byId = id => document.getElementById(id);

export function clearResult() {
  byId('stoNotice').hidden = true;
  byId('importantLimits').hidden = byId('partialLimits').hidden = byId('excludedCount').hidden = true;
  byId('result').hidden = true;
  for (const id of ['selected', 'selectionMode', 'acceptance', 'selectionInfo', 'pipeCaption',
    'pipeOuter', 'pipeWall', 'velocity', 'q', 'density', 'patm', 'pabs', 'patmUnit', 'pabsUnit', 'stateInfo']) {
    byId(id).textContent = '';
  }
}

function displayLimits(sto, count) {
  const partial = Boolean(sto?.excludedIds.length && !sto.blocked && !sto.override);
  const link = byId('excludedCount');
  link.hidden = !partial;
  const exclusions = byId('partialLimits');
  exclusions.hidden = true;
  link.setAttribute('aria-expanded', 'false');
  if (partial) {
    const label = 'По СТО доступно ' + count + ' из ' + (count + sto.excludedIds.length) + ' · ';
    link.textContent = label + 'Подробнее';
    link.onclick = () => {
      exclusions.hidden = !exclusions.hidden;
      link.setAttribute('aria-expanded', String(!exclusions.hidden));
      link.textContent = label + (exclusions.hidden ? 'Подробнее' : 'Свернуть');
    };
  }
  const panel = byId('stoNotice');
  panel.hidden = !sto?.excludedIds.length;
  byId('stoOverride').checked = Boolean(sto?.override);
  byId('importantLimits').hidden = panel.hidden || partial;
  if (panel.hidden) return;
  const container = byId(partial ? 'partialLimits' : 'importantLimits');
  if (panel.parentNode !== container) container.append(panel);
  panel.classList.toggle('blocked', sto.blocked);
  let title = 'Исключено типоразмеров по условиям СТО — ' + sto.excludedIds.length;
  if (sto.blocked) {
    title = sto.manualExcluded ? 'Выбранный вручную размер вне условий СТО'
      : sto.general.pressure || sto.general.temperature ? 'Параметры вне условий СТО 747' : 'Выбранная таблица не подходит';
  }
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

export function deviationLabel(result) {
  const { selected, indicators: { deviation } } = result;
  if (!deviation) return '✓ В диапазоне скоростей';
  const sign = deviation.deltaMS > 0 ? '+' : '−';
  const percent = deviation.percent == null ? '' : ' (' + sign + number(Math.abs(deviation.percent), 1) + ' %)';
  return velocityStatus(selected, result) + ' на ' + number(Math.abs(deviation.deltaMS), 3) + ' м/с' + percent;
}

function renderNearest(result) {
  const target = byId('nearestSizes');
  target.hidden = !result.indicators.noFit || Boolean(result.selected);
  target.replaceChildren();
  if (target.hidden) return;
  for (const id of result.nearestPipeIds) {
    const matches = result.rows.filter(item => item.pipeId === id);
    const row = matches[0];
    const grades = matches.map(steelLabel);
    const line = document.createElement('div');
    const steel = row.steel ? ' · ' + grades.join(' / ') : '';
    line.textContent = pipeSize(row) + ' мм' + steel + ' · ' + number(row.velocityMS, 3) + ' м/с · ' + velocityStatus(row, result).toLowerCase();
    target.append(line);
  }
}

export function renderResult(result, values) {
  const { selected, state, diameterRange, selectionMode } = result;
  const manual = selectionMode === 'manual';
  const blocked = result.sto?.blocked;
  displayLimits(result.sto, result.rows.length);
  renderGauge(result);
  const title = byId('selected');
  title.classList.toggle('empty', !selected);
  const { noFit, thermal } = result.indicators;
  title.textContent = blocked ? 'Подбор приостановлен' : selected ? pipeSize(selected)
    : noFitLabels[noFit] ?? 'Нет подходящего размера';
  renderNearest(result);
  byId('velocity').closest('.badges').hidden = !selected;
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
    byId('acceptance').textContent = deviationLabel(result);
  }
  byId('selectionMode').textContent = blocked
    ? (result.ckti ? 'Требуется проверка режима ЦКТИ' : 'Ограничения СТО')
    : manual ? 'Ручной выбор' : 'Автоподбор';
  byId('autoSelect').hidden = !manual && !(blocked && (result.rows.length || result.manualVariantId));
  const lo = number(metersToMillimeters(diameterRange.minM), 1);
  const hi = number(metersToMillimeters(diameterRange.maxM), 1);
  const diameter = diameterRange.minM === diameterRange.maxM ? lo : lo + '–' + hi;
  byId('selectionInfo').textContent = 'Требуемый внутренний диаметр ' + diameter + ' мм';
  byId('velocity').textContent = selected ? number(selected.velocityMS, 3) : '—';
  byId('q').textContent = number(cubicMetersPerSecondToPerHour(result.volumeFlowM3S));
  byId('density').textContent = number(state.densityKgM3);
  const pressure = displayPressures(values, state.pressureAbsPa);
  byId('patm').textContent = number(pressure.atmosphere, 6, 0);
  byId('pabs').textContent = number(pressure.absolute, 6, 0);
  byId('patmUnit').textContent = byId('pabsUnit').textContent = pressure.label;
  byId('stateInfo').textContent = [
    phases[state.phase], number(kelvinToCelsius(state.temperatureK)) + ' °C',
    state.mode === 'pt' && state.saturationTemperatureK != null
      && 'Температура насыщения ' + number(kelvinToCelsius(state.saturationTemperatureK)) + ' °C',
    thermal && thermalLabels[thermal.kind] + ' ' + number(thermal.deltaK) + ' °C',
    state.phase === 'satLiquid' && 'При снижении давления возможно вскипание',
  ].filter(Boolean).join('   ·   ');
  byId('result').hidden = false;
}
