import limits from '../data/stoLimits.json' with { type: 'json' };
import { kgPerSecondToTonnesPerHour } from '../units/flow.js';
import { maxFieldLength, parseNumber } from './fields.js';
import { pressureToPa } from '../units/pressure.js';
import { kelvinToCelsius } from '../units/temperature.js';

export const scheduleUnits = ['kgf', 'mpa', 'bar'];
export const scheduleUnit = project => project.schedulePressureUnit ?? 'kgf';

export const maxProjects = 100;
export const maxLines = 1000;
const timestamp = () => new Date().toISOString();
export const newId = () => crypto.randomUUID();

export function newProject(name, draft) {
  return {
    id: newId(), name, object: '', comment: '', createdAt: timestamp(), updatedAt: timestamp(),
    pipelines: [], activePipeId: null, draft: structuredClone(draft),
  };
}

export function workspace(project) {
  return { application: 'pipeflow-workspace', version: 1, activeProjectId: project.id, projects: [project] };
}

export function activeProject(state) {
  return state.projects.find(project => project.id === state.activeProjectId);
}

// Сохранённые линии старых проектов уже содержат имя узла в pipeSystem.
export function projectNodes(project) {
  const names = new Set(project.nodeNames);
  for (const line of project.pipelines) {
    const name = line.calculation.values.pipeSystem.trim();
    if (name) names.add(name);
  }
  return project.manualOrder ? [...names] : [...names].sort((a, b) => a.localeCompare(b, 'ru'));
}

export function activeLine(project) {
  return project.pipelines.find(line => line.id === project.activePipeId);
}

function sameModes(a, b) {
  return a.primaryIndex === b.primaryIndex && a.operatingModes?.length === b.operatingModes?.length
    && (!a.operatingModes || a.operatingModes.every((mode, i) =>
      Object.keys(mode).every(key => key === 'pressure'
        ? samePressure({ ...mode, unit: a.values.unit }, { ...b.operatingModes[i], unit: b.values.unit })
        : mode[key] === b.operatingModes[i][key])));
}

export function sameInput(a, b) {
  return sameModes(a, b) && a.manualPipeId === b.manualPipeId && a.manualVariantId === b.manualVariantId && a.atmLocked === b.atmLocked
    && Object.keys(a.values).every(key => a.values[key] === b.values[key]);
}

function samePressure(a, b) {
  if (a.unit === b.unit) return a.pressure === b.pressure;
  const left = parseNumber(a.pressure);
  const right = parseNumber(b.pressure);
  if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
  try {
    const pa = pressureToPa(left, a.unit);
    const pb = pressureToPa(right, b.unit);
    return Math.abs(pa - pb) <= 2 * Number.EPSILON * Math.max(Math.abs(pa), Math.abs(pb));
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return false;
  }
}

export function sameCalculation(a, b) {
  return sameModes(a, b) && a.manualPipeId === b.manualPipeId && a.manualVariantId === b.manualVariantId && samePressure(a.values, b.values) && Object.keys(a.values)
    .every(key => ['name', 'pipeSystem', 'pressure', 'unit'].includes(key) || a.values[key] === b.values[key]);
}

export function projectAtmosphere(project) {
  if (project.atmosphere) return project.atmosphere;
  const { values, atmLocked } = project.draft;
  const pressure = parseNumber(values.atm);
  return pressure > 0 && Number.isFinite(pressure * 1000)
    ? { value: values.atm, locked: atmLocked }
    : { value: '101,325', locked: true };
}

export function projectTemplate(project, template) {
  const { value, locked } = projectAtmosphere(project);
  return { ...template, values: { ...template.values, atm: value }, atmLocked: locked };
}

export function dirtyDraft(project, initial, blank) {
  const line = activeLine(project);
  const draft = project.draft;
  return line ? !sameInput(line.calculation, draft)
    : Boolean(draft.original) || (!sameInput(projectTemplate(project, initial), draft)
      && !sameInput(projectTemplate(project, blank), draft));
}

export function snapshot(result) {
  const { state, selected } = result;
  return {
    ...(result.modes && { modes: result.modes.map(snapshot) }),
    temperatureC: kelvinToCelsius(state.temperatureK),
    pressureAbsPa: state.pressureAbsPa,
    flowTH: kgPerSecondToTonnesPerHour(result.massFlowKgS),
    phase: state.phase,
    pipeId: selected?.pipeId ?? null,
    velocityMS: selected?.velocityMS ?? null,
    velocityAccepted: selected?.velocityAccepted ?? false,
    warnings: result.warnings.map(item => item.code),
    ...(result.ckti && { ckti: {
      regimeId: result.ckti.regimeId, variantId: selected?.variantId ?? null, steel: selected?.steel ?? null,
    } }),
    stoVersion: result.ckti?.ruleVersion ?? limits.version,
    methodVersion: result.methodVersion, thermoVersion: state.thermoVersion,
    catalogVersion: result.catalogVersion, apiVersion: result.apiVersion,
  };
}

export function saveLine(project, result) {
  if (result?.sto?.blocked || result?.modeBlocked) throw new Error('Подбор приостановлен из-за ограничений СТО.');
  if (!result?.ok || !project.draft.values.name.trim()) {
    throw new Error('Укажите название трубопровода и исправьте ошибки расчёта.');
  }
  const old = activeLine(project);
  if (!old && project.pipelines.length >= maxLines) throw new Error('В проекте уже 1000 трубопроводов.');
  delete project.draft.referenceSummary;
  const line = {
    id: old?.id ?? newId(), updatedAt: timestamp(),
    calculation: structuredClone(project.draft), summary: snapshot(result),
  };
  if (old) project.pipelines[project.pipelines.indexOf(old)] = line;
  else project.pipelines.push(line);
  project.activePipeId = line.id;
}

export function openLine(project, line) {
  project.activePipeId = line.id;
  project.draft = structuredClone(line.calculation);
}

export function duplicateLine(project, source) {
  if (project.pipelines.length >= maxLines) throw new Error('В проекте уже 1000 трубопроводов.');
  const copy = structuredClone(source);
  copy.id = newId();
  copy.updatedAt = timestamp();
  const values = copy.calculation.values;
  const names = new Set(project.pipelines.map(line => line.calculation.values.name));
  const base = values.name.trim() || 'Без названия';
  let index = 1;
  do {
    const suffix = index === 1 ? ' (копия)' : ' (копия ' + index + ')';
    values.name = base.slice(0, maxFieldLength - suffix.length).trimEnd() + suffix;
    index++;
  } while (names.has(values.name));
  project.pipelines.push(copy);
  openLine(project, copy);
}

export function deleteLine(project, id) {
  project.pipelines = project.pipelines.filter(line => line.id !== id);
  if (project.activePipeId === id) project.activePipeId = null;
}

// Все изменения импорта выполняются на копии. Совпадение ID не разрешает перезапись.
export function addProjects(state, incoming) {
  if (state.projects.length + incoming.projects.length > maxProjects) {
    throw new Error('Допускается до 100 проектов. Для полной копии доступно отдельное восстановление.');
  }
  const copy = structuredClone(state);
  for (const project of structuredClone(incoming.projects)) {
    const active = project.id === incoming.activeProjectId;
    if (copy.projects.some(item => item.id === project.id)) {
      project.id = newId();
      project.name = project.name.slice(0, 142) + ' (копия)';
    }
    copy.projects.push(project);
    if (active) copy.activeProjectId = project.id;
  }
  return copy;
}
