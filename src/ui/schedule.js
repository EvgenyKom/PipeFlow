import { parseNumber } from '../projects/fields.js';
import { priorValues } from '../projects/comparison.js';
import { displayGauge } from '../reports/pressures.js';
import { pressureUnits, warningMessages } from '../reports/labels.js';
import { rowsCsv } from '../io/csv.js';
import { downloadText } from './download.js';
import { number } from './format.js';

const byId = id => document.getElementById(id);
const headers = ['Узел', 'Линия', 'T, °C', 'G, т/ч', 'Р изб.', 'Ед.', 'D × s, мм', 'V, м/с', 'Выбор', 'Замечания'];

export function scheduleRow(line) {
  const s = priorValues(line.summary);
  const v = displayGauge(line.calculation.values);
  const issues = s.warnings.map(code => warningMessages[code] ?? code);
  if (!s.pipeId) issues.push('Без выбора');
  else if (!s.velocityAccepted) issues.push('Вне диапазона');
  if (line.summary.legacy) issues.push('Архив');
  return [v.pipeSystem || 'Без узла', v.name, s.temperatureC, s.flowTH,
    Number.isFinite(parseNumber(v.pressure)) ? parseNumber(v.pressure) : 'Ошибка', pressureUnits[v.unit], s.pipeId?.replace('x', ' × ') ?? '—',
    s.velocityMS ?? '—', !s.pipeId ? '—' : line.calculation.manualPipeId ? 'Вручную' : 'Авто', issues.join(' ')];
}

export function initSchedule(project, open) {
  const dialog = byId('scheduleDialog');
  const search = byId('scheduleSearch');
  const issues = byId('issuesOnly');
  const body = byId('scheduleRows');
  let column = 0, direction = 1, rows = [];
  function render() {
    const term = search.value.trim().toLowerCase();
    rows = project().pipelines.map(line => ({ line, cells: scheduleRow(line) }))
      .filter(({ cells }) => (!issues.checked || cells[9]) && cells.slice(0, 2).join(' ').toLowerCase().includes(term));
    rows.sort(({ cells: a }, { cells: b }) => direction * (typeof a[column] === 'number' && typeof b[column] === 'number'
      ? a[column] - b[column] : String(a[column]).localeCompare(String(b[column]), 'ru', { numeric: true })));
    byId('scheduleName').textContent = project().name + ' · Сохранённые линии · ' + rows.length + ' из ' + project().pipelines.length;
    byId('scheduleCsv').disabled = byId('schedulePrint').disabled = !rows.length;
    body.replaceChildren();
    for (const { line, cells } of rows) {
      const row = body.insertRow();
      row.classList.toggle('issue', Boolean(cells[9]));
      cells.forEach((value, i) => {
        const cell = row.insertCell();
        if (i === 1) {
          const button = document.createElement('button');
          button.textContent = value || 'Без названия';
          button.onclick = () => { if (open(line)) dialog.close(); };
          cell.append(button);
        } else cell.textContent = typeof value === 'number' ? number(value, i === 4 ? 6 : 3, 0) : value || '—';
      });
    }
  }
  const header = byId('scheduleHead').insertRow();
  headers.forEach((label, index) => {
    const th = document.createElement('th');
    const button = document.createElement('button');
    button.title = 'Сортировать по столбцу «' + label + '»';
    button.textContent = label;
    button.onclick = () => {
      direction = column === index ? -direction : 1;
      column = index;
      for (const cell of header.cells) cell.removeAttribute('aria-sort');
      th.setAttribute('aria-sort', direction === 1 ? 'ascending' : 'descending');
      render();
    };
    th.append(button);
    header.append(th);
  });
  search.oninput = issues.onchange = render;
  byId('schedule').onclick = () => { render(); dialog.showModal(); };
  byId('scheduleClose').onclick = () => dialog.close();
  byId('scheduleCsv').onclick = () => downloadText(rowsCsv([['Проект', ...headers],
    ...rows.map(r => [project().name, ...r.cells])]), 'text/csv', 'PipeFlow-schedule.csv');
  byId('schedulePrint').onclick = () => window.print();
}
