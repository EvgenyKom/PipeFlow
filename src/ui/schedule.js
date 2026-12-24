import { ckti, cktiRevision, cktiAuto, isCkti, regimeById } from '../data/ckti.js';
import { regimeLabel } from '../reports/ckti.js';
import { pressureFromPa, pressureToPa } from '../units/pressure.js';
import { parseNumber } from '../projects/fields.js';
import { differences, priorValues } from '../projects/comparison.js';
import { scheduleUnit, scheduleUnits, snapshot } from '../projects/workspace.js';
import { calculateModes } from './operatingModes.js';
import { modeTitle } from '../projects/modes.js';
import { describe } from './diagnostics.js';
import { displayGauge } from '../reports/pressures.js';
import { pressureUnits } from '../reports/labels.js';
import { reportNotices, needsReview } from '../reports/noticeLevels.js';
import { rowsCsv } from '../io/csv.js';
import { downloadText } from './download.js';
import { number } from './format.js';

const byId = id => document.getElementById(id);
const headers = ['Узел', 'Трубопровод', 'T, °C', 'G, т/ч', 'P изб.', 'D × s, мм', 'Сталь', 'V, м/с', 'Сортамент', 'Выбор', 'Замечания'];
const status = { ok: '', warning: 'Проверить', blocked: 'Подбор недоступен', info: 'Сведения' };
const catalogColumn = headers.indexOf('Сортамент');

export async function scheduleRow(line, adapter) {
  let result;
  try {
    result = await calculateModes(adapter, line.calculation);
  } catch {
    result = { ok: false, errors: [] };
  }
  if (!line.calculation.operatingModes) return makeRow(line, result);
  const group = line.calculation.operatingModes.map((input, i) => {
    const primary = i === line.calculation.primaryIndex;
    const mode = result.modes?.[i] ?? result;
    const values = { ...line.calculation.values, ...input };
    const source = { calculation: { ...line.calculation, values }, summary: line.summary.modes[i] };
    const row = makeRow(source, { ...mode, selectionMode: result.selectionMode });
    return { ...row, line, modeName: modeTitle({ ...input, primary }) };
  });
  return { ...group[line.calculation.primaryIndex], group };
}

function makeRow(line, result) {
  const { values } = line.calculation;
  const v = displayGauge(values);
  const pressure = parseNumber(v.pressure);
  const issues = [];
  const information = [];
  if (line.summary.legacy) issues.push('Архив');
  let pressurePa = null, summary = null, mode = '—';
  try {
    const gauge = parseNumber(values.pressure);
    if (Number.isFinite(gauge)) pressurePa = pressureToPa(gauge, values.unit);
    if (!result?.ok) {
      issues.push('Ошибка пересчёта.', ...(result?.errors ?? []).map(error => (error.label ? error.label + ' — ' : '') + describe(error)));
    } else {
      const saved = priorValues(line.summary);
      const changes = differences(line, result);
      if (changes.length) issues.push('Расхождение с сохранённой сводкой — ' + changes.join(', ') + '.');
      const current = snapshot(result);
      const notices = reportNotices(current.warnings);
      issues.push(...notices.warnings);
      information.push(...notices.information);
      // Прежнее подтверждение выхода за ограничения не переносится в ведомость.
      if (result.sto.blocked || result.sto.excludedIds.includes(saved.pipeId)
          || (result.sto.excludedIds.length && saved.warnings.includes('STO_OVERRIDE'))) {
        issues.push('Ограничения СТО. Откройте трубопровод для проверки.');
      } else {
        if (!current.pipeId) issues.push('Без выбора');
        else if (!current.velocityAccepted && !current.warnings.some(code => code.endsWith('VELOCITY_OUT_OF_RANGE'))) issues.push('Вне диапазона');
        if (current.pipeId) mode = result.selectionMode === 'manual' ? 'Вручную' : 'Авто';
        summary = current;
      }
    }
  } catch {
    issues.push('Ошибка пересчёта. Откройте трубопровод для проверки.');
  }
  const level = !summary ? 'blocked' : issues.length ? 'warning' : information.length ? 'info' : 'ok';
  const remarks = [status[level], issues.join(' ')];
  if (information.length) remarks.push((issues.length ? 'Сведения · ' : '') + information.join(' '));

  const point = regimeById(summary?.ckti?.regimeId);
  const catalog = isCkti(values.catalog) ? (point ? 'ЦКТИ ' + point.table : 'ЦКТИ') : 'СТО 747';
  const catalogTitle = point ? regimeLabel(point.id) + ' · Выбор режима ' +
    (values.catalog === cktiAuto ? 'автоматический' : 'вручную') : '';
  const cells = [v.pipeSystem || 'Без узла', v.name, summary?.temperatureC ?? '—', summary?.flowTH ?? '—',
    Number.isFinite(pressure) ? pressure : 'Ошибка', summary?.pipeId?.replace('x', ' × ') ?? '—',
    summary?.ckti?.steel || '—', summary?.velocityMS ?? '—', catalog, mode, remarks.filter(Boolean).join(' · ')];
  return { line, cells, pressurePa, pressureUnit: v.unit, level, catalogTitle };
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
  const cells = [...row.cells];
  cells[4] = row.pressurePa === null ? 'Ошибка' : pressureFromPa(row.pressurePa, unit);
  return { ...row, cells, pressureUnit: unit };
}

export function pressureHeading(unit) {
  return headers[4] + ', ' + pressureUnits[unit];
}

export function scheduleCsv(project, rows) {
  const titles = [...headers];
  titles[4] = pressureHeading(scheduleUnit(project));
  const multi = project.pipelines?.some(line => line.calculation.operatingModes) || rows.some(row => row.modeName || row.group);
  if (multi) titles.splice(2, 0, 'Режим');
  return rowsCsv([['Проект', ...titles], ...rows.flatMap(row => row.group ?? [row]).map(({ cells, modeName }) => {
    const data = [...cells];
    if (multi) data.splice(2, 0, modeName ?? '');
    return [project.name, ...data];
  })]);
}

export function initSchedule(project, open, adapter, dirty, setUnit) {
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
    const multi = checked.some(row => row.group);
    modeHeader.hidden = !multi;
    const groups = checked.filter(row => (!issues.checked || (row.group ?? [row]).some(r => needsReview(r.level)))
      && row.cells.slice(0, 2).join(' ').toLowerCase().includes(term));
    groups.sort((a, b) => compareRows(a, b, column, direction));
    rows = groups.flatMap(row => row.group ?? [row]).map(row => displayScheduleRow(row, unit.value));
    byId('scheduleTitle').textContent = 'Ведомость · ' + project().name;
    byId('scheduleName').textContent = term || issues.checked
      ? 'Показано ' + groups.length + ' из ' + checked.length : 'Трубопроводов — ' + checked.length;
    byId('scheduleTitle').title = rows.some(r => isCkti(r.line.calculation.values.catalog))
      ? ckti.standard + '. ' + cktiRevision : '';
    byId('scheduleDraft').hidden = !dirty();
    byId('scheduleCsv').disabled = byId('schedulePrint').disabled = !rows.length;
    body.replaceChildren();
    for (const { line, cells, level, catalogTitle, modeName } of rows) {
      const row = body.insertRow();
      row.classList.toggle('issue', needsReview(level));
      row.dataset.level = level;
      cells.forEach((value, i) => {
        if (multi && i === 2) row.insertCell().textContent = modeName ?? '—';
        const cell = row.insertCell();
        if (i === headers.length - 1 && level === 'ok') return;
        if (i === headers.length - 1 && level === 'info') {
          const info = document.createElement('details');
          const summary = document.createElement('summary');
          summary.textContent = 'ⓘ Сведения';
          info.append(summary, value.replace(/^Сведения · /, ''));
          cell.append(info);
          return;
        }
        if (i === 1) {
          const button = document.createElement('button');
          button.textContent = value || 'Без названия';
          button.onclick = () => { if (open(line)) dialog.close(); };
          cell.append(button);
        } else if (i === catalogColumn && catalogTitle) {
          cell.textContent = value;
          cell.title = catalogTitle;
        } else cell.textContent = typeof value === 'number' ? number(value, i === 4 ? 6 : 3, 0) : value || '—';
      });
    }
  }
  const header = byId('scheduleHead').insertRow();
  headers.forEach((label, index) => {
    const th = document.createElement('th');
    if (index === column) th.setAttribute('aria-sort', 'ascending');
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
  const modeHeader = document.createElement('th');
  modeHeader.textContent = 'Режим';
  header.cells[2].before(modeHeader);
  search.oninput = issues.onchange = render;
  byId('schedule').onclick = async () => {
    const run = ++generation;
    unit.value = scheduleUnit(project());
    checked = [];
    render();
    dialog.showModal();
    const pending = [];
    for (const line of project().pipelines) {
      byId('scheduleName').textContent = 'Пересчёт трубопроводов… ' + pending.length + ' из ' + project().pipelines.length;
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
