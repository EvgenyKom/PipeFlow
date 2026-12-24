import { modeTitle, modeRow } from '../projects/modes.js';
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

function rowStatus(row, result) {
  if (row.velocityAccepted) return '✓';
  const { minMS, maxMS } = result.velocityRange;
  const delta = Math.abs(row.velocityMS - (row.velocityMS > maxMS ? maxMS : minMS));
  return velocityStatus(row, result) + ' на ' + number(delta, 3) + ' м/с';
}

export function renderTable(result) {
  const body = document.querySelector('#rows');
  const foot = document.querySelector('#tableFoot');
  document.querySelector('.sizes').hidden = !result;
  body.replaceChildren();
  foot.hidden = true;
  foot.textContent = '';
  if (!result) return;

  const head = body.closest('table').tHead.rows[0];
  head.querySelectorAll('.mode-column').forEach(cell => cell.remove());
  head.cells[2].hidden = head.cells[3].hidden = Boolean(result.modes);
  for (const mode of result.modes ?? []) {
    const cell = document.createElement('th');
    cell.className = 'mode-column';
    cell.textContent = modeTitle(mode) + ', м/с';
    head.lastElementChild.before(cell);
  }
  let filter = document.querySelector('input[name=show]:checked').id;
  if (filter === 'onlyPass' && document.querySelector('#withNearest').checked) filter = 'withNearest';
  const rows = visibleRows(result, filter, document.querySelector('#diameterFilter').value, document.querySelector('#steelFilter').value);
  const passed = result.rows.filter(row => row.velocityAccepted).length;
  document.querySelector('#passedCount').textContent = passed;
  document.querySelector('#totalCount').textContent = result.rows.length;
  const hidden = result.selected && !rows.some(row => key(row) === key(result.selected));
  const notes = [];
  if (result.modes && ['onlyPass', 'withNearest'].includes(filter)) notes.push('Подходящие размеры определены по основному режиму.');
  if (hidden) notes.push('Выбранная труба скрыта фильтром.');
  if (filter === 'withNearest' && rows.some(row => !row.velocityAccepted)) {
    notes.push('Ближайшие размеры определены по внутреннему диаметру.');
  }
  foot.textContent = notes.join(' ');
  foot.hidden = !notes.length;
  if (!rows.length) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = 3 + (result.modes?.length ?? 2);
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
      number(row.velocityMS, 3), rowStatus(row, result)];
    const labels = ['Наружный × стенка, мм', 'Внутренний, мм', 'Скорость, м/с', 'Результат'];
    for (const [index, value] of values.entries()) {
      if (result.modes && index >= 2) continue;
      const cell = tr.insertCell();
      cell.dataset.label = labels[index];
      cell.textContent = value;
      if (index === 3 && row.velocityAccepted) {
        cell.title = 'В диапазоне скоростей';
        cell.setAttribute('aria-label', cell.title);
      }
    }
    for (const mode of result.modes ?? []) {
      const cell = tr.insertCell();
      cell.className = 'mode-column';
      cell.dataset.label = modeTitle(mode) + ', м/с';
      const match = modeRow(mode, row);
      cell.textContent = match ? number(match.velocityMS, 3) + ' ' + rowStatus(match, mode)
        + (mode.sto.excludedIds.includes(row.pipeId) ? ' · вне условий СТО' : '') : 'Вне условий СТО';
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.title = 'Зафиксировать типоразмер вручную';
    button.dataset.pipe = key(row);
    button.textContent = chosen ? '✓ Выбран' : 'Выбрать';
    button.setAttribute('aria-label', 'Выбрать трубу ' + label);
    button.setAttribute('aria-pressed', String(chosen));
    tr.insertCell().append(button);
  }
}
