import { activeProject, newId } from './workspace.js';

export function changeNode(state, source, name, action, targetId) {
  const next = structuredClone(state);
  const from = activeProject(next);
  const dest = next.projects.find(p => p.id === targetId);
  const lines = from.pipelines.filter(l => l.calculation.values.pipeSystem.trim() === source);
  if (action === 'move' && dest === from) throw new Error('Выберите другой проект.');
  const copy = action === 'copy';
  if (!copy) {
    const names = from.nodeNames ?? [];
    from.nodeNames = action === 'rename' && from.manualOrder && !names.includes(name)
      ? names.map(n => n === source ? name : n)
      : names.filter(n => n !== source);
    if (!from.nodeNames.length) delete from.nodeNames;
    if (action !== 'rename') {
      from.pipelines = from.pipelines.filter(l => !lines.includes(l));
      if (lines.some(l => l.id === from.activePipeId)) from.activePipeId = null;
    }
    if (from.draft.values.pipeSystem.trim() === source) {
      from.draft.values.pipeSystem = action === 'rename' ? name : '';
    }
  }
  if (action !== 'delete') {
    dest.nodeNames = [...new Set([...(dest.nodeNames ?? []), name])];
    for (const original of lines) {
      const line = copy ? structuredClone(original) : original;
      line.calculation.values.pipeSystem = name;
      line.updatedAt = new Date().toISOString();
      if (action !== 'rename') {
        if (copy || dest.pipelines.some(l => l.id === line.id)) line.id = newId();
        dest.pipelines.push(line);
      }
    }
    dest.updatedAt = new Date().toISOString();
  }
  return next;
}
