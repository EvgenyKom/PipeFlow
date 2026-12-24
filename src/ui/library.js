import { variantSummary } from '../reports/ckti.js';
import { displayGauge } from '../reports/pressures.js';
import { differences, priorValues } from '../projects/comparison.js';
import { activeLine, sameCalculation, snapshot } from '../projects/workspace.js';
import { number } from './format.js';
import { needsReview, noticeLevel } from '../reports/noticeLevels.js';
import { describe } from './diagnostics.js';
import { pressureUnits as units } from '../reports/labels.js';

const byId = id => document.getElementById(id);
const size = id => id ? id.replace('x', ' × ').replaceAll('.', ',') + ' мм' : 'без выбора';

function velocityLabel(item) {
  const velocity = item.velocityMS === null ? '' : ' · ' + number(item.velocityMS, 3) + ' м/с';
  return velocity + (item.velocityAccepted ? '' : ' · нет подтверждения по скорости');
}

function summaryLabel(summary) {
  const item = priorValues(summary);
  return size(item.pipeId) + variantSummary(item) + velocityLabel(item);
}

export function groupLines(pipelines, query, nodeNames = [], manualOrder = false) {
  const term = query.toLocaleLowerCase('ru').trim();
  const groups = new Map();
  for (const name of nodeNames) {
    if (name.toLocaleLowerCase('ru').includes(term)) groups.set(name, []);
  }
  for (const line of pipelines) {
    const { pipeSystem, name } = line.calculation.values;
    const system = pipeSystem.trim();
    if (!((system || 'Без узла') + ' ' + name).toLocaleLowerCase('ru').includes(term)) continue;
    if (!groups.has(system)) groups.set(system, []);
    groups.get(system).push(line);
  }
  if (manualOrder) {
    const order = new Map(nodeNames.map((name, i) => [name, i]));
    const rank = name => name ? order.get(name) ?? order.size : -1;
    return [...groups].sort(([a], [b]) => rank(a) - rank(b));
  }
  for (const lines of groups.values()) {
    lines.sort((a, b) => a.calculation.values.name.localeCompare(b.calculation.values.name, 'ru'));
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b, 'ru'));
}

export function renderLibrary(project, open, remove, duplicate, addLine, manageNode, manageLine) {
  const term = byId('librarySearch').value.trim();
  const list = byId('libraryList');
  const collapsed = new Set([...list.querySelectorAll('details[data-system]:not([open])')]
    .filter(group => group.dataset.project === project.id).map(group => group.dataset.system));
  const groups = groupLines(project.pipelines, term, project.nodeNames, project.manualOrder);
  const totals = new Map();
  for (const line of project.pipelines) {
    const node = line.calculation.values.pipeSystem.trim();
    totals.set(node, (totals.get(node) ?? 0) + 1);
  }
  list.replaceChildren();
  if (!groups.length) list.textContent = term ? 'Трубопроводы не найдены.' : 'Создайте технологический узел или добавьте трубопровод.';
  for (const [system, lines] of groups) {
    const group = document.createElement('details');
    group.dataset.system = system;
    group.dataset.project = project.id;
    group.open = Boolean(term) || !collapsed.has(system);
    const heading = document.createElement('summary');
    heading.dataset.kind = 'node';
    heading.dataset.node = system;
    heading.textContent = system || 'Без узла';
    const add = document.createElement('button');
    add.className = 'add-line';
    add.textContent = '＋';
    add.title = 'Добавить трубопровод · ' + heading.textContent;
    add.setAttribute('aria-label', add.title);
    add.onclick = () => {
      group.open = true;
      addLine(system);
    };
    const count = document.createElement('span');
    count.className = 'node-count';
    count.textContent = totals.get(system) ?? 0;
    count.title = 'Сохранено трубопроводов — ' + count.textContent;
    heading.append(count);
    heading.title = 'Перетащите для перемещения · Ctrl для копии';
    const node = document.createElement('div');
    node.className = 'node';
    node.append(group, add);
    heading.prepend(document.querySelector('.node-field .icon').cloneNode(true));
    group.append(heading);
    if (system) {
      const manage = document.createElement('button');
      manage.className = 'manage-node';
      manage.textContent = '⋯';
      manage.title = 'Действия с узлом «' + system + '»';
      manage.setAttribute('aria-label', manage.title);
      manage.onclick = () => manageNode(system, manage);
      node.append(manage);
    }
    for (const line of lines) group.append(lineEntry(project, line, open, remove, duplicate, manageLine));
    list.append(node);
  }
}

function lineEntry(project, line, open, remove, duplicate, manageLine) {
  const values = displayGauge(line.calculation.values);
  const row = document.createElement('article');
  row.dataset.kind = 'line';
  row.dataset.line = line.id;
  row.dataset.node = values.pipeSystem.trim();
  const current = line.id === project.activePipeId;
  row.classList.toggle('active', current);
  const button = document.createElement('button');
  button.className = 'open-line';
  const name = document.createElement('span');
  name.className = 'line-title';
  name.append(document.querySelector('.line-name .icon').cloneNode(true), values.name || 'Без названия');
  if (current) {
    button.setAttribute('aria-current', 'true');
    button.setAttribute('aria-describedby', 'draftState');
    const marker = document.createElement('span');
    marker.className = 'draft-marker';
    marker.title = 'Есть несохранённые изменения';
    marker.setAttribute('aria-hidden', 'true');
    name.append(marker);
  }
  button.onclick = () => open(line);
  const info = document.createElement('span');
  const saved = priorValues(line.summary);
  info.textContent = [
    number(saved.temperatureC, 1, 0) + ' °C', values.pressure + ' ' + units[values.unit] + ' изб.',
    number(saved.flowTH, 2, 0) + ' т/ч',
  ].join(' · ');
  const warnings = document.createElement('span');
  warnings.className = 'caution';
  const important = (saved.modes?.flatMap(mode => mode.warnings) ?? saved.warnings).filter(code => needsReview(noticeLevel(code)));
  warnings.title = important.map(code => describe({ code })).join(' ');
  warnings.textContent = important.length ? 'Проверить · ' + important.length : '';
  const title = document.createElement('span');
  if (line.summary.legacy) title.append('Архив · ');
  const dimension = document.createElement(saved.pipeId ? 'strong' : 'span');
  dimension.textContent = size(saved.pipeId);
  title.append(dimension);
  if (saved.modes) title.append(' · ' + saved.modes.length + ' режима');
  const detail = document.createElement('span');
  detail.textContent = variantSummary(saved) + velocityLabel(saved);
  detail.className = info.className = 'line-detail';
  title.append(detail);
  button.append(name, title, info, warnings);
  const actions = document.createElement('button');
  actions.className = 'line-actions';
  actions.textContent = '⋯';
  actions.setAttribute('aria-label', 'Действия с трубопроводом «' + values.name + '»');
  actions.title = actions.getAttribute('aria-label');
  button.title = [title.textContent, info.textContent, warnings.title, 'Перетащите для перемещения · Ctrl для копии'].filter(Boolean).join('\n');
  actions.onclick = () => manageLine(line, actions, () => duplicate(line), () => remove(line));
  row.append(button, actions);
  return row;
}

function versionLabel(summary) {
  if (summary.legacy) return 'Версии расчёта в архиве не указаны.';
  return 'Методика ' + summary.methodVersion + ', свойства ' + summary.thermoVersion
    + ', правила СТО ' + (summary.stoVersion ?? 'не указаны') + ', каталог ' + summary.catalogVersion + ', API ' + summary.apiVersion + '.';
}

export function compareSaved(project, result, versions = []) {
  const saved = activeLine(project);
  const line = saved ?? (project.draft.referenceSummary && {
    calculation: project.draft, summary: project.draft.referenceSummary,
  });
  const { original, manualPipeId } = project.draft;
  const missing = Boolean(manualPipeId && result?.selectionMode === 'automatic');
  const edited = line && !sameCalculation(line.calculation, project.draft);
  const messages = [];
  function addVersion(summary) {
    const text = versionLabel(summary);
    messages.push(text);
    versions.push(text);
  }
  if (original && !edited) {
    messages.push('Исходный расчёт v' + original.version + ' · набор ' + original.inputs.catalog
      + ' · ручной выбор ' + size(original.manualChoice) + '.');
    if (original.inputs.pressureType === 'absolute') {
      messages.push('Исходное абсолютное давление ' + original.inputs.pressure + ' '
        + units[original.inputs.unit] + ' переведено в избыточное для формы.');
    }
    if (original.version === 1 || original.custom.length) {
      messages.push('Исторические размеры сохранены в архиве. Пересчёт использует действующий сортамент.');
    }
  }
  const changed = line && !edited && result ? differences(line, result) : [];
  const mismatch = changed.length > 0;
  const versionsChanged = changed.includes('версии');
  if (mismatch) {
    messages.push('При тех же исходных данных пересчёт отличается от сохранённой сводки.');
    if (line.summary.warnings?.includes('STO_OVERRIDE') && !result.sto?.override) {
      messages.push('Подтверждение выхода за ограничения СТО сброшено.');
    }
    messages.push((saved ? 'Сохранено · ' : 'Из файла · ') + summaryLabel(line.summary) + '.');
    if (versionsChanged || line.summary.legacy) addVersion(line.summary);
    messages.push('Различаются следующие параметры — ' + changed.join(', ') + '.');
  }
  if (missing) messages.push('Прежний размер ' + size(manualPipeId) + ' отсутствует. Замена требует подтверждения.');
  if (messages.length && result) {
    const current = snapshot(result);
    messages.push('Текущий пересчёт · ' + summaryLabel(current) + '.');
    if (versionsChanged) addVersion(current);
  }
  return { missing, mismatch, messages };
}
