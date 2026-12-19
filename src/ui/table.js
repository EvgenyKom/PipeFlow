import { metersToMillimeters } from '../units/length.js';
import { number, pipeSize } from './format.js';
import { velocityStatus } from '../reports/labels.js';

export function visibleRows(result, filter, diameter) {
  const target = diameter.trim().replace(',', '.');
  return result.rows.filter(row => {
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
  if (filter === 'withNearest') {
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
  foot.textContent = '';
  count.textContent = '';
  if (!result) return;

  const filter = document.querySelector('input[name=show]:checked').id;
  const rows = visibleRows(result, filter, document.querySelector('#diameterFilter').value);
  const passed = result.rows.filter(row => row.velocityAccepted).length;
  count.textContent = `В диапазоне · ${passed} из ${result.rows.length}`;
  const hidden = result.selected && !rows.some(row => row.pipeId === result.selected.pipeId);
  foot.textContent = 'Показано ' + rows.length + (hidden ? '. Выбранная труба скрыта фильтром.' : '.');
  if (filter === 'withNearest') foot.textContent += ' Ближайшие размеры определены по внутреннему диаметру.';
  if (!rows.length) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = 5;
    cell.textContent = result.sto?.blocked && !result.rows.length
      ? 'Подбор приостановлен из-за ограничений СТО.' : 'Нет типоразмеров по заданным фильтрам.';
  }
  for (const row of rows) {
    const tr = body.insertRow();
    const chosen = row.pipeId === result.selected?.pipeId;
    tr.classList.toggle('chosen', chosen);
    tr.classList.toggle('outside', !row.velocityAccepted);
    const outside = result.sto?.excludedIds.includes(row.pipeId);
    const values = [pipeSize(row) + (outside ? ' · вне условий СТО' : ''), number(metersToMillimeters(row.innerDiameterM), 1),
      number(row.velocityMS, 3), rowStatus(row, result, filter)];
    const labels = ['Наружный × стенка, мм', 'Внутренний, мм', 'Скорость, м/с', 'Результат'];
    for (const [index, value] of values.entries()) {
      const cell = tr.insertCell();
      cell.dataset.label = labels[index];
      cell.textContent = value;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.pipe = row.pipeId;
    button.textContent = chosen ? '✓ Выбран' : 'Выбрать';
    button.setAttribute('aria-label', 'Выбрать трубу ' + pipeSize(row) + ' мм');
    button.setAttribute('aria-pressed', String(chosen));
    tr.insertCell().append(button);
  }
}
