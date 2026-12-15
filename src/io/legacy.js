import catalog from '../data/catalogs/sto-747-2014.json' with { type: 'json' };
import historical from '../data/catalogs/legacy-v1.json' with { type: 'json' };
import { absoluteToGaugePa, pressureToPa, pressureFromPa } from '../units/pressure.js';
import { parseNumber } from '../projects/fields.js';
import { maxLines, maxProjects } from '../projects/workspace.js';
import { checkOriginal, collection, requireValid, shape } from './schema.js';

function convertCalculation(original) {
  checkOriginal(original);
  const values = { ...original.inputs, pipeSystem: original.system ?? '' };
  const atm = parseNumber(values.atm);
  const locked = original.atmLocked ?? (atm === 101.325);
  let key = values.catalog;
  if (original.version === 1) {
    requireValid(historical.sets.some(set => set.legacyKey === key), 'Неизвестный сортамент версии 1.');
    requireValid(['gauge', 'absolute'].includes(values.pressureType), 'Неизвестный тип давления.');
    if (values.pressureType === 'absolute') {
      const gauge = absoluteToGaugePa({
        pressureAbsPa: pressureToPa(parseNumber(values.pressure), values.unit),
        atmosphericPressurePa: pressureToPa(atm, 'kpa'),
      });
      values.pressure = String(pressureFromPa(gauge, values.unit));
    }
    key = 'all';
  } else if (['10704', '8732', '8734', '20295', 't4', 't5', 't8'].includes(key)) {
    key = 'all';
  }
  delete values.pressureType;
  values.catalog = [catalog, ...catalog.tables].find(set => set.legacyKey === key)?.id;
  return { values, atmLocked: locked, manualPipeId: original.manualChoice ?? null, original };
}

function convertLines(items) {
  collection(items, maxLines);
  return items.map(item => {
    shape(item, ['id', 'updatedAt', 'project', 'summary']);
    return {
      id: item.id, updatedAt: item.updatedAt,
      calculation: convertCalculation(item.project), summary: { legacy: item.summary },
    };
  });
}

function convertProject(project, initial) {
  shape(project, ['id', 'updatedAt', 'name', 'object', 'comment', 'pipelines'], ['activePipeId', 'draft']);
  const pipelines = convertLines(project.pipelines);
  const activePipeId = project.activePipeId ?? null;
  const line = pipelines.find(item => item.id === activePipeId);
  const draft = project.draft == null ? line?.calculation ?? initial : convertCalculation(project.draft);
  requireValid(draft, 'Для пустого проекта нужен начальный черновик.');
  return { ...project, activePipeId, pipelines, draft: structuredClone(draft) };
}

// Значения и сводки «Контура» остаются архивными. При открытии формы API считает заново.
export function migrate(data, initial) {
  const keys = ['application', 'version'];
  if (data.application === 'kontur') {
    return { application: 'pipeflow-calculation', version: 1, calculation: convertCalculation(data) };
  }
  if (data.application === 'kontur-library' && data.version === 2) {
    shape(data, [...keys, 'pipelines']);
    return { application: 'pipeflow-library', version: 1, pipelines: convertLines(data.pipelines) };
  }
  if (data.application === 'kontur-project' && data.version === 3) {
    shape(data, [...keys, 'project']);
    return { application: 'pipeflow-project', version: 1, project: convertProject(data.project, initial) };
  }
  if (data.application === 'kontur-workspace' && data.version === 3) {
    shape(data, [...keys, 'projects', 'activeProjectId']);
    collection(data.projects, maxProjects);
    return {
      application: 'pipeflow-workspace', version: 1,
      activeProjectId: data.activeProjectId, projects: data.projects.map(project => convertProject(project, initial)),
    };
  }
  throw new Error('Неподдерживаемый тип или версия файла «Контур».');
}
