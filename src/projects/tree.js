import { newId, projectNodes, sameInput, maxLines, maxProjects } from './workspace.js';
import { maxFieldLength } from './fields.js';

const system = line => line.calculation.values.pipeSystem.trim();
const byName = (a, b) => a.localeCompare(b, 'ru');

export function copyName(name, names) {
  for (let i = 1; ; i++) {
    const suffix = i === 1 ? ' (копия)' : ' (копия ' + i + ')';
    const candidate = (name || 'Без названия').slice(0, maxFieldLength - suffix.length).trimEnd() + suffix;
    if (!names.includes(candidate)) return candidate;
  }
}

function insert(list, item, anchor, after) {
  if (anchor === item) return;
  const old = list.indexOf(item);
  if (old >= 0) list.splice(old, 1);
  const index = anchor == null ? list.length : list.indexOf(anchor);
  if (index < 0) throw new Error('Место вставки больше не существует.');
  list.splice(index + (after ? 1 : 0), 0, item);
}

// Зафиксировать видимый порядок целиком, в том числе скрытые поиском строки.
export function preserveTreeOrder(project) {
  if (!project.manualOrder) {
    project.pipelines.sort((a, b) => byName(a.calculation.values.name, b.calculation.values.name));
  }
  project.nodeNames = projectNodes(project);
  project.manualOrder = true;
}

function findProject(state, id) {
  const project = state.projects.find(p => p.id === id);
  if (!project) throw new Error('Проект не найден.');
  return project;
}

// Для строк без узла разрешена только перестановка внутри своей группы.
export function validLineTarget(source, target, currentNode) {
  return source.project === target.project && target.kind !== 'project'
    && Boolean(target.node || (!currentNode && target.line));
}

// Возвращаем предложение целиком. До подтверждения и проверки JSON исходные данные не меняются.
export function arrangeTree(state, source, target, copy = false) {
  const next = structuredClone(state);
  const from = findProject(next, source.project);
  const to = findProject(next, target.project);
  const questions = [];
  const now = new Date().toISOString();
  if (source.kind === 'project') {
    let item = from;
    if (copy) {
      if (next.projects.length >= maxProjects) throw new Error('Допускается до 100 проектов.');
      item = structuredClone(from);
      item.id = newId();
      item.name = copyName(item.name, next.projects.map(p => p.name));
      item.updatedAt = now;
      for (const line of item.pipelines) {
        const id = newId();
        if (item.activePipeId === line.id) item.activePipeId = id;
        line.id = id;
      }
    }
    insert(next.projects, item, to, target.after);
    return { next, questions };
  }

  const cross = from !== to;
  const node = source.kind === 'node';
  const lines = from.pipelines.filter(l => node ? system(l) === source.node : l.id === source.line);
  if (node ? !source.node || !projectNodes(from).includes(source.node) : lines.length !== 1) {
    throw new Error('Элемент дерева не найден.');
  }
  if (!node && !validLineTarget(source, target, system(lines[0]))) {
    throw new Error('Выберите технологический узел в том же проекте.');
  }
  if ((cross || copy) && to.pipelines.length + lines.length > maxLines) {
    throw new Error('В проекте допускается до 1000 трубопроводов.');
  }
  if (cross) {
    questions.push((copy ? 'Скопировать' : 'Перенести') + ' узел «' + source.node
      + '» в проект «' + to.name + '»? Исходные давления сохранятся.');
  }
  if (node && !from.manualOrder) {
    lines.sort((a, b) => byName(a.calculation.values.name, b.calculation.values.name));
  }
  preserveTreeOrder(to);
  to.updatedAt = now;
  if (!copy) from.updatedAt = now;
  let name = target.node ?? '';
  if (node) {
    name = source.node;
    if (copy) name = copyName(name, to.nodeNames);
    if (cross && to.nodeNames.includes(name)) {
      questions.push('Объединить одноимённые узлы «' + name + '»? Все трубопроводы сохранятся.');
    } else {
      insert(to.nodeNames, name, target.node || null, target.after);
    }
    if (!cross && !copy) return { next, questions };
    if (!copy && from.draft.values.pipeSystem.trim() === source.node) {
      from.draft.values.pipeSystem = '';
    }
    if (!copy && from.nodeNames) from.nodeNames = from.nodeNames.filter(n => n !== source.node);
  } else if (name && !to.nodeNames.includes(name)) {
    throw new Error('Целевой узел не найден.');
  }

  const anchor = target.line && to.pipelines.find(l => l.id === target.line);
  if (target.line && (!anchor || system(anchor) !== name)) throw new Error('Место вставки изменилось.');
  const names = to.pipelines.filter(l => system(l) === name).map(l => l.calculation.values.name);
  const duplicates = [];
  const moving = new Set(lines);
  if (cross && !copy) from.pipelines = from.pipelines.filter(l => !moving.has(l));
  for (const original of lines) {
    const line = copy ? structuredClone(original) : original;
    const values = line.calculation.values;
    if (copy && !node) values.name = copyName(values.name, names);
    if (!copy && (cross || system(line) !== name) && names.includes(values.name)) {
      duplicates.push(values.name);
    }
    if (!copy && from.activePipeId === line.id) {
      if (cross) {
        if (!sameInput(findProject(state, source.project).draft, line.calculation)) {
          questions.push('Перенесётся сохранённый трубопровод. Правки останутся в исходном проекте как отдельный черновик.');
        }
        from.activePipeId = null;
      } else if (from.draft.values.pipeSystem.trim() === system(line)) {
        from.draft.values.pipeSystem = name;
      }
    }
    if (copy || (cross && to.pipelines.some(l => l.id === line.id))) line.id = newId();
    if (copy || cross || system(line) !== name) {
      values.pipeSystem = name;
      line.updatedAt = now;
    }
    insert(to.pipelines, line, anchor, target.after);
  }
  if (duplicates.length) {
    questions.push(duplicates.length === 1
      ? 'В месте назначения уже есть трубопровод «' + duplicates[0] + '». Оставить оба?'
      : 'Совпадений названий трубопроводов — ' + duplicates.length + '. Оставить все трубопроводы?');
  }
  return { next, questions };
}

export function renamePipeline(state, id, name) {
  const next = structuredClone(state);
  const project = findProject(next, next.activeProjectId);
  const line = project.pipelines.find(item => item.id === id);
  if (!line) throw new Error('Трубопровод не найден.');
  if (project.pipelines.some(item => item !== line && system(item) === system(line)
    && item.calculation.values.name.trim() === name)) throw new Error('В узле уже есть такой трубопровод.');
  if (project.activePipeId === id) {
    if (project.draft.values.name !== line.calculation.values.name) {
      throw new Error('Имя уже изменено в карточке. Сохраните или отмените правки.');
    }
    project.draft.values.name = name;
  }
  line.calculation.values.name = name;
  line.updatedAt = new Date().toISOString();
  return next;
}
