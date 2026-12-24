import { activeProject, maxLines, newId, projectNodes } from '../projects/workspace.js';
import { copyName, preserveTreeOrder } from '../projects/tree.js';
import { checkDocument, requireValid } from './schema.js';
import { encode } from './files.js';

const linesOf = (project, name) => project.pipelines.filter(line => line.calculation.values.pipeSystem.trim() === name);

export function nodeDocument(project, name) {
  requireValid(projectNodes(project).includes(name), 'Выберите существующий технологический узел.');
  const pipelines = structuredClone(linesOf(project, name));
  if (!project.manualOrder) {
    pipelines.sort((a, b) => a.calculation.values.name.localeCompare(b.calculation.values.name, 'ru'));
  }
  return { application: 'pipeflow-node', version: 1, name, pipelines };
}

// Порядок полей, идентификаторы и даты записей в разных проектах могут отличаться.
function signature(line) {
  return JSON.stringify([line.calculation, line.summary], (_, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
  });
}

export function planNodeImport(project, document, merge = false) {
  checkDocument(document);
  requireValid(document.application === 'pipeflow-node', 'Выберите файл технологического узла .pfnode.');
  const names = projectNodes(project);
  const exists = names.includes(document.name);
  const name = exists && !merge ? copyName(document.name, names) : document.name;
  const existing = merge && exists ? linesOf(project, name) : [];
  const counts = new Map();
  const titles = new Set(existing.map(line => line.calculation.values.name.trim()));
  for (const line of existing) {
    const key = signature(line);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const added = [], skipped = [], conflicts = [];
  for (const line of document.pipelines) {
    const key = existing.length && signature(line);
    // Каждое совпадение учитываем один раз, сохраняя кратность одинаковых линий в узле.
    if (counts.get(key)) {
      counts.set(key, counts.get(key) - 1);
      skipped.push(line);
    } else {
      if (titles.has(line.calculation.values.name.trim())) conflicts.push(line);
      added.push(line);
    }
  }
  return { name, exists, added, skipped, conflicts, exceedsLimit: project.pipelines.length + added.length > maxLines };
}

export function prepareNodeImport(state, document, merge = false) {
  const plan = planNodeImport(activeProject(state), document, merge);
  requireValid(!plan.exceedsLimit, 'В проекте допускается до ' + maxLines + ' трубопроводов.');
  const next = structuredClone(state);
  if (merge && plan.exists && !plan.added.length) return next;
  const project = activeProject(next);
  preserveTreeOrder(project);
  if (!project.nodeNames.includes(plan.name)) project.nodeNames.push(plan.name);
  for (const line of structuredClone(plan.added)) {
    line.originalId ??= line.id;
    line.id = newId();
    if (plan.name !== document.name) line.calculation.values.pipeSystem = plan.name;
    project.pipelines.push(line);
  }
  project.updatedAt = new Date().toISOString();
  encode(next);
  return next;
}
