import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { changeNode } from '../../src/projects/nodes.js';
import { arrangeTree, renamePipeline } from '../../src/projects/tree.js';
import { newProject, workspace, saveLine, activeLine, projectNodes } from '../../src/projects/workspace.js';
import { nodeDocument, planNodeImport, prepareNodeImport } from '../../src/io/nodeFile.js';
import { decodeFile, decodeWorkspace, encode, exportDocument, prepareImport } from '../../src/io/files.js';
import { prepareRequest } from '../../src/ui/form.js';
import { localApiAdapter } from '../../src/adapters/localApiAdapter.js';
import { groupLines } from '../../src/ui/library.js';

const fixture = readFileSync(new URL('../fixtures/projects/calculation-v2.json', import.meta.url), 'utf8');
async function example() {
  const { values, manualPipeId, atmLocked } = decodeFile(fixture).calculation;
  const a = newProject('Первый', { values, manualPipeId, atmLocked });
  const b = newProject('Второй', a.draft);
  b.atmosphere = { value: '95', locked: false };
  b.nodeNames = ['Узел'];
  const state = workspace(a);
  state.projects.push(b);
  const result = await localApiAdapter.calculatePipeline(prepareRequest(values, manualPipeId).request);
  a.nodeNames = ['Я', 'Узел', 'А'];
  for (const name of ['В', 'Б', 'А']) {
    a.activePipeId = null;
    Object.assign(a.draft.values, { name, pipeSystem: 'Узел' });
    saveLine(a, result);
  }
  const line = { kind: 'line', project: a.id, line: a.activePipeId };
  const node = { kind: 'node', project: a.id, node: 'Узел' };
  const other = { kind: 'project', project: b.id };
  return { state, a, b, line, node, other };
}

const groups = (p, query = '') => groupLines(p.pipelines, query, p.nodeNames, p.manualOrder);
const names = p => groups(p).find(([name]) => name === 'Узел')[1].map(l => l.calculation.values.name);

test('файл узла включает только сохранённые линии в порядке дерева, без черновика и других узлов', async () => {
  const { a, state, b } = await example();
  a.draft.values.flow = '9000';
  a.pipelines[1].calculation.values.pipeSystem = 'Я';
  expect(nodeDocument(a, 'Узел').pipelines.map(line => line.calculation.values.name)).toEqual(['А', 'В']);
  a.manualOrder = true;
  const data = decodeFile(encode(nodeDocument(a, 'Узел')));
  expect(data).toEqual({ application: 'pipeflow-node', version: 1, name: 'Узел', pipelines: [a.pipelines[0], a.pipelines[2]] });
  state.activeProjectId = b.id;
  const before = structuredClone(state);
  const next = prepareNodeImport(state, data, true);
  expect(state).toEqual(before);
  const imported = decodeWorkspace(encode(next)).projects[1];
  expect(names(imported)).toEqual(['В', 'А']);
  expect(imported.draft).toEqual(b.draft);
  expect(imported.atmosphere).toEqual(b.atmosphere);
  expect(imported.pipelines[0].calculation).toEqual(data.pipelines[0].calculation);
  expect(imported.pipelines[0].id).not.toBe(a.pipelines[0].id);
  expect(imported.pipelines[0].summary).toEqual(a.pipelines[0].summary);
});

test('узел по умолчанию копируется, исходная линия и активный черновик не меняются', async () => {
  const { state, a } = await example();
  const data = nodeDocument(a, 'Узел');
  const next = prepareNodeImport(prepareNodeImport(state, data), data);
  const p = decodeFile(encode(exportDocument(next, 'project'))).project;
  expect(projectNodes(p)).toEqual(['А', 'Узел', 'Я', 'Узел (копия)', 'Узел (копия 2)']);
  expect(p.pipelines).toHaveLength(9);
  expect(p.pipelines.at(-1).calculation.values.pipeSystem).toBe('Узел (копия 2)');
  expect(activeLine(p)).toEqual(activeLine(a));
  expect(p.draft).toEqual(a.draft);
  expect(data.pipelines[0].calculation.values.pipeSystem).toBe('Узел');
});

test('объединение сохраняет разные версии и пропускает повторы независимо от порядка ключей и ID', async () => {
  const { state, a } = await example();
  const data = nodeDocument(a, 'Узел');
  const [first, second, third] = data.pipelines;
  first.id = 'external';
  first.summary = Object.fromEntries(Object.entries(first.summary).reverse());
  second.calculation.values.flow = '860';
  third.calculation.values.name = 'Д';
  const plan = planNodeImport(a, data, true);
  expect(plan.skipped).toEqual([first]);
  expect(plan.conflicts).toEqual([second]);
  const next = prepareNodeImport(state, data, true);
  expect(names(next.projects[0])).toEqual(['А', 'Б', 'В', 'Б', 'Д']);
  expect(prepareNodeImport(next, data, true)).toEqual(next);
});

test('можно передать пустой узел, нельзя экспортировать группу без узла или подменить содержимое', async () => {
  const { state, a, b } = await example();
  const empty = nodeDocument(a, 'Я');
  const imported = prepareNodeImport(workspace(b), decodeFile(encode(empty))).projects[0];
  expect(projectNodes(imported)).toEqual(['Узел', 'Я']);
  expect(imported.pipelines).toEqual([]);
  expect(() => nodeDocument(a, '')).toThrow();
  expect(() => prepareNodeImport(state, state)).toThrow(/pfnode/);
  const data = nodeDocument(a, 'Узел');
  expect(() => prepareImport(state, data)).toThrow(/Импорт узла/);
  expect(() => decodeFile(JSON.stringify({ ...data, name: 'Я' }))).toThrow(/другого узла/);
  expect(() => decodeFile(JSON.stringify({ ...empty, name: ' ' }))).toThrow();
  expect(() => decodeFile(JSON.stringify({ ...empty, version: 2 }))).toThrow();
  expect(() => decodeFile(JSON.stringify({ ...data, pipelines: [data.pipelines[0], data.pipelines[0]] }))).toThrow();
});

test('лимит учитывает только добавляемые линии, при ошибке проект остаётся целым', async () => {
  const { state, a } = await example();
  const data = nodeDocument(a, 'Узел');
  const line = a.pipelines[0];
  while (a.pipelines.length < 1000) a.pipelines.push({ ...line, id: String(a.pipelines.length) });
  expect(planNodeImport(a, data, true).exceedsLimit).toBe(false);
  expect(() => prepareNodeImport(state, data)).toThrow(/1000/);
  expect(a.pipelines).toHaveLength(1000);
  expect(a.manualOrder).toBeUndefined();
});

test('порядок проектов и независимая копия с новой активной линией', async () => {
  const { state, a, b, other } = await example();
  const source = { kind: 'project', project: a.id };
  const target = { ...other, after: true };
  const { next } = arrangeTree(state, source, target);
  expect(next.projects.map(p => p.id)).toEqual([b.id, a.id]);
  expect(next.activeProjectId).toBe(a.id);
  const copied = decodeWorkspace(encode(arrangeTree(state, source, target, true).next)).projects[2];
  expect(copied.id).not.toBe(a.id);
  expect(copied.name).toBe('Первый (копия)');
  expect(activeLine(copied).id).not.toBe(a.activePipeId);
  expect(activeLine(copied).calculation).toEqual(a.draft);
});

test('узлы и линии сохраняют порядок после поиска и обмена JSON', async () => {
  const { state, a, line, node } = await example();
  expect(names(a)).toEqual(['А', 'Б', 'В']);
  const reordered = arrangeTree(state, node, { ...node, node: 'А' }).next;
  const { next, questions } = arrangeTree(reordered, line, { ...node, line: a.pipelines[0].id, after: true });
  expect(questions).toEqual([]);
  const p = decodeFile(encode(exportDocument(next, 'project'))).project;
  expect(projectNodes(p)).toEqual(['Узел', 'А', 'Я']);
  expect(names(p)).toEqual(['Б', 'В', 'А']);
  const renamed = changeNode(next, 'Узел', 'Цех', 'rename', p.id);
  expect(projectNodes(renamed.projects[0])).toEqual(['Цех', 'А', 'Я']);
  expect(groups(p, 'узел')[0][1].map(l => l.calculation.values.name)).toEqual(names(p));
  expect(encode(decodeWorkspace(encode(next)))).toBe(encode(next));
  expect(a.manualOrder).toBeUndefined();
  p.manualOrder = 'да';
  expect(() => encode(workspace(p))).toThrow();
});

test('смена узла сохраняет правки в форме и копирование не переключает линию', async () => {
  const { state, a, line, node } = await example();
  a.draft.values.flow = '1555';
  const moved = arrangeTree(state, line, { ...node, node: 'Я' }).next.projects[0];
  expect(moved.draft.values).toMatchObject({ flow: '1555', pipeSystem: 'Я' });
  expect(activeLine(moved).calculation.values).toMatchObject({ flow: '1300', pipeSystem: 'Я' });
  const copy = arrangeTree(state, line, node, true).next.projects[0];
  expect(copy.activePipeId).toBe(a.activePipeId);
  expect(copy.draft).toEqual(a.draft);
  expect(names(copy)).toEqual(['А', 'Б', 'В', 'А (копия)']);
});

test('трубопровод нельзя перетащить в другой проект, на проект или в группу без узла', async () => {
  const { state, line, node, other } = await example();
  const before = structuredClone(state);
  for (const target of [other, { ...other, node: 'Узел' }, { ...other, project: line.project }, { ...node, node: '' }]) {
    for (const copy of [false, true]) expect(() => arrangeTree(state, line, target, copy)).toThrow('том же проекте');
  }
  expect(state).toEqual(before);
});

test('перенос узла между проектами защищает черновики, давления и совпадающие записи', async () => {
  const { state, a, b, node, other } = await example();
  a.draft.values.flow = '777';
  b.pipelines.push(structuredClone(activeLine(a)));
  const before = structuredClone(state);
  const { next, questions } = arrangeTree(state, node, other);
  expect(questions.join(' ')).toMatch(/Перенести.*черновик.*Оставить обе/);
  const [from, to] = decodeWorkspace(encode(next)).projects;
  expect(from.activePipeId).toBeNull();
  expect(from.draft).toEqual({ ...a.draft, values: { ...a.draft.values, pipeSystem: '' } });
  expect(to.draft).toEqual(b.draft);
  expect(to.pipelines[1].id).not.toBe(a.activePipeId);
  expect(to.pipelines[1].calculation).toEqual(activeLine(a).calculation);
  expect(state).toEqual(before);
});

test('одноимённые узлы объединяются с подтверждением, копия получает отдельное имя', async () => {
  const { state, node, other } = await example();
  const { next, questions } = arrangeTree(state, node, other);
  expect(questions.join(' ')).toContain('Объединить');
  expect(projectNodes(next.projects[0])).not.toContain('Узел');
  expect(next.projects[0].draft.values.pipeSystem).toBe('');
  expect(names(next.projects[1])).toEqual(['А', 'Б', 'В']);
  const copy = arrangeTree(state, node, node, true).next.projects[0];
  expect(copy.pipelines).toHaveLength(6);
  expect(projectNodes(copy)).toEqual(['А', 'Узел (копия)', 'Узел', 'Я']);
  expect(new Set(copy.pipelines.map(l => l.id)).size).toBe(6);
});

test('перенос пустого узла и проверка ограничения числа линий', async () => {
  const { state, b, node, other } = await example();
  const { next } = arrangeTree(state, { ...node, node: 'Я' }, other);
  expect(projectNodes(next.projects[1])).toEqual(['Узел', 'Я']);
  b.pipelines = Array(1000).fill(state.projects[0].pipelines[0]);
  expect(() => arrangeTree(state, node, other)).toThrow('1000');
});

test('переименование в дереве сохраняет правки в карточке и исходную сводку', async () => {
  const { state, a } = await example();
  a.draft.values.flow = '777';
  const renamed = decodeWorkspace(encode(renamePipeline(state, a.activePipeId, 'Насос'))).projects[0];
  expect(renamed.draft.values).toMatchObject({ name: 'Насос', flow: '777' });
  expect(activeLine(renamed).calculation.values).toMatchObject({ name: 'Насос', flow: '1300' });
  expect(activeLine(renamed).summary).toEqual(activeLine(a).summary);
  expect(activeLine(a).calculation.values.name).toBe('А');
  expect(() => renamePipeline(state, a.activePipeId, 'Б')).toThrow(/уже есть/);
  a.draft.values.name = 'Другое название';
  expect(() => renamePipeline(state, a.activePipeId, 'Насос')).toThrow(/карточке/);
});
