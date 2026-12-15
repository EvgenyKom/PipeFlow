import { cubicMetersPerSecondToPerHour, kgPerSecondToTonnesPerHour } from '../units/flow.js';
import { metersToMillimeters } from '../units/length.js';
import { pressureFromPa } from '../units/pressure.js';
import { kelvinToCelsius } from '../units/temperature.js';
import { number, mm, pipeSize } from './format.js';
import { phases } from '../reports/labels.js';

const byId = id => document.getElementById(id);

export function clearResult() {
  byId('result').hidden = true;
  for (const id of ['selected', 'selectionMode', 'acceptance', 'selectionInfo', 'pipeCaption',
    'pipeOuter', 'pipeWall', 'velocity', 'q', 'density', 'pabs', 'stateInfo', 'lineInfo']) {
    byId(id).textContent = '';
  }
}

export function renderResult(result, values) {
  const { selected, state, diameterRange, selectionMode } = result;
  const manual = selectionMode === 'manual';
  const title = byId('selected');
  title.classList.toggle('empty', !selected);
  title.textContent = selected ? pipeSize(selected) : 'Нет подходящего размера';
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
    byId('acceptance').textContent = selected.velocityAccepted ? '✓ В диапазоне скоростей' : 'Вне диапазона скоростей';
  }
  byId('selectionMode').textContent = manual ? 'Ручной выбор' : 'Автоподбор';
  byId('autoSelect').hidden = !manual;
  const lo = number(metersToMillimeters(diameterRange.minM), 1);
  const hi = number(metersToMillimeters(diameterRange.maxM), 1);
  byId('selectionInfo').textContent = `Требуемый внутренний диаметр ${lo}–${hi} мм`;
  byId('velocity').textContent = selected ? number(selected.velocityMS, 3) : '—';
  byId('q').textContent = number(cubicMetersPerSecondToPerHour(result.volumeFlowM3S));
  byId('density').textContent = number(state.densityKgM3);
  byId('pabs').textContent = number(pressureFromPa(state.pressureAbsPa, 'mpa'), 6);
  byId('stateInfo').textContent = [
    phases[state.phase], number(kelvinToCelsius(state.temperatureK)) + ' °C',
    'IF97, область ' + state.region, 'ν = ' + number(state.specificVolumeM3Kg, 8) + ' м³/кг',
  ].join('   ·   ');
  byId('lineInfo').textContent = [
    values.pipeSystem.trim(), values.name.trim() || 'Трубопровод',
    number(kgPerSecondToTonnesPerHour(result.massFlowKgS)) + ' т/ч',
    'Pизб ' + values.pressure.trim() + ' ' + byId('unit').selectedOptions[0].textContent,
  ].filter(Boolean).join(' · ');
  byId('result').hidden = false;
}
