import { differences, priorValues } from '../projects/comparison.js';
import { activeLine, sameCalculation, snapshot } from '../projects/workspace.js';
import { number } from './format.js';
import { describe } from './diagnostics.js';
import { pressureUnits as units } from '../reports/labels.js';

const byId = id => document.getElementById(id);
const size = id => id ? id.replace('x', ' × ').replaceAll('.', ',') + ' мм' : 'без выбора';

function summaryLabel(summary) {
  const item = priorValues(summary);
  const velocity = item.velocityMS === null ? '' : ' · ' + number(item.velocityMS, 3) + ' м/с';
  return size(item.pipeId) + velocity + (item.velocityAccepted ? '' : ' · нет подтверждения по скорости');
}

export function renderLibrary(project, open, remove) {
  const term = byId('librarySearch').value.toLocaleLowerCase('ru').trim();
  const lines = project.pipelines.filter(({ calculation: { values } }) =>
    (values.pipeSystem + ' ' + values.name).toLocaleLowerCase('ru').includes(term));
  lines.sort((a, b) => {
    const x = a.calculation.values;
    const y = b.calculation.values;
    return x.pipeSystem.localeCompare(y.pipeSystem, 'ru') || x.name.localeCompare(y.name, 'ru');
  });
  const list = byId('libraryList');
  byId('libraryCount').textContent = lines.length + ' из ' + project.pipelines.length;
  list.replaceChildren();
  if (!lines.length) list.textContent = term ? 'Линии не найдены.' : 'Сохраните линию, чтобы добавить её в реестр.';
  for (const line of lines) {
    const { values } = line.calculation;
    const row = document.createElement('article');
    row.classList.toggle('active', line.id === project.activePipeId);
    const button = document.createElement('button');
    button.className = 'open-line';
    button.textContent = [values.pipeSystem, values.name || 'Без названия'].filter(Boolean).join(' / ');
    button.onclick = () => open(line);
    const info = document.createElement('div');
    const saved = priorValues(line.summary);
    const prefix = line.summary.legacy ? 'Архив' : 'Сохранено';
    info.textContent = [
      prefix, number(saved.temperatureC, 1) + ' °C', values.pressure + ' ' + units[values.unit] + ' изб.',
      number(saved.flowTH) + ' т/ч', summaryLabel(line.summary),
    ].join(' · ');
    const warnings = document.createElement('p');
    warnings.className = 'caution';
    warnings.textContent = saved.warnings.map(code => describe({ code })).join(' ');
    info.append(warnings);
    const del = document.createElement('button');
    del.className = 'remove';
    del.textContent = 'Удалить';
    del.setAttribute('aria-label', 'Удалить линию ' + values.name);
    del.onclick = () => remove(line);
    row.append(button, info, del);
    list.append(row);
  }
}

function versionLabel(summary) {
  if (summary.legacy) return 'Версии расчёта в архиве не указаны.';
  return 'Методика ' + summary.methodVersion + ', свойства ' + summary.thermoVersion
    + ', каталог ' + summary.catalogVersion + ', API ' + summary.apiVersion + '.';
}

export function compareSaved(project, result) {
  const saved = activeLine(project);
  const line = saved ?? (project.draft.referenceSummary && {
    calculation: project.draft, summary: project.draft.referenceSummary,
  });
  const { original, manualPipeId } = project.draft;
  const missing = Boolean(manualPipeId && result?.selectionMode === 'automatic');
  const edited = line && !sameCalculation(line.calculation, project.draft);
  const messages = [];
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
    messages.push((saved ? 'Сводка реестра · ' : 'Из файла · ') + summaryLabel(line.summary) + '.');
    if (versionsChanged || line.summary.legacy) messages.push(versionLabel(line.summary));
    messages.push('Различаются следующие параметры — ' + changed.join(', ') + '.');
  }
  if (missing) messages.push('Прежний размер ' + size(manualPipeId) + ' отсутствует. Замена требует подтверждения.');
  if (messages.length && result) {
    const current = snapshot(result);
    messages.push('Текущий пересчёт · ' + summaryLabel(current) + '.');
    if (versionsChanged) messages.push(versionLabel(current));
  }
  return { missing, mismatch, messages };
}
