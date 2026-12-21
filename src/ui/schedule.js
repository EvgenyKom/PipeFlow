import { pressureToPa } from '../units/pressure.js';
import { parseNumber } from '../projects/fields.js';
import { differences, priorValues } from '../projects/comparison.js';
import { snapshot } from '../projects/workspace.js';
import { prepareRequest } from './form.js';
import { describe } from './diagnostics.js';
import { displayGauge } from '../reports/pressures.js';
import { pressureUnits, warningMessages } from '../reports/labels.js';
import { rowsCsv } from '../io/csv.js';
import { downloadText } from './download.js';
import { number } from './format.js';

const byId = id => document.getElementById(id);
const headers = ['Узел', 'Линия', 'T, °C', 'G, т/ч', 'Р изб.', 'Ед.', 'D × s, мм', 'V, м/с', 'Выбор', 'Замечания'];

export async function scheduleRow(line, adapter) {
  const { values, manualPipeId } = line.calculation;
  const v = displayGauge(values);
  const pressure = parseNumber(v.pressure);
  const issues = [];
  if (line.summary.legacy) issues.push('Архив');
  let pressurePa = null, summary = null, mode = '—';
  try {
    const gauge = parseNumber(values.pressure);
    if (Number.isFinite(gauge)) pressurePa = pressureToPa(gauge, values.unit);
    const { request, errors } = prepareRequest(values, manualPipeId);
    const result = request && await adapter.calculatePipeline(request);
    if (!result?.ok) {
      issues.push('Ошибка пересчёта.', ...(errors ?? result?.errors ?? []).map(describe));
    } else {
      const saved = priorValues(line.summary);
      const changes = differences(line, result);
      if (changes.length) issues.push('Расхождение с сохранённой сводкой — ' + changes.join(', ') + '.');
      const current = snapshot(result);
      issues.push(...current.warnings.map(code => warningMessages[code] ?? code));
      // Прежнее подтверждение выхода за ограничения не переносится в ведомость.
      if (result.sto.blocked || result.sto.excludedIds.includes(saved.pipeId)
          || (result.sto.excludedIds.length && saved.warnings.includes('STO_OVERRIDE'))) {
        issues.push('Ограничения СТО. Откройте линию для проверки.');
      } else {
        if (!current.pipeId) issues.push('Без выбора');
        else if (!current.velocityAccepted) issues.push('Вне диапазона');
        if (current.pipeId) mode = result.selectionMode === 'manual' ? 'Вручную' : 'Авто';
        summary = current;
      }
    }
  } catch {
    issues.push('Ошибка пересчёта. Откройте линию для проверки.');
  }
  const cells = [v.pipeSystem || 'Без узла', v.name, summary?.temperatureC ?? '—', summary?.flowTH ?? '—',
    Number.isFinite(pressure) ? pressure : 'Ошибка', pressureUnits[v.unit], summary?.pipeId?.replace('x', ' × ') ?? '—',
    summary?.velocityMS ?? '—', mode, issues.join(' ')];
  return { line, cells, pressurePa };
}

export function compareRows(a, b, column, direction) {
  const x = column === 4 ? a.pressurePa : a.cells[column];
  const y = column === 4 ? b.pressurePa : b.cells[column];
  if (x === null || y === null) return Number(x === null) - Number(y === null);
  return direction * (typeof x === 'number' && typeof y === 'number'
    ? x - y : String(x).localeCompare(String(y), 'ru', { numeric: true }));
}

export function initSchedule(project, open, adapter) {
  const dialog = byId('scheduleDialog');
  const search = byId('scheduleSearch');
  const issues = byId('issuesOnly');
  const body = byId('scheduleRows');
  let column = 0, direction = 1, rows = [], checked = [], generation = 0;
  function render() {
    const term = search.value.trim().toLowerCase();
    rows = checked
      .filter(({ cells }) => (!issues.checked || cells[9]) && cells.slice(0, 2).join(' ').toLowerCase().includes(term));
    rows.sort((a, b) => compareRows(a, b, column, direction));
    byId('scheduleName').textContent = project().name + ' · Пересчёт сохранённых линий · ' + rows.length + ' из ' + checked.length;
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
  byId('schedule').onclick = async () => {
    const run = ++generation;
    checked = [];
    render();
    dialog.showModal();
    const pending = [];
    for (const line of project().pipelines) {
      byId('scheduleName').textContent = 'Пересчёт линий… ' + pending.length + ' из ' + project().pipelines.length;
      pending.push(await scheduleRow(line, adapter));
      if (pending.length % 25 === 0) await new Promise(resolve => setTimeout(resolve, 0));
      if (run !== generation || !dialog.open) return;
    }
    checked = pending;
    render();
  };
  byId('scheduleClose').onclick = () => dialog.close();
  byId('scheduleCsv').onclick = () => downloadText(rowsCsv([['Проект', ...headers],
    ...rows.map(r => [project().name, ...r.cells])]), 'text/csv', 'PipeFlow-schedule.csv');
  byId('schedulePrint').onclick = () => window.print();
}
