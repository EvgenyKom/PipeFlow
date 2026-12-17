import { kgPerSecondToTonnesPerHour } from '../units/flow.js';
import { parseNumber } from './fields.js';
import { pressureToPa } from '../units/pressure.js';
import { kelvinToCelsius } from '../units/temperature.js';

export const maxProjects = 100;
export const maxLines = 1000;
const timestamp = () => new Date().toISOString();
export const newId = () => crypto.randomUUID();

export function newProject(name, draft) {
  return {
    id: newId(), name, object: '', comment: '', updatedAt: timestamp(),
    pipelines: [], activePipeId: null, draft: structuredClone(draft),
  };
}

export function workspace(project) {
  return { application: 'pipeflow-workspace', version: 1, activeProjectId: project.id, projects: [project] };
}

export function activeProject(state) {
  return state.projects.find(project => project.id === state.activeProjectId);
}

export function activeLine(project) {
  return project.pipelines.find(line => line.id === project.activePipeId);
}

export function sameInput(a, b) {
  return a.manualPipeId === b.manualPipeId && a.atmLocked === b.atmLocked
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
  return a.manualPipeId === b.manualPipeId && samePressure(a.values, b.values) && Object.keys(a.values)
    .every(key => ['name', 'pipeSystem', 'pressure', 'unit'].includes(key) || a.values[key] === b.values[key]);
}

export function dirtyDraft(project, initial, blank) {
  const line = activeLine(project);
  const draft = project.draft;
  return line ? !sameInput(line.calculation, draft)
    : Boolean(draft.original) || (!sameInput(initial, draft) && !sameInput(blank, draft));
}

export function snapshot(result) {
  const { state, selected } = result;
  return {
    temperatureC: kelvinToCelsius(state.temperatureK),
    pressureAbsPa: state.pressureAbsPa,
    flowTH: kgPerSecondToTonnesPerHour(result.massFlowKgS),
    phase: state.phase,
    pipeId: selected?.pipeId ?? null,
    velocityMS: selected?.velocityMS ?? null,
    velocityAccepted: selected?.velocityAccepted ?? false,
    warnings: result.warnings.map(item => item.code),
    methodVersion: result.methodVersion, thermoVersion: state.thermoVersion,
    catalogVersion: result.catalogVersion, apiVersion: result.apiVersion,
  };
}

export function saveLine(project, result) {
  if (result?.sto?.blocked) throw new Error('Подбор приостановлен из-за ограничений СТО.');
  if (!result?.ok || !project.draft.values.name.trim()) {
    throw new Error('Укажите название линии и исправьте ошибки расчёта.');
  }
  const old = activeLine(project);
  if (!old && project.pipelines.length >= maxLines) throw new Error('В проекте уже 1000 линий.');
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
