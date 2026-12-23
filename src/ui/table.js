import { ckti } from '../data/ckti.js';
import { steelLabel } from '../reports/ckti.js';
import { metersToMillimeters } from '../units/length.js';
import { number, pipeSize } from './format.js';
import { velocityStatus } from '../reports/labels.js';

const key = row => row?.variantId ?? row?.pipeId;

export function visibleRows(result, filter, diameter, steel = '') {
  if (filter === 'compact') {
    if (!result.selected) return visibleRows(result, 'withNearest', '');
    const rows = [...result.rows].sort((a, b) => a.innerDiameterM - b.innerDiameterM);
    const index = rows.findIndex(row => key(row) === key(result.selected));
    return index < 0 ? [] : rows.slice(Math.max(0, index - 1), index + 2);
  }
  const target = diameter.trim().replace(',', '.');
  return result.rows.filter(row => {
    if (steel && result.ckti && !ckti.materials[row.materialId].includes(steel)) return false;
    const visible = filter === 'showAll' || row.velocityAccepted
      || (filter === 'withNearest' && result.nearestPipeIds.includes(row.pipeId));
    return visible && (!target || /^\d+(?:\.\d*)?$/.test(target) && metersToMillimeters(row.outerDiameterM) === Number(target));
  });
}

export function autoNearest(result) {
  return !result.sto?.blocked && !result.proposed && result.nearestPipeIds.length > 0;
}

function rowStatus(row, result, filter) {
  if (row.velocityAccepted) return 'В диапазоне';
  if (filter === 'withNearest' || filter === 'compact') {
    const { minMS, maxMS } = result.velocityRange;
    const delta = Math.abs(row.velocityMS - (row.velocityMS > maxMS ? maxMS : minMS));
    return velocityStatus(row, result) + ' на ' + number(delta, 3) + ' м/с';
  }
  return velocityStatus(row, result);
}

export function renderTable(result) {
  const body = document.querySelector('#rows');
  const foot = document.querySelector('#tableFoot');
  const count = document.querySelector('#count');
  body.replaceChildren();
  foot.hidden = true;
  foot.textContent = '';
  count.textContent = '';
  if (!result) return;

  const filter = document.querySelector('input[name=show]:checked').id;
  const rows = visibleRows(result, filter, document.querySelector('#diameterFilter').value, document.querySelector('#steelFilter').value);
  const passed = result.rows.filter(row => row.velocityAccepted).length;
  count.textContent = `В диапазоне · ${passed} из ${result.rows.length}`;
  const hidden = result.selected && !rows.some(row => key(row) === key(result.selected));
  const notes = [];
  if (hidden) notes.push('Выбранная труба скрыта фильтром.');
  if (filter === 'withNearest' && rows.some(row => !row.velocityAccepted)) {
    notes.push('Ближайшие размеры определены по внутреннему диаметру.');
  }
  foot.textContent = notes.join(' ');
  foot.hidden = !notes.length;
  if (!rows.length) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = 5;
    cell.textContent = result.sto?.blocked && !result.rows.length
      ? (result.ckti ? 'Нет выбранного режима ЦКТИ.' : 'Подбор приостановлен из-за ограничений СТО.') : 'Нет типоразмеров по заданным фильтрам.';
  }
  for (const row of rows) {
    const tr = body.insertRow();
    const chosen = key(row) === key(result.selected);
    tr.classList.toggle('chosen', chosen);
    tr.classList.toggle('outside', !row.velocityAccepted);
    const outside = result.sto?.excludedIds.includes(row.pipeId);
    const label = pipeSize(row) + (row.steel ? ' · ' + steelLabel(row) : '');
    const values = [label + (outside ? ' · вне условий СТО' : ''), number(metersToMillimeters(row.innerDiameterM), 1),
      number(row.velocityMS, 3), rowStatus(row, result, filter)];
    const labels = ['Наружный × стенка, мм', 'Внутренний, мм', 'Скорость, м/с', 'Результат'];
    for (const [index, value] of values.entries()) {
      const cell = tr.insertCell();
      cell.dataset.label = labels[index];
      cell.textContent = value;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.pipe = key(row);
    button.textContent = chosen ? '✓ Выбран' : 'Выбрать';
    button.setAttribute('aria-label', 'Выбрать трубу ' + label);
    button.setAttribute('aria-pressed', String(chosen));
    tr.insertCell().append(button);
  }
}
