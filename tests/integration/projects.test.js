import { changeNode } from '../../src/projects/nodes.js';
import { execFileSync } from 'node:child_process';
import { compareRows, displayScheduleRow, scheduleCsv, scheduleRow } from '../../src/ui/schedule.js';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
  activeProject, activeLine, projectAtmosphere, projectTemplate, projectNodes, newProject, workspace, deleteLine, duplicateLine, openLine, saveLine, sameInput, dirtyDraft, scheduleUnit,
} from '../../src/projects/workspace.js';
import { prepareAtmosphere } from '../../src/ui/projectAtmosphere.js';
import { differences } from '../../src/projects/comparison.js';
import { decodeFile, decodeWorkspace, encode, exportDocument, maxBytes, prepareImport } from '../../src/io/files.js';
import { localWorkspace, storageKey } from '../../src/storage/localWorkspace.js';
import { prepareRequest } from '../../src/ui/form.js';
import { localApiAdapter } from '../../src/adapters/localApiAdapter.js';
import { compareSaved, groupLines } from '../../src/ui/library.js';
import { createReport } from '../../src/reports/report.js';
import { reportCsv } from '../../src/io/csv.js';

function fixture(name) {
  return readFileSync(new URL('../fixtures/projects/' + name + '.json', import.meta.url), 'utf8');
}
function sample() {
  const { values, manualPipeId, atmLocked } = decodeFile(fixture('calculation-v2')).calculation;
  return workspace(newProject('Проект', { values, manualPipeId, atmLocked }));
}
function calculate(draft) {
  return localApiAdapter.calculatePipeline(prepareRequest(draft.values, draft.manualPipeId).request);
}

test('копии линии независимы, используют сохранённые параметры и получают разные имена', async () => {
  const state = sample();
  const project = activeProject(state);
  project.draft.values.pipeSystem = 'Узел';
  project.draft.values.name = 'Подача';
  saveLine(project, await calculate(project.draft));
  const source = activeLine(project);
  project.draft.values.flow = '999';
  duplicateLine(project, source);
  const copy = activeLine(project);
  expect(copy.id).not.toBe(source.id);
  expect(copy.calculation).toEqual({ ...source.calculation, values: { ...source.calculation.values, name: 'Подача (копия)' } });
  expect(copy.summary).toEqual(source.summary);
  expect(copy.summary.warnings).not.toBe(source.summary.warnings);
  project.draft.values.name = 'Изменено';
  expect(copy.calculation.values.name).toBe('Подача (копия)');
  duplicateLine(project, source);
  expect(project.draft.values.name).toBe('Подача (копия 2)');
  expect(source.calculation.values.name).toBe('Подача');
  expect(decodeWorkspace(encode(state))).toEqual(state);
});

test.each(['calculation-v1', 'calculation-v2', 'library-v2', 'project-v3', 'workspace-v3'])(
  'перенос оригинала %s и повторное чтение в формате PipeFlow', name => {
    const raw = fixture(name);
    const doc = decodeFile(raw);
    expect(decodeFile(encode(doc))).toStrictEqual(doc);
    expect(fixture(name)).toBe(raw);
    if (doc.calculation) expect(doc.calculation.original).toEqual(JSON.parse(raw));
  },
);

test('ENG-001 · давление v1 преобразуется один раз, прежняя труба остаётся в исходнике', async () => {
  const original = JSON.parse(fixture('calculation-v1'));
  const doc = decodeFile(JSON.stringify(original));
  const draft = decodeFile(encode(doc)).calculation;
  const result = await calculate(draft);
  expect(result.state.pressureAbsPa).toBeCloseTo(493591, 6);
  expect(draft.values.pressure).toBe('0.392266');
  expect(result.selected.pipeId).toBe('426x9');
  expect(result.warnings[0].code).toBe('MANUAL_PIPE_NOT_FOUND');
  expect(draft.manualPipeId).toBe('377x50');
  const comparison = compareSaved(newProject('Перенос', draft), result);
  expect(comparison.missing).toBe(true);
  expect(comparison.messages.join(' ')).toMatch(/377 × 50 мм отсутствует.*подтверждения.*426 × 9 мм/);
  draft.manualPipeId = null;
  expect(draft.original).toEqual(original);
});

test('избыточное давление v1, второй исторический набор и дополнительные размеры', async () => {
  const old = JSON.parse(fixture('calculation-v1'));
  Object.assign(old.inputs, { pressureType: 'gauge', catalog: '1' });
  old.custom = [[377, 50]];
  const { calculation } = decodeFile(JSON.stringify(old));
  expect(calculation.original.custom).toEqual([[377, 50]]);
  expect((await calculate(calculation)).state.pressureAbsPa).toBeCloseTo(594916, 6);
});

test('DATA-004 · историческая сводка не подменяет результат API', async () => {
  const old = JSON.parse(fixture('library-v2'));
  const line = decodeFile(JSON.stringify(old)).pipelines[0];
  const result = await calculate(line.calculation);
  expect(differences(line, result)).toEqual([]);
  old.pipelines[0].summary.velocity = 123;
  const changed = decodeFile(JSON.stringify(old)).pipelines[0];
  expect(differences(changed, result)).toEqual(['скорость']);
  expect(changed.summary.legacy.velocity).toBe(123);
  expect(result.selected.velocityMS).toBeCloseTo(2.824315, 6);
  const project = activeProject(sample());
  project.pipelines.push(changed);
  openLine(project, changed);
  const { mismatch, messages } = compareSaved(project, result);
  expect(mismatch).toBe(true);
  const csv = reportCsv(createReport(result, project.draft.values, { comparison: messages }));
  for (const text of ['123,000 м/с', 'не указаны', '2,824 м/с', result.methodVersion, result.apiVersion]) {
    expect(csv).toContain(text);
  }
  expect(changed.summary.legacy.velocity).toBe(123);
});

test('DATA-004 · правки линии не вызывают сравнения, отсутствие размера видно всегда', async () => {
  const project = activeProject(sample());
  saveLine(project, await calculate(project.draft));
  project.draft.values.flow = '650';
  expect(compareSaved(project, await calculate(project.draft))).toEqual({
    messages: [], missing: false, mismatch: false,
  });
  project.draft.manualPipeId = '377x50';
  const missing = compareSaved(project, await calculate(project.draft));
  expect(missing.missing).toBe(true);
  expect(missing.messages.join(' ')).toContain('377 × 50 мм отсутствует');
});

test('DATA-004 · при тех же данных сравниваются результаты без повтора одинаковых версий', async () => {
  const project = activeProject(sample());
  const result = await calculate(project.draft);
  saveLine(project, result);
  activeLine(project).summary.velocityMS = 123;
  const comparison = compareSaved(project, result);
  expect(comparison.mismatch).toBe(true);
  expect(comparison.messages.join(' ')).toMatch(/123,000 м\/с.*скорость.*Текущий пересчёт/);
  expect(comparison.messages.join(' ')).not.toMatch(/Методика|API/);
});

test('DATA-004 · разные версии методики видны и при совпадении чисел', async () => {
  const project = activeProject(sample());
  const result = await calculate(project.draft);
  saveLine(project, result);
  activeLine(project).summary.methodVersion = 'previous';
  const comparison = compareSaved(project, result);
  expect(comparison.mismatch).toBe(true);
  expect(comparison.messages.join(' ')).toMatch(/previous.*версии.*legacy-2.7/);
});

test('DATA-001 · строка 150 символов читается, переполнение не затирает последнюю запись', () => {
  const state = sample();
  const values = activeProject(state).draft.values;
  values.flow = '1'.padStart(150, '0');
  expect(prepareRequest(values).request).toBeDefined();
  const raw = encode(state);
  const storage = memory(raw);
  const db = localWorkspace(() => storage);
  expect(db.load().state).toEqual(state);
  for (const length of [151, 152]) {
    values.flow = '1'.padStart(length, '0');
    expect(db.save(state)).toContain('150');
    expect(storage.raw).toBe(raw);
    expect(() => encode(state)).toThrow(/150/);
    expect(() => decodeWorkspace(JSON.stringify(state))).toThrow(/150/);
  }
});

test('DATA-002 · новый черновик с нулевым расходом требует подтверждения замены и переживает чтение', async () => {
  const state = sample();
  const project = activeProject(state);
  const initial = structuredClone(project.draft);
  const blank = structuredClone(initial);
  blank.values.name = 'Новый трубопровод';
  project.draft = structuredClone(blank);
  expect(dirtyDraft(project, initial, blank)).toBe(false);
  project.draft.values.flow = '0';
  const result = await calculate(project.draft);
  expect(result.ok).toBe(false);
  expect(() => saveLine(project, result)).toThrow();
  const restored = activeProject(decodeWorkspace(encode(state)));
  expect(restored.draft.values.flow).toBe('0');
  expect(dirtyDraft(restored, initial, blank)).toBe(true);
  expect(restored.pipelines).toEqual([]);
});

test('реестр добавляется без перезаписи черновика и дубликатов, конфликт ID сохраняет обе линии', () => {
  const state = sample();
  const library = decodeFile(fixture('library-v2'));
  const first = prepareImport(state, library);
  expect(prepareImport(first, library)).toEqual(first);
  library.pipelines[0].summary.legacy.velocity = 123;
  const second = prepareImport(first, library);
  const project = activeProject(second);
  expect(project.draft).toEqual(activeProject(state).draft);
  expect(project.pipelines).toHaveLength(2);
  expect(project.pipelines[0].id).not.toBe(project.pipelines[1].id);
  expect(prepareImport(second, library)).toEqual(second);
});

test('изменение ошибочного черновика не меняет линию, открытие явно возвращает её', async () => {
  const state = sample();
  const project = activeProject(state);
  const draft = project.draft;
  const result = await calculate(draft);
  saveLine(project, result);
  const line = activeLine(project);
  expect(line.summary.methodVersion).toBe(result.methodVersion);
  expect(differences(line, result)).toEqual([]);
  draft.values.flow = '';
  expect(sameInput(draft, line.calculation)).toBe(false);
  const restored = activeProject(decodeWorkspace(encode(state)));
  expect(restored.draft.values.flow).toBe('');
  expect(activeLine(restored).calculation.values.flow).toBe('1300');
  openLine(restored, activeLine(restored));
  restored.draft.values.name = 'Изменена';
  saveLine(restored, await calculate(restored.draft));
  expect(restored.pipelines).toHaveLength(1);
  expect(activeLine(restored).id).toBe(line.id);
  deleteLine(restored, line.id);
  expect(restored.activePipeId).toBeNull();
  expect(restored.draft.values.name).toBe('Изменена');
});

test('сохраняются выбор вне диапазона и коды предупреждений', async () => {
  const state = sample();
  const project = activeProject(state);
  project.draft.manualPipeId = '377x9';
  saveLine(project, await calculate(project.draft));
  expect(activeLine(activeProject(decodeWorkspace(encode(state)))).summary).toMatchObject({
    warnings: ['MANUAL_VELOCITY_OUT_OF_RANGE'], pipeId: '377x9', velocityAccepted: false,
  });
});

test.each(['project', 'workspace', 'calculation'])('цикл выгрузки %s и импорт без изменения источника', kind => {
  const state = sample();
  const before = structuredClone(state);
  const doc = decodeFile(encode(exportDocument(state, kind)));
  const next = prepareImport(state, doc);
  expect(state).toEqual(before);
  expect(activeProject(next).draft).toEqual(activeProject(state).draft);
  if (kind !== 'calculation') {
    expect(next.projects).toHaveLength(2);
    expect(activeProject(next).name).toContain('(копия)');
    expect(next.activeProjectId).not.toBe(state.activeProjectId);
  }
  expect(decodeWorkspace(encode(next))).toEqual(next);
});

test('DATA-003 · 100 проектов можно восстановить с исходным активным ID, но нельзя добавить к существующему', () => {
  const state = sample();
  const full = sample();
  while (full.projects.length < 100) full.projects.push(newProject('Копия', activeProject(full).draft));
  full.activeProjectId = full.projects[99].id;
  expect(() => prepareImport(state, full)).toThrow(/100/);
  expect(prepareImport(state, decodeWorkspace(encode(full)), true)).toEqual(full);
  expect(state.projects).toHaveLength(1);
  expect(() => prepareImport(state, exportDocument(full, 'project'), true)).toThrow();
  expect(state.projects).toHaveLength(1);
});

test.each([
  data => { data.version = 2; },
  data => { data.activeProjectId = 'missing'; },
  data => { data.projects.push(data.projects[0]); },
  data => { data.projects[0].activePipeId = 'unknown'; },
  data => { data.projects[0].draft.values.mode = 'wet'; },
  data => { data.projects[0].draft.values.flow = '0'.repeat(151); },
  data => { data.projects[0].draft.values.atm = '90'; },
  data => { data.projects[0].draft.values.unit = 'psi'; },
  data => { data.projects[0].draft.manualPipeId = {}; },
  data => { data.projects[0].draft.values.pressureGaugePa = 0; },
])('нарушение схемы %# отклоняется при записи и чтении', mutate => {
  const state = sample();
  mutate(state);
  expect(() => encode(state)).toThrow();
  expect(() => decodeFile(JSON.stringify(state))).toThrow();
});

test.each([
  data => { data.project.pipelines.push(data.project.pipelines[0]); },
  data => { data.project.pipelines[0].summary.size = [14, 8]; },
  data => { data.project.draft.custom = [[10, 5]]; },
  data => { data.project.draft.version = 4; },
  data => { data.project.draft.inputs.catalog = 'unknown'; },
])('повреждённая запись старого проекта %# исключает частичную загрузку', mutate => {
  const source = JSON.parse(fixture('project-v3'));
  mutate(source);
  expect(() => decodeFile(JSON.stringify(source))).toThrow();
});

test('отказ для недопустимого JSON и превышения размера в байтах UTF-8', () => {
  expect(() => decodeFile('{')).toThrow(/прочитать файл/);
  expect(() => decodeFile('я'.repeat(maxBytes / 2 + 1))).toThrow(/байт/);
});

test('DATA-003 · граница реестра 1000 линий и ограничение полной выгрузки в байтах', async () => {
  const state = sample();
  const project = activeProject(state);
  saveLine(project, await calculate(project.draft));
  const line = activeLine(project);
  project.pipelines = Array.from({ length: 1000 }, (_, i) => ({ ...line, id: String(i) }));
  project.activePipeId = null;
  expect(decodeWorkspace(encode(state)).projects[0].pipelines).toHaveLength(1000);
  project.pipelines.push(line);
  expect(() => encode(state)).toThrow(/число записей/);
  project.pipelines.pop();
  state.projects = Array.from({ length: 20 }, (_, i) => ({ ...project, id: String(i) }));
  state.activeProjectId = '0';
  expect(() => encode(state)).toThrow(/байт/);
  expect(() => decodeWorkspace(JSON.stringify(state))).toThrow(/байт/);
});

test('рабочая область с двумя разными проектами сохраняет черновики и активную линию', async () => {
  const state = sample();
  saveLine(activeProject(state), await calculate(activeProject(state).draft));
  const other = newProject('Второй', activeProject(state).draft);
  other.draft.values.flow = '12,5';
  state.projects.push(other);
  state.activeProjectId = other.id;
  const restored = prepareImport(sample(), decodeFile(encode(state)), true);
  expect(activeProject(restored).draft.values.flow).toBe('12,5');
  expect(activeLine(restored.projects[0]).calculation.values.flow).toBe('1300');
  expect(restored).toEqual(state);
});

function memory(raw = null) {
  return {
    raw,
    getItem(key) { expect(key).toBe(storageKey); return this.raw; },
    setItem(key, text) { expect(key).toBe(storageKey); this.raw = text; },
  };
}

test('повреждённую запись нельзя затереть', () => {
  const storage = memory('{');
  const db = localWorkspace(() => storage);
  expect(db.load().error).toMatch(/повреждено/);
  expect(db.save(sample())).toBeTruthy();
  expect(storage.raw).toBe('{');
});

test('запрет доступа и исчерпание квоты явно видны, возможна повторная запись', () => {
  const deny = () => { throw new Error('недоступно'); };
  expect(localWorkspace(deny).load().error).toBeTruthy();
  const raw = encode(sample());
  const storage = memory(raw);
  const db = localWorkspace(() => storage);
  const { state } = db.load();
  activeProject(state).draft.values.name = 'Изменение';
  const write = storage.setItem;
  storage.setItem = deny;
  expect(db.save(state)).toMatch(/не выполнена/);
  expect(storage.raw).toBe(raw);
  storage.setItem = write;
  expect(db.save(state)).toBe('');
  expect(decodeWorkspace(storage.raw)).toEqual(state);
});

test('вторая вкладка обнаруживает чужую запись даже до получения события storage', () => {
  const storage = memory();
  const first = localWorkspace(() => storage);
  const second = localWorkspace(() => storage);
  first.load();
  second.load();
  const a = sample();
  first.save(a);
  expect(second.save(sample())).toMatch(/вкладке/);
  expect(decodeWorkspace(storage.raw)).toEqual(a);
  expect(first.changed({ key: 'kontur-projects-v3', newValue: 'old' })).toBe('');
  expect(first.changed({ key: null, newValue: null })).toMatch(/вкладке/);
  expect(first.save(sample())).toBeTruthy();
});

test('Переименование и перенос JSON сохраняют сравнение после сброса подтверждения СТО', async () => {
  const state = sample();
  const project = activeProject(state);
  const draft = project.draft;
  draft.manualPipeId = null;
  Object.assign(draft.values, { pressure: '1.7', unit: 'mpa', flow: '300', temp: '70',
    mode: 'pt', catalog: 'sto-747-all', vmin: '2', vmax: '3', purpose: 'netPressure' });
  const result = await localApiAdapter.calculatePipeline(prepareRequest(draft.values, null, true).request);
  saveLine(project, result);
  const doc = decodeFile(encode(exportDocument(state, 'calculation', result)));
  expect(doc.calculation.referenceSummary.pipeId).toBe('219x6');
  const imported = activeProject(prepareImport(sample(), doc));
  openLine(project, activeLine(project));
  for (const item of [project, imported]) {
    item.draft.values.name = 'Вторая линия';
    item.draft.values.pipeSystem = 'Сеть';
    Object.assign(item.draft.values, { pressure: '17', unit: 'bar' });
    const current = await calculate(item.draft);
    expect(current.selected.pipeId).toBe('219x7');
    const check = compareSaved(item, current);
    expect(check.mismatch).toBe(true);
    expect(check.messages.join(' ')).toMatch(/сброшено.*219 × 6.*219 × 7/);
  }
  doc.calculation.referenceSummary.velocityMS = -1;
  expect(() => encode(doc)).toThrow();
});

test('Дерево группирует линии по системе, сохраняя исходный порядок реестра', () => {
  const line = (pipeSystem, name) => ({ calculation: { values: { pipeSystem, name } } });
  const a = line('Сети', 'Подача');
  const b = line(' Сети ', 'Обратная');
  const c = line('', 'Подпитка');
  const d = line('Котёл', 'Пар');
  const records = [a, d, b, c];
  expect(groupLines(records, '')).toEqual([['', [c]], ['Котёл', [d]], ['Сети', [b, a]]]);
  expect(groupLines(records, 'сЕтИ')).toEqual([['Сети', [b, a]]]);
  expect(groupLines(records, 'ОБР')).toEqual([['Сети', [b]]]);
  expect(groupLines(records, 'не существует')).toEqual([]);
  expect(records).toEqual([a, d, b, c]);
});

test('Узлы старого проекта и пустой узел сохраняются при обмене JSON', async () => {
  const state = sample();
  const project = activeProject(state);
  project.draft.values.pipeSystem = 'Сетевая вода';
  saveLine(project, await calculate(project.draft));
  expect(projectNodes(project)).toEqual(['Сетевая вода']);
  project.nodeNames = ['Острый пар', 'Сетевая вода'];
  const transferred = decodeFile(encode(exportDocument(state, 'project'))).project;
  expect(projectNodes(transferred)).toEqual(['Острый пар', 'Сетевая вода']);
  expect(decodeWorkspace(encode(state))).toEqual(state);
  const groups = query => groupLines(transferred.pipelines, query, transferred.nodeNames);
  expect(groups('')).toEqual([['Острый пар', []], ['Сетевая вода', transferred.pipelines]]);
  expect(groups('СЕТЕВАЯ')).toEqual([['Сетевая вода', transferred.pipelines]]);
  expect(groups('острый')).toEqual([['Острый пар', []]]);
  expect(groups('другой')).toEqual([]);
});

test('Некорректные списки узлов отклоняются при загрузке проекта', () => {
  const state = sample();
  for (const names of [null, 'Узел', [1], [''], ['  '], ['А', 'А'], ['а'.repeat(151)]]) {
    activeProject(state).nodeNames = names;
    expect(() => decodeWorkspace(JSON.stringify(state))).toThrow();
  }
});

test('давление проекта меняет абсолютное давление, сохраняя избыточное, ручной выбор и правки', async () => {
  const project = activeProject(sample());
  const initial = structuredClone(project.draft);
  saveLine(project, await calculate(project.draft));
  project.draft.values.flow = '1000';
  const original = structuredClone(project);
  const setting = { value: '95,5', locked: false };
  const { updated, count } = await prepareAtmosphere(project, setting, localApiAdapter);
  expect(project).toEqual(original);
  expect(count).toBe(1);
  expect(updated.draft.values.flow).toBe('1000');
  expect(updated.draft.values.atm).toBe('95,5');
  expect(activeLine(updated).summary.pressureAbsPa).toBe(487766);
  expect(activeLine(updated).calculation.values.pressure).toBe('4');
  expect(activeLine(updated).calculation.manualPipeId).toBe('426x9');
  const restored = activeProject(decodeWorkspace(encode(workspace(updated))));
  expect(projectAtmosphere(restored)).toEqual(setting);
  restored.activePipeId = null;
  restored.draft = projectTemplate(restored, initial);
  expect(restored.draft.values.atm).toBe('95,5');
  expect(dirtyDraft(restored, initial, initial)).toBe(false);
});

test('недопустимое абсолютное давление на второй линии отменяет весь пересчёт', async () => {
  const project = activeProject(sample());
  saveLine(project, await calculate(project.draft));
  project.activePipeId = null;
  Object.assign(project.draft.values, { pressure: '-0,05', unit: 'mpa', name: 'Вакуум', temp: '40' });
  saveLine(project, await calculate(project.draft));
  const original = structuredClone(project);
  await expect(prepareAtmosphere(project, { value: '40', locked: false }, localApiAdapter)).rejects.toThrow('Вакуум');
  expect(project).toEqual(original);
});

test('старое давление берётся из черновика, архив остаётся без изменений', async () => {
  const project = activeProject(sample());
  project.draft.atmLocked = false;
  project.draft.values.atm = '98';
  project.pipelines = decodeFile(fixture('library-v2')).pipelines;
  expect(projectAtmosphere(project)).toEqual({ value: '98', locked: false });
  const result = await prepareAtmosphere(project, { value: '101,325', locked: true }, localApiAdapter);
  expect(result.archives).toBeGreaterThan(0);
  expect(result.updated.pipelines).toEqual(project.pipelines);
});

test.each(['0', '-1', 'Infinity', '1e308', 'сто'])('отклонение давления проекта %s в JSON', value => {
  const state = sample();
  activeProject(state).atmosphere = { value, locked: false };
  expect(() => decodeWorkspace(JSON.stringify(state))).toThrow();
});

test.each(['rename', 'copy', 'move', 'delete'])('узел с линией и черновиком · %s', async action => {
  const state = sample();
  const project = activeProject(state);
  project.nodeNames = ['A'];
  project.draft.values.pipeSystem = 'A';
  saveLine(project, await calculate(project.draft));
  project.draft.values.flow = '900';
  const original = activeLine(project);
  const target = newProject('Проект 2', project.draft);
  state.projects.push(target);
  const next = changeNode(state, 'A', 'B', action, action === 'move' ? target.id : project.id);
  const [first, second] = decodeWorkspace(encode(next)).projects;
  expect(first.draft.values.flow).toBe('900');
  expect(original.calculation.values.pipeSystem).toBe('A');
  expect(first.pipelines.length).toBe(({ rename: 1, copy: 2, move: 0, delete: 0 })[action]);
  expect(second.pipelines.length).toBe(action === 'move' ? 1 : 0);
  if (action === 'rename') expect(first.draft.values.pipeSystem).toBe('B');
  if (action === 'copy') expect(first.pipelines[1].id).not.toBe(original.id);
  if (action !== 'delete') {
    const { cells: row } = await scheduleRow((action === 'move' ? second : first).pipelines.at(-1), localApiAdapter);
    expect(row[0]).toBe('B');
    expect(row[3]).toBe(1300);
    expect(row[5]).toBe('426 × 9');
  }
});

test('отчёты загружаются в Node.js без Vite', () => {
  execFileSync(process.execPath, ['--input-type=module', '-e', "import './src/reports/report.js'"]);
});

async function savedLine() {
  const project = activeProject(sample());
  saveLine(project, await calculate(project.draft));
  return activeLine(project);
}

test('ведомость сортирует давление в Па и сохраняет единицы отображения', async () => {
  const line = await savedLine();
  const rows = await Promise.all([['1', 'mpa'], ['5', 'bar'], ['4', 'kgf'], ['800', 'kpa'], ['', 'bar']]
    .map(([pressure, unit]) => {
      const copy = structuredClone(line);
      Object.assign(copy.calculation.values, { pressure, unit });
      return scheduleRow(copy, localApiAdapter);
    }));
  rows.sort((a, b) => compareRows(a, b, 4, 1));
  expect(rows.map(r => [r.cells[4], r.pressureUnit])).toEqual([
    [4, 'kgf'], [5, 'bar'], [0.8, 'mpa'], [1, 'mpa'], ['Ошибка', 'bar'],
  ]);
  rows.sort((a, b) => compareRows(a, b, 4, -1));
  expect(rows.map(r => r.pressurePa)).toEqual([1000000, 800000, 500000, 392266, null]);
});

test('общая единица ведомости не изменяет параметры линий и порядок давлений', async () => {
  const original = await savedLine();
  const lines = [['4', 'kgf'], ['0,5', 'mpa'], ['-0,1', 'bar'], ['800', 'kpa'], ['', 'bar']]
    .map(([pressure, unit]) => {
      const line = structuredClone(original);
      Object.assign(line.calculation.values, { pressure, unit });
      return line;
    });
  const before = structuredClone(lines);
  const raw = await Promise.all(lines.map(line => scheduleRow(line, localApiAdapter)));
  for (const [unit, first] of [['mpa', 0.392266], ['bar', 3.92266], ['kgf', 4]]) {
    const rows = raw.map(row => displayScheduleRow(row, unit));
    expect(rows[0].cells).toHaveLength(11);
    expect(rows[0].cells[4]).toBe(first);
    expect(rows[0].cells[5]).toBe(raw[0].cells[5]);
    rows.sort((a, b) => compareRows(a, b, 4, 1));
    expect(rows.map(row => row.pressurePa)).toEqual([-10000, 392266, 500000, 800000, null]);
    expect(rows.at(-1).cells[4]).toBe('Ошибка');
  }
  expect(lines).toEqual(before);
});

test('CSV ведомости содержит единый заголовок и числовое давление', async () => {
  const line = await savedLine();
  Object.assign(line.calculation.values, { pressure: '4', unit: 'kgf' });
  const row = await scheduleRow(line, localApiAdapter);
  const project = { name: 'Проект', schedulePressureUnit: 'mpa' };
  const csv = scheduleCsv(project, [displayScheduleRow(row, 'mpa')]);
  const [header, data] = csv.split('\r\n');
  expect(header).toContain('"P изб., МПа";"D × s, мм"');
  expect(header).not.toContain('"Ед."');
  expect(header).toContain('"Трубопровод"');
  expect(header).toContain('"Замечания"');
  expect(row.level).toBe('ok');
  expect(row.cells.at(-1)).toBe('');
  expect(data.split(';')[5]).toBe('"0,392266"');
  expect(data).not.toContain('кгс/см²');
});

test('единица ведомости сохраняется отдельно для проекта и проверяется при импорте', () => {
  const state = sample();
  const project = activeProject(state);
  expect(scheduleUnit(project)).toBe('kgf');
  state.projects.push(newProject('Другой', project.draft));
  project.schedulePressureUnit = 'bar';
  expect(decodeWorkspace(encode(state)).projects.map(scheduleUnit)).toEqual(['bar', 'kgf']);
  expect(scheduleUnit(decodeFile(encode(exportDocument(state, 'project'))).project)).toBe('bar');
  project.schedulePressureUnit = 'psi';
  expect(() => decodeWorkspace(JSON.stringify(state))).toThrow(/единица давления/);
});

test('ведомость показывает пересчитанную скорость без перезаписи сводки', async () => {
  const line = await savedLine();
  const actual = line.summary.velocityMS;
  line.summary.velocityMS = 123;
  const before = structuredClone(line);
  const { cells } = await scheduleRow(line, localApiAdapter);
  expect(cells[7]).toBe(actual);
  expect(cells[9]).toBe('Вручную');
  expect(cells.at(-1)).toContain('Расхождение с сохранённой сводкой — скорость');
  expect(line).toEqual(before);
});

test.each([['', 'Ошибка пересчёта'], ['-1', 'Ошибка пересчёта'], ['2.2', 'Ограничения СТО']])(
  'ведомость не подставляет старый выбор при давлении %s МПа', async (pressure, message) => {
    const line = await savedLine();
    Object.assign(line.calculation.values, { pressure, unit: 'mpa' });
    line.summary.warnings.push('STO_OVERRIDE');
    const { cells } = await scheduleRow(line, localApiAdapter);
    expect(cells.slice(5, 10)).toEqual(['—', '—', '—', 'СТО 747', '—']);
    expect(cells.at(-1)).toContain(message);
  });
