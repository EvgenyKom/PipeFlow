import { expect, test } from 'vitest';
import { localApiAdapter as adapter } from '../../src/adapters/localApiAdapter.js';
import { prepareRequest } from '../../src/ui/form.js';
import { prepareAtmosphere } from '../../src/ui/projectAtmosphere.js';
import { savedReports } from '../../src/ui/projectPrint.js';
import { displayScheduleRow, scheduleCsv, scheduleRow } from '../../src/ui/schedule.js';
import { visibleRows } from '../../src/ui/table.js';
import { differences } from '../../src/projects/comparison.js';
import { nodeDocument, prepareNodeImport } from '../../src/io/nodeFile.js';
import { arrangeTree } from '../../src/projects/tree.js';
import { newProject, saveLine, workspace } from '../../src/projects/workspace.js';
import { createReport } from '../../src/reports/report.js';
import { reportCsv } from '../../src/io/csv.js';
import { decodeFile, decodeWorkspace, encode, exportDocument } from '../../src/io/files.js';

const values = {
  name: 'Пар', pipeSystem: 'Котёл', catalog: 'ckti-auto', purpose: 'freshHigh', mode: 'pt',
  pressure: '12,8', unit: 'mpa', atm: '101,325', temp: '555', flow: '10', vmin: '1', vmax: '60',
};
const variant = 'ckti-b2-560:76x13:15h';
const draft = { values, manualPipeId: null, atmLocked: true, manualVariantId: variant };

async function compute(input) {
  return adapter.calculatePipeline(prepareRequest(input.values, input.manualVariantId).request);
}

async function setup(input = draft) {
  const project = newProject('Контроль', input);
  const result = await compute(input);
  saveLine(project, result);
  return { project, result, state: workspace(project), line: project.pipelines[0] };
}

test('файл узла сохраняет ручное исполнение ЦКТИ и сталь при пересчёте в другом проекте', async () => {
  const { project, line } = await setup(draft);
  const data = decodeFile(encode(nodeDocument(project, 'Котёл')));
  const target = newProject('Получатель', draft);
  const imported = prepareNodeImport(workspace(target), data).projects[0].pipelines[0];
  expect(imported.calculation.manualVariantId).toBe(variant);
  expect(imported.summary.ckti).toEqual(line.summary.ckti);
  const row = await scheduleRow(imported, adapter);
  expect(row.cells[6]).toBe(line.summary.ckti.steel);
  expect(row.cells[9]).toBe('Вручную');
  expect(row.cells.at(-1)).not.toContain('Расхождение');
});

test('вода при 6 МПа изб. и 105 °C — А.2 с отметкой в отчёте и проекте', async () => {
  const input = {
    manualPipeId: null, atmLocked: true,
    values: { ...values, purpose: 'custom', temp: '105', pressure: '6', flow: '100', vmin: '1', vmax: '3' },
  };
  const { result, state, project } = await setup(input);
  expect(result.selected).toBeTruthy();
  expect(result.ckti.regimeId).toBe('ckti-a2-1-145');
  expect(decodeWorkspace(encode(state)).projects[0].pipelines[0].summary.warnings).toEqual(['CKTI_WATER_LIMIT']);
  const [report] = await savedReports(project, 'project', adapter);
  expect(report.warnings.join()).toContain('115 °C');
  expect(JSON.stringify(report)).not.toMatch(/замен[аеы] стали|освоению производства|прочност/i);
  expect(reportCsv(createReport(result, input.values))).toContain('115 °C');
});

test('идентичные 76 × 13 из разных сталей различимы в фильтре и CSV', async () => {
  const { result } = await setup();
  const both = visibleRows(result, 'showAll', '76');
  expect(both).toHaveLength(2);
  expect(visibleRows(result, 'showAll', '76', '12Х1МФ')).toHaveLength(1);
  expect(result.selected.variantId).toBe(variant);
  const report = createReport(result, values);
  expect(report.rows.filter(r => r.chosen)).toHaveLength(1);
  expect(report.warnings.join()).toContain('освоению производства');
  const csv = reportCsv(report);
  for (const text of ['СТО ЦКТИ 10.003-2007', 'Б.2', '15Х1М1Ф', '12Х1МФ', 'Таблицы по изм. № 4.']) {
    expect(csv).toContain(text);
  }
  expect(csv).not.toMatch(/кг\/м(?!³)|\bDN\b|747-2014/);
});

test('дополнительная сталь выводится как сведение только для выбранного исполнения', async () => {
  const valuesB5 = { ...values, temp: '510', flow: '250' };
  const input = { ...draft, values: valuesB5, manualVariantId: 'ckti-b5-515:426x38:15h' };
  const { result, line } = await setup(input);
  const report = createReport(result, valuesB5);
  expect(report.information.join()).toContain('Дополнительная марка стали');
  expect(report.warnings.join()).not.toContain('марка стали');
  expect(reportCsv(report)).toContain('"Сведения";"Дополнительная марка стали');
  const row = await scheduleRow(line, adapter);
  expect(row.level).toBe('info');
  expect(row.cells.at(-1)).toContain('Сведения · Дополнительная марка стали');
  const main = await compute({ ...input, manualVariantId: 'ckti-b5-515:426x38:12h' });
  expect(createReport(main, valuesB5).information).toEqual([]);
});

test('расчёт, проект и резервная копия сохраняют режим и исполнение независимо от геометрии', async () => {
  const { result, state, line } = await setup();
  expect(line.summary).toMatchObject({
    pipeId: '76x13', stoVersion: 'ckti-1.1.0', catalogVersion: 'ckti-10.003-2007-am4-v1',
    ckti: { regimeId: 'ckti-b2-560', variantId: variant, steel: '15Х1М1Ф' },
  });
  const doc = decodeFile(encode(exportDocument(state, 'calculation', result)));
  expect(doc.calculation.referenceSummary).toEqual(line.summary);
  expect(doc.calculation.manualVariantId).toBe(variant);
  expect(decodeFile(encode(exportDocument(state, 'project'))).project.pipelines[0]).toEqual(line);
  expect(decodeWorkspace(encode(state))).toEqual(state);
  line.summary.ckti.steel = '12Х1МФ';
  expect(() => decodeWorkspace(JSON.stringify(state))).toThrow();
  line.summary.ckti.variantId = 'ckti-b2-560:76x13:12h';
  expect(() => encode(state)).toThrow();
  expect(differences(line, result)).toContain('исполнение');
  await expect(savedReports(state.projects[0], 'project', adapter, true)).rejects.toThrow(/исполнение ЦКТИ/);
});

test('перенос и копирование узла в проект с другой атмосферой не подменяют давление и сталь', async () => {
  const { state, project, line } = await setup();
  const target = newProject('Другой проект', draft);
  target.atmosphere = { locked: false, value: '95' };
  state.projects.push(target);
  for (const copy of [true, false]) {
    const { next } = arrangeTree(state, { kind: 'node', project: project.id, node: 'Котёл' }, { kind: 'project', project: target.id }, copy);
    const moved = decodeWorkspace(encode(next)).projects[1].pipelines[0];
    expect(moved.summary).toEqual(line.summary);
    expect(moved.calculation.values.atm).toBe('101,325');
    expect(moved.calculation.manualVariantId).toBe(variant);
  }
});

test('смешанные ведомость и печать используют стандарт каждой линии', async () => {
  const { project, state } = await setup();
  project.activePipeId = null;
  project.draft = {
    manualPipeId: null, atmLocked: true,
    values: { ...values, catalog: 'sto-747-all', pressure: '0,5', temp: '200', name: 'Вторая' },
  };
  saveLine(project, await compute(project.draft));
  const loaded = decodeWorkspace(encode(state)).projects[0];
  const [a, b] = await Promise.all(loaded.pipelines.map(line => scheduleRow(line, adapter)));
  expect(a.cells[6]).toBe('15Х1М1Ф');
  expect(a.cells.slice(8, 10)).toEqual(['ЦКТИ Б.2', 'Вручную']);
  expect(a.catalogTitle).toMatch(/Б.2.*МПа абс.*560 °C.*автоматический/);
  expect(b.cells[6]).toBe('—');
  expect(b.cells[8]).toBe('СТО 747');
  const csv = scheduleCsv(loaded, [a, b].map(row => displayScheduleRow(row, 'kgf')));
  expect(csv).toContain('"Сталь";"V, м/с";"Сортамент";"Выбор"');
  expect(csv).toContain('"ЦКТИ Б.2";"Вручную"');
  expect(csv).toContain('"СТО 747";"Авто"');
  const reports = await savedReports(loaded, 'project', adapter);
  expect(reports[0].rows).toHaveLength(1);
  expect(reports[0].rows[0].cells[6]).toContain('15Х1М1Ф');
  expect(reports[1].limitations.join()).toContain('747-2014');
});

test('смена атмосферы учитывает границу режима, не теряет ручное исполнение молча', async () => {
  const input = {
    manualPipeId: null, atmLocked: false,
    values: { ...values, temp: '540', pressure: '13,63', atm: '95', flow: '154', vmin: '40' },
  };
  const { project, line } = await setup(input);
  const target = { value: '101,325', locked: true };
  const { updated, changes } = await prepareAtmosphere(project, target, adapter);
  expect(changes.join()).toContain('изменится режим ЦКТИ');
  expect(updated.pipelines[0].summary.ckti.regimeId).toBe('ckti-b1-545');
  expect(line.summary.ckti.regimeId).toBe('ckti-b3-545');
  const manual = await setup({ ...input, manualVariantId: line.summary.ckti.variantId });
  await expect(prepareAtmosphere(manual.project, target, adapter)).rejects.toThrow(/отменён/);
});

test('отсутствие размера сохраняется отдельно от блокировки режима', async () => {
  const input = { values: { ...values, vmin: '1', vmax: '1' }, manualPipeId: null, atmLocked: true };
  const { state, project } = await setup(input);
  expect(decodeWorkspace(encode(state)).projects[0].pipelines[0].summary.ckti)
    .toEqual({ regimeId: 'ckti-b2-560', steel: null, variantId: null });
  const blocked = await compute({ ...input, values: { ...values, pressure: '3,7', temp: '500' } });
  expect(() => saveLine(project, blocked)).toThrow(/приостановлен/);
  expect(() => createReport(blocked, values)).toThrow(/приостановлен/);
});
