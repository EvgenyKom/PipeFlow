import { cktiAuto, isCkti, regimeById, validVariant, variantById } from '../data/ckti.js';
import catalog from '../data/catalogs/sto-747-2014.json' with { type: 'json' };
import velocities from '../data/velocities.json' with { type: 'json' };
import { checkObject } from '../validation/fields.js';
import { maxLines, maxProjects, scheduleUnits } from '../projects/workspace.js';
import { modeFields, maxFieldLength, valueFields, parseNumber } from '../projects/fields.js';
const catalogIds = new Set([catalog.id, ...catalog.tables.map(item => item.id)]);
const purposes = new Set(velocities.purposes.map(item => item.id));

export function requireValid(condition, message = 'Неверная структура файла или значение поля.') {
  if (!condition) throw new Error(message);
}

export function shape(value, fields, optional = []) {
  requireValid(checkObject(value, '', fields, optional).length === 0);
}

export function text(value, limit, required = false) {
  requireValid(typeof value === 'string' && value.length <= limit && !/[\n\r]/.test(value)
    && (!required || value.trim().length > 0));
}

export function pipeKey(value) {
  requireValid(value === null || (typeof value === 'string' && value.length <= 60
    && /^\d+(?:\.\d+)?x\d+(?:\.\d+)?$/.test(value)), 'Некорректный ключ размера трубы.');
}

function identified(item) {
  text(item.id, 100, true);
  text(item.updatedAt, 64, true);
  requireValid(Number.isFinite(Date.parse(item.updatedAt)), 'Некорректная дата записи.');
}

export function collection(items, limit) {
  requireValid(Array.isArray(items) && items.length <= limit, 'Неверный список или превышено число записей.');
  requireValid(new Set(items.map(item => item?.id)).size === items.length, 'В файле повторяются идентификаторы.');
}

// Черновик допускает незавершённый числовой ввод. Расчёт проверяет API при открытии.
export function checkCalculation(item) {
  shape(item, ['values', 'manualPipeId', 'atmLocked'], ['original', 'referenceSummary', 'manualVariantId', 'operatingModes', 'primaryIndex']);
  if (Object.hasOwn(item, 'referenceSummary')) {
    checkSummary(item.referenceSummary);
    requireValid(!item.referenceSummary.legacy);
  }
  if (Object.hasOwn(item, 'original')) checkOriginal(item.original);
  const v = item.values;
  shape(v, valueFields);
  if ('operatingModes' in item || 'primaryIndex' in item) {
    const { operatingModes: modes, primaryIndex } = item;
    requireValid(Array.isArray(modes) && modes.length >= 2 && modes.length <= 3
      && Number.isInteger(primaryIndex) && modes[primaryIndex], 'Проверьте число режимов и основной режим.');
    const labels = new Set();
    for (const mode of modes) {
      shape(mode, ['label', ...modeFields]);
      text(mode.label, 60, true);
      labels.add(mode.label.trim().toLowerCase());
      for (const key of modeFields) text(mode[key], maxFieldLength);
      requireValid(['pt', 'satSteam', 'satLiquid'].includes(mode.mode));
    }
    requireValid(labels.size === modes.length && modeFields.every(key => v[key] === modes[primaryIndex][key]),
      'Повторяются названия или не совпадают параметры основного режима.');
  }
  for (const key of valueFields) {
    requireValid(typeof v[key] === 'string' && v[key].length <= maxFieldLength,
      'Поля расчёта должны быть строками до ' + maxFieldLength + ' символов.');
    text(v[key], maxFieldLength);
  }
  requireValid((catalogIds.has(v.catalog) || isCkti(v.catalog)) && purposes.has(v.purpose)
    && ['pt', 'satSteam', 'satLiquid'].includes(v.mode)
    && ['kgf', 'mpa', 'kpa', 'bar'].includes(v.unit), 'Неизвестны режим, назначение, единица или сортамент.');
  requireValid(typeof item.atmLocked === 'boolean' && (!item.atmLocked || parseNumber(v.atm) === 101.325),
    'Заблокированное атмосферное давление должно быть 101,325 кПа.');
  pipeKey(item.manualPipeId);
  if (isCkti(v.catalog)) requireValid(item.manualPipeId === null, 'Для ЦКТИ требуется точное исполнение.');
  if (Object.hasOwn(item, 'manualVariantId')) {
    requireValid(validVariant(v.catalog, item.manualVariantId), 'Неизвестное исполнение ЦКТИ.');
  }
  if (item.referenceSummary) checkRegime(item, item.referenceSummary);
}

export function checkOriginal(item) {
  shape(item, ['application', 'version', 'inputs', 'custom'], ['system', 'manualChoice', 'atmLocked']);
  requireValid(item.application === 'kontur' && [1, 2].includes(item.version), 'Неизвестный формат расчёта «Контур».');
  const fields = valueFields.filter(key => key !== 'pipeSystem');
  shape(item.inputs, fields, item.version === 1 ? ['pressureType'] : []);
  for (const field of Object.values(item.inputs)) text(field, maxFieldLength);
  if (item.system !== undefined) text(item.system, maxFieldLength);
  if (item.atmLocked !== undefined) requireValid(typeof item.atmLocked === 'boolean');
  pipeKey(item.manualChoice ?? null);
  requireValid(Array.isArray(item.custom) && item.custom.length <= 200 && item.custom.every(validSize),
    'Некорректные дополнительные размеры.');
}

function validSize(pair) {
  return Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite)
    && pair[0] <= 100000 && pair[0] > 2 * pair[1] && pair[1] > 0;
}

function checkRegime(calculation, summary) {
  requireValid(calculation.operatingModes?.length === summary.modes?.length);
  const catalog = calculation.values.catalog;
  requireValid(isCkti(catalog) === Boolean(summary.ckti), 'Сортамент и сводка не согласованы.');
  if (!summary.ckti) return;
  const { regimeId, variantId } = summary.ckti;
  requireValid(catalog === cktiAuto || catalog === regimeId, 'Другой режим ЦКТИ в сводке.');
  if (calculation.manualVariantId) requireValid(variantId === calculation.manualVariantId);
}

function checkSummary(summary, nested = false) {
  if (summary?.legacy) {
    shape(summary, ['legacy']);
    const old = summary.legacy;
    shape(old, ['temperature', 'flow', 'phase', 'size', 'velocity', 'pass', 'standard'], ['pressure', 'unit']);
    text(old.phase, 200);
    text(old.standard, 300);
    if (old.pressure !== undefined) text(old.pressure, 150);
    if (old.unit !== undefined) text(old.unit, 30);
    requireValid(Number.isFinite(old.temperature) && Number.isFinite(old.flow) && old.flow > 0
      && typeof old.pass === 'boolean' && (old.size === null || validSize(old.size))
      && (old.velocity === null || Number.isFinite(old.velocity)), 'Повреждена прежняя сводка.');
    return;
  }
  const versions = ['methodVersion', 'thermoVersion', 'catalogVersion', 'apiVersion'];
  shape(summary, ['temperatureC', 'pressureAbsPa', 'flowTH', 'phase', 'pipeId', 'velocityMS',
    'velocityAccepted', 'warnings', ...versions], nested ? ['stoVersion', 'ckti'] : ['stoVersion', 'ckti', 'modes']);
  if ('modes' in summary) {
    requireValid(Array.isArray(summary.modes) && [2, 3].includes(summary.modes.length));
    for (const mode of summary.modes) {
      checkSummary(mode, true);
      requireValid(!mode.legacy && mode.pipeId === summary.pipeId
        && mode.ckti?.variantId === summary.ckti?.variantId && mode.ckti?.regimeId === summary.ckti?.regimeId);
    }
  }
  if (Object.hasOwn(summary, 'ckti')) {
    shape(summary.ckti, ['regimeId', 'variantId', 'steel']);
    const { regimeId, variantId, steel } = summary.ckti;
    requireValid(regimeById(regimeId) && summary.stoVersion, 'Неизвестный режим или версия ЦКТИ.');
    if (summary.pipeId === null) requireValid(variantId === null && steel === null);
    else {
      const row = variantById(variantId);
      requireValid(row && row.regimeId === regimeId && row.pipeId === summary.pipeId && row.steel === steel,
        'Сводка не соответствует исполнению ЦКТИ.');
    }
  }
  if (Object.hasOwn(summary, 'stoVersion')) text(summary.stoVersion, 80, true);
  for (const key of versions) text(summary[key], 80, true);
  text(summary.phase, 200, true);
  pipeKey(summary.pipeId);
  requireValid([summary.temperatureC, summary.pressureAbsPa, summary.flowTH].every(Number.isFinite)
    && summary.pressureAbsPa > 0 && summary.flowTH > 0 && typeof summary.velocityAccepted === 'boolean'
    && (summary.pipeId === null
      ? summary.velocityMS === null && !summary.velocityAccepted
      : Number.isFinite(summary.velocityMS) && summary.velocityMS > 0), 'Некорректная сводка трубопровода.');
  requireValid(Array.isArray(summary.warnings) && summary.warnings.length <= 50);
  for (const code of summary.warnings) text(code, 100, true);
}

function checkProject(project) {
  shape(project, ['id', 'updatedAt', 'name', 'object', 'comment', 'activePipeId', 'draft', 'pipelines'], ['nodeNames', 'atmosphere', 'manualOrder', 'schedulePressureUnit',
    'author', 'createdAt', 'revision', 'appVersion']);
  if (project.author !== undefined) text(project.author, 150);
  if (project.createdAt !== undefined) text(project.createdAt, 80, true);
  if (project.appVersion !== undefined) text(project.appVersion, 40, true);
  if (project.revision !== undefined) requireValid(Number.isSafeInteger(project.revision) && project.revision >= 0);
  if (Object.hasOwn(project, 'schedulePressureUnit')) {
    requireValid(scheduleUnits.includes(project.schedulePressureUnit), 'Неизвестная единица давления в ведомости.');
  }
  if (Object.hasOwn(project, 'manualOrder')) requireValid(typeof project.manualOrder === 'boolean');
  if (Object.hasOwn(project, 'atmosphere')) {
    const { atmosphere } = project;
    shape(atmosphere, ['value', 'locked']);
    text(atmosphere.value, maxFieldLength, true);
    const pressure = parseNumber(atmosphere.value);
    requireValid(Number.isFinite(pressure * 1000) && pressure > 0 && typeof atmosphere.locked === 'boolean'
      && (!atmosphere.locked || pressure === 101.325), 'Проверьте атмосферное давление проекта.');
  }
  if (Object.hasOwn(project, 'nodeNames')) {
    const names = project.nodeNames;
    requireValid(Array.isArray(names) && new Set(names).size === names.length);
    for (const name of names) {
      text(name, maxFieldLength, true);
      requireValid(name === name.trim());
    }
  }
  identified(project);
  text(project.name, 150, true);
  text(project.object, 150);
  text(project.comment, 500);
  checkCalculation(project.draft);
  checkLines(project.pipelines);
  requireValid(project.activePipeId === null || project.pipelines.some(line => line.id === project.activePipeId),
    'В проекте отсутствует активный трубопровод.');
}

function checkLines(lines) {
  collection(lines, maxLines);
  for (const line of lines) {
    shape(line, ['id', 'updatedAt', 'calculation', 'summary'], ['originalId']);
    if (line.originalId !== undefined) text(line.originalId, 100, true);
    identified(line);
    checkCalculation(line.calculation);
    checkSummary(line.summary);
    checkRegime(line.calculation, line.summary);
    if (line.summary.legacy) requireValid(line.calculation.original, 'Утерян исходный расчёт «Контура».');
  }
}

export function checkDocument(data) {
  requireValid(data?.version === 1, 'Неподдерживаемая версия файла PipeFlow.');
  const header = ['application', 'version'];
  switch (data.application) {
    case 'pipeflow-node':
      shape(data, [...header, 'name', 'pipelines']);
      text(data.name, maxFieldLength, true);
      requireValid(data.name === data.name.trim(), 'Проверьте название узла.');
      checkLines(data.pipelines);
      requireValid(data.pipelines.every(line => line.calculation.values.pipeSystem.trim() === data.name),
        'В файле есть трубопроводы из другого узла.');
      break;
    case 'pipeflow-library':
      shape(data, [...header, 'pipelines']);
      checkLines(data.pipelines);
      break;
    case 'pipeflow-calculation':
      shape(data, [...header, 'calculation']);
      checkCalculation(data.calculation);
      break;
    case 'pipeflow-project':
      shape(data, [...header, 'project']);
      checkProject(data.project);
      break;
    case 'pipeflow-workspace':
      shape(data, [...header, 'activeProjectId', 'projects']);
      collection(data.projects, maxProjects);
      data.projects.forEach(checkProject);
      requireValid(data.projects.some(item => item.id === data.activeProjectId), 'Не найден активный проект.');
      break;
    default: throw new Error('Неизвестный тип файла PipeFlow.');
  }
  return data;
}
