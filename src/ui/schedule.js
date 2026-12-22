import { ckti, cktiAuto, cktiRevision, isCkti } from '../data/ckti.js';
import { regimeLabel } from '../reports/ckti.js';
import { pressureFromPa, pressureToPa } from '../units/pressure.js';
import { parseNumber } from '../projects/fields.js';
import { differences, priorValues } from '../projects/comparison.js';
import { scheduleUnit, scheduleUnits, snapshot } from '../projects/workspace.js';
import { prepareRequest } from './form.js';
import { describe } from './diagnostics.js';
import { displayGauge } from '../reports/pressures.js';
import { pressureUnits, warningMessages } from '../reports/labels.js';
import { noticeLevel, needsReview } from '../reports/noticeLevels.js';
import { rowsCsv } from '../io/csv.js';
import { downloadText } from './download.js';
import { number } from './format.js';

const byId = id => document.getElementById(id);
const headers = ['Узел', 'Линия', 'T, °C', 'G, т/ч', 'P изб.', 'D × s, мм', 'V, м/с', 'Выбор', 'Замечания и сведения'];

export async function scheduleRow(line, adapter) {
  const { values, manualPipeId } = line.calculation;
  const v = displayGauge(values);
  const pressure = parseNumber(v.pressure);
  const issues = [];
  const information = [];
  if (line.summary.legacy) issues.push('Архив');
  let pressurePa = null, summary = null, mode = '—';
  try {
    const gauge = parseNumber(values.pressure);
    if (Number.isFinite(gauge)) pressurePa = pressureToPa(gauge, values.unit);
    const { request, errors } = prepareRequest(values, line.calculation.manualVariantId ?? manualPipeId);
    const result = request && await adapter.calculatePipeline(request);
    if (!result?.ok) {
      issues.push('Ошибка пересчёта.', ...(errors ?? result?.errors ?? []).map(describe));
    } else {
      const saved = priorValues(line.summary);
      const changes = differences(line, result);
      if (changes.length) issues.push('Расхождение с сохранённой сводкой — ' + changes.join(', ') + '.');
      const current = snapshot(result);
      for (const code of current.warnings) {
        const messages = noticeLevel(code) === 'info' ? information : issues;
        messages.push(warningMessages[code] ?? code);
      }
      // Прежнее подтверждение выхода за ограничения не переносится в ведомость.
      if (result.sto.blocked || result.sto.excludedIds.includes(saved.pipeId)
          || (result.sto.excludedIds.length && saved.warnings.includes('STO_OVERRIDE'))) {
        issues.push('Ограничения СТО. Откройте линию для проверки.');
      } else {
        if (!current.pipeId) issues.push('Без выбора');
        else if (!current.velocityAccepted && !current.warnings.includes('MANUAL_VELOCITY_OUT_OF_RANGE')) issues.push('Вне диапазона');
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
  if (isCkti(values.catalog)) {
    const how = values.catalog === cktiAuto ? 'авто' : 'вручную';
    cells[8] = 'Размер — ' + mode.toLowerCase() + ' · ЦКТИ · ' + regimeLabel(summary?.ckti?.regimeId) + ' (' + how + ')'
      + (summary?.ckti?.steel ? ' · ' + summary.ckti.steel : '');
  }
  const level = !summary ? 'blocked' : issues.length ? 'warning' : information.length ? 'info' : 'ok';
  if (information.length) cells[9] = [...issues, 'Сведения · ' + information.join(' ')].join(' ');
  return { line, cells, pressurePa, level };
}

export function compareRows(a, b, column, direction) {
  const x = column === 4 ? a.pressurePa : a.cells[column];
  const y = column === 4 ? b.pressurePa : b.cells[column];
  if (x === null || y === null) return Number(x === null) - Number(y === null);
  return direction * (typeof x === 'number' && typeof y === 'number'
    ? x - y : String(x).localeCompare(String(y), 'ru', { numeric: true }));
}

// Переводим из исходного давления в Па при каждом отображении, без цепочки округлений.
export function displayScheduleRow(row, unit) {
  const { cells, pressurePa } = row;
  const pressure = pressurePa === null ? 'Ошибка' : pressureFromPa(pressurePa, unit);
  return { ...row, cells: [...cells.slice(0, 4), pressure, ...cells.slice(6)] };
}

export function pressureHeading(unit) {
  return headers[4] + ', ' + pressureUnits[unit];
}

export function scheduleCsv(project, rows) {
  const titles = [...headers];
  titles[4] = pressureHeading(scheduleUnit(project));
  return rowsCsv([['Проект', ...titles], ...rows.map(({ line, cells }) => {
    const row = [project.name, ...cells];
    if (isCkti(line.calculation.values.catalog)) row[8] += ' · ' + ckti.standard + '. ' + cktiRevision;
    return row;
  })]);
}

export function initSchedule(project, open, adapter, setUnit) {
  const dialog = byId('scheduleDialog');
  const search = byId('scheduleSearch');
  const issues = byId('issuesOnly');
  const body = byId('scheduleRows');
  const unit = document.createElement('select');
  unit.id = 'schedulePressureUnit';
  unit.setAttribute('aria-label', 'Единица избыточного давления в ведомости');
  for (const id of scheduleUnits) unit.add(new Option(pressureUnits[id], id));
  unit.onchange = () => {
    setUnit(unit.value);
    render();
  };
  let column = 0, direction = 1, rows = [], checked = [], generation = 0;
  function render() {
    const term = search.value.trim().toLowerCase();
    rows = checked
      .filter(({ cells, level }) => (!issues.checked || needsReview(level)) && cells.slice(0, 2).join(' ').toLowerCase().includes(term))
      .map(row => displayScheduleRow(row, unit.value));
    rows.sort((a, b) => compareRows(a, b, column, direction));
    byId('scheduleName').textContent = project().name + ' · Пересчёт сохранённых линий · ' + rows.length + ' из ' + checked.length
      + (rows.some(r => isCkti(r.line.calculation.values.catalog)) ? ' · ' + ckti.standard + '. ' + cktiRevision : '');
    byId('scheduleCsv').disabled = byId('schedulePrint').disabled = !rows.length;
    body.replaceChildren();
    for (const { line, cells, level } of rows) {
      const row = body.insertRow();
      row.classList.toggle('issue', needsReview(level));
      row.dataset.level = level;
      cells.forEach((value, i) => {
        const cell = row.insertCell();
        if (i === 1) {
          const button = document.createElement('button');
          button.textContent = value || 'Без названия';
          button.onclick = () => { if (open(line)) dialog.close(); };
          cell.append(button);
        } else if (i === 8) {
          const status = { ok: 'Подобрано', warning: 'Проверить', blocked: 'Подбор недоступен', info: 'Сведения' };
          cell.textContent = level === 'info' ? value : [status[level], value].filter(Boolean).join(' · ');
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
    if (index === 4) {
      const group = document.createElement('div');
      group.className = 'schedule-pressure';
      button.textContent = label + ',';
      group.append(button, unit);
      th.append(group);
    } else th.append(button);
    header.append(th);
  });
  search.oninput = issues.onchange = render;
  byId('schedule').onclick = async () => {
    const run = ++generation;
    unit.value = scheduleUnit(project());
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
  byId('scheduleCsv').onclick = () => downloadText(scheduleCsv(project(), rows), 'text/csv', 'PipeFlow-schedule.csv');
  byId('schedulePrint').onclick = () => window.print();
}
