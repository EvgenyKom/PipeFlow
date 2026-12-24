import { activeProject, addProjects, workspace, newId, snapshot } from '../projects/workspace.js';
import { checkDocument, requireValid } from './schema.js';
import { migrate } from './legacy.js';

export const maxBytes = 10_000_000;
const encoder = new TextEncoder();

function checkSize(raw) {
  requireValid(encoder.encode(raw).length <= maxBytes, 'Размер файла превышает 10 000 000 байт.');
}

export function encode(document) {
  const raw = JSON.stringify(checkDocument(document));
  checkSize(raw);
  return raw;
}

function parse(raw) {
  checkSize(raw);
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('Не удалось прочитать файл. Проверьте его содержимое.');
  }
}

export function decodeWorkspace(raw) {
  const state = checkDocument(parse(raw));
  requireValid(state.application === 'pipeflow-workspace', 'Ожидается резервная копия проектов.');
  return state;
}

export function decodeFile(raw, initial) {
  const parsed = parse(raw);
  const migrated = typeof parsed?.application === 'string' && parsed.application.startsWith('kontur')
    ? migrate(parsed, initial) : parsed;
  return checkDocument(migrated);
}

export function exportDocument(state, kind, result = null) {
  const project = activeProject(state);
  if (kind === 'calculation') {
    const calculation = { ...project.draft };
    if (result?.ok && !result.sto?.blocked && !result.modeBlocked) calculation.referenceSummary = snapshot(result);
    return { application: 'pipeflow-calculation', version: 1, calculation };
  }
  if (kind === 'project') return { application: 'pipeflow-project', version: 1, project };
  if (kind === 'workspace') return state;
  throw new Error('Неизвестный вид выгрузки.');
}

export function prepareImport(state, document, restore = false) {
  checkDocument(document);
  requireValid(document.application !== 'pipeflow-node', 'Импорт узла доступен через «Файл» → «Импорт» → «Технологический узел».');
  let next;
  if (restore) {
    requireValid(document.application === 'pipeflow-workspace', 'Для восстановления нужна резервная копия.');
    next = structuredClone(document);
  } else if (document.application === 'pipeflow-library') {
    next = structuredClone(state);
    const lines = activeProject(next).pipelines;
    const ids = new Set(lines.map(line => line.id));
    const signature = line => JSON.stringify([line.originalId ?? line.id, line.calculation, line.summary]);
    const signatures = new Set(lines.map(signature));
    for (const entry of structuredClone(document.pipelines)) {
      if (signatures.has(signature(entry))) continue;
      if (ids.has(entry.id)) {
        entry.originalId ??= entry.id;
        entry.id = newId();
      }
      ids.add(entry.id);
      lines.push(entry);
    }
  } else if (document.application === 'pipeflow-calculation') {
    next = structuredClone(state);
    const project = activeProject(next);
    project.draft = structuredClone(document.calculation);
    project.activePipeId = null;
  } else {
    next = addProjects(state, document.application === 'pipeflow-project' ? workspace(document.project) : document);
  }
  encode(next);
  return next;
}

export function readCalculation(raw, initial) {
  const document = decodeFile(raw, initial);
  if (document.application === 'pipeflow-workspace') return { state: document, legacy: false };
  if (document.application === 'pipeflow-project') {
    const state = workspace(document.project);
    encode(state);
    return { state, legacy: true };
  }
  throw new Error('Для узла или трубопровода выберите «Файл» → «Импорт».');
}
