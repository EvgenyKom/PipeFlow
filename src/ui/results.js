import { modeTitle } from '../projects/modes.js';
import { cubicMetersPerSecondToPerHour } from '../units/flow.js';
import { metersToMillimeters } from '../units/length.js';
import { displayPressures } from '../reports/pressures.js';
import { kelvinToCelsius } from '../units/temperature.js';
import { number, mm, pipeSize } from './format.js';
import { noFitLabels, thermalLabels, phases, velocityStatus, warningMessages } from '../reports/labels.js';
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

export function renderResult(result, values) {
  const { selected, state, diameterRange, selectionMode } = result;
  const manual = selectionMode === 'manual';
  const blocked = result.sto?.blocked;
  const limited = result.modes?.find(mode => !mode.ckti && mode.sto.blocked)
    ?? result.modes?.find(mode => mode.sto.override) ?? result;
  displayLimits(limited.sto, limited.rows.length);
  if (limited.label) {
    const title = byId('stoTitle');
    if (!limited.primary && limited.sto.blocked) title.textContent = 'Общая труба вне условий СТО';
    title.prepend(limited.label + ' — ');
  }
  renderGauge(result);
  const title = byId('selected');
  title.classList.toggle('empty', !selected);
  const { noFit, thermal } = result.indicators;
  title.textContent = blocked ? 'Подбор приостановлен' : selected ? pipeSize(selected)
    : noFitLabels[noFit] ?? 'Нет подходящего размера';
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
  byId('stateInfo').textContent = stateText(state, thermal);
  renderModes(result, pressure);
  byId('result').hidden = false;
}

function stateText(state, thermal) {
  return [
    phases[state.phase], number(kelvinToCelsius(state.temperatureK)) + ' °C',
    state.mode === 'pt' && state.saturationTemperatureK != null
      && 'Температура насыщения ' + number(kelvinToCelsius(state.saturationTemperatureK)) + ' °C',
    thermal && thermalLabels[thermal.kind] + ' ' + number(thermal.deltaK) + ' °C',
    state.phase === 'satLiquid' && 'При снижении давления возможно вскипание',
  ].filter(Boolean).join('   ·   ');
}

function renderModes(result, pressure) {
  const panel = byId('result');
  panel.querySelectorAll('.mode-speeds,.mode-properties').forEach(node => node.remove());
  panel.querySelector('.metrics').hidden = panel.querySelector('.state').hidden = Boolean(result.modes);
  if (!result.modes) return;
  byId('speedGauge').hidden = byId('velocity').closest('.badges').hidden = true;
  byId('selectionMode').append(' · ' + result.modes.find(mode => mode.primary).label);
  const gauges = document.createElement('div');
  gauges.className = 'mode-speeds';
  byId('selectionInfo').after(gauges);
  const properties = document.createElement('div');
  properties.className = 'mode-properties';
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  const labels = ['Режим', 'Расход, м³/ч', 'Плотность, кг/м³', 'P абс., ' + pressure.label, 'Состояние среды'];
  for (const label of labels) {
    const th = document.createElement('th');
    th.textContent = label;
    head.append(th);
  }
  const body = table.createTBody();
  for (const mode of result.modes) {
    const { state, selected, velocityRange } = mode;
    const row = body.insertRow();
    const p = displayPressures(mode.values, state.pressureAbsPa);
    [modeTitle(mode), number(cubicMetersPerSecondToPerHour(mode.volumeFlowM3S)), number(state.densityKgM3),
      number(p.absolute, 6, 0), stateText(state, mode.indicators.thermal)].forEach((value, i) => {
      const cell = row.insertCell();
      cell.dataset.label = labels[i];
      cell.textContent = value;
    });
    if (!result.selected) continue;
    const line = document.createElement('div');
    line.className = 'mode-speed';
    const title = document.createElement('div');
    title.textContent = modeTitle(mode);
    const speed = document.createElement('b');
    speed.textContent = selected ? number(selected.velocityMS, 3) + ' м/с' : '—';
    title.append(speed);
    const gauge = document.createElement('div');
    if (selected) {
      const track = byId('speedGauge').firstElementChild.cloneNode(true);
      track.style.setProperty('--speed', speedPosition(selected.velocityMS, velocityRange) + '%');
      const limits = document.createElement('div');
      limits.className = 'speed-labels';
      for (const value of [velocityRange.minMS, velocityRange.maxMS]) {
        const label = document.createElement('span');
        label.textContent = String(value).replace('.', ',');
        limits.append(label);
      }
      gauge.append(track, limits);
    }
    const status = document.createElement('span');
    status.classList.toggle('outside', !selected?.velocityAccepted);
    status.textContent = selected ? deviationLabel(mode) : 'Вне условий СТО';
    line.append(title, gauge, status);
    gauges.append(line);
  }
  const atm = document.createElement('small');
  atm.textContent = 'Атмосферное давление ' + number(pressure.atmosphere, 6, 0) + ' ' + pressure.label;
  properties.append(table, atm);
  panel.append(properties);
}
