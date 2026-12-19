import { expect, test } from 'vitest';
import { calculatePipeline } from '../../src/api/index.js';
import { localApiAdapter } from '../../src/adapters/localApiAdapter.js';
import { prepareRequest } from '../../src/ui/form.js';
import { newProject, saveLine } from '../../src/projects/workspace.js';
import { savedReports, PrintConfirmation } from '../../src/ui/projectPrint.js';
import { createReport } from '../../src/reports/report.js';
import { reportCsv } from '../../src/io/csv.js';
import { cases } from '../fixtures/legacy/cases.json';

const base = { ...cases[0].input.inputs, name: 'Проверка', pipeSystem: '', catalog: 'sto-747-all',
  pressure: '0,4', unit: 'mpa', temp: '70' };

function run(values, manual = null, override = false) {
  const { request } = prepareRequest({ ...base, ...values }, manual, override);
  return calculatePipeline(request);
}

test.each([
  ['mpa', '2,2'], ['kpa', '2200'], ['bar', '22'], ['kgf', '22,44'],
])('СТО · предельное или большее давление в %s', (unit, pressure) => {
  const result = run({ pressure, unit });
  expect(result.sto.general).toEqual({ pressure: true, temperature: false });
  expect(result.rows).toHaveLength(0);
  expect(result.selected).toBeNull();
  expect(result.proposed).toBeNull();
  expect(result.diameterRange.minM).toBeGreaterThan(0);
  expect(result.state.densityKgM3).toBeGreaterThan(0);
  expect(result.sto.blocked).toBe(true);
});

test('СТО · сравнение до округления, без атмосферного давления и приближённого равенства 22 кгс/см²', () => {
  const r = run({ pressure: '2.1999999', temp: '400' });
  expect(r.state.pressureAbsPa).toBeGreaterThan(2200000);
  expect(r.sto.blocked).toBe(false);
  expect(r.rows).toHaveLength(20);
  expect(run({ pressure: '22', unit: 'kgf' }).sto.blocked).toBe(false);
  expect(run({ pressure: '2.2', atm: '80' }).sto.blocked).toBe(true);
});

test.each([
  [1, '2.199', '400', 20], [2, '2.199', '350', 17], [3, '1.6', '300', 17],
  [6, '2.199', '350', 15], [7, '1', '115', 8],
])('СТО · таблица %i, границы включения и блокировка', (table, pressure, temp, count) => {
  const values = { catalog: 'sto-747-t' + table, pressure, temp };
  expect(run(values).rows).toHaveLength(count);
  expect(run({ ...values, temp: String(+temp + 0.0001) }).sto.blocked).toBe(true);
  expect(run({ ...values, pressure: String(+pressure + 0.002) }).sto.blocked).toBe(true);
});

test.each(['satLiquid', 'satSteam'])('СТО · температура из IF97 для %s вместо скрытого поля', mode => {
  const values = { catalog: 'sto-747-t7', mode };
  expect(run({ ...values, temp: '0' }).sto.blocked).toBe(true);
  expect(run({ ...values, pressure: '0', temp: '450' }).sto.blocked).toBe(false);
});

test('СТО · общие размеры сохраняются по подходящим таблицам, исключённый ручной выбор не заменяется', () => {
  const values = { pressure: '1.1' };
  const normal = run(values);
  expect(normal.rows.find(row => row.pipeId === '530x8').tableNumbers).toEqual([6]);
  expect(normal.rows.some(row => row.pipeId === '720x8')).toBe(false);
  expect(normal.rows).toHaveLength(41);
  expect(run({ temp: '351' }).rows.find(row => row.pipeId === '426x9').tableNumbers).toEqual([1]);
  const blocked = run(values, '720x8');
  expect(blocked.sto.manualExcluded).toBe(true);
  expect(blocked.selectionMode).toBe('blocked');
  expect(blocked.selected).toBeNull();
  expect(blocked.warnings.map(w => w.code)).toEqual(['STO_BLOCKED']);
  const allowed = run(values, '720x8', true);
  expect(allowed.selected.pipeId).toBe('720x8');
  expect(allowed.rows).toHaveLength(44);
  expect(allowed.applicability).toBe('notVerified');
  expect(allowed.warnings.map(w => w.code)).toContain('STO_OVERRIDE');
  expect(reportCsv(createReport(allowed, { ...base, ...values }))).toContain('вне условий СТО');
});

test('СТО · автоподбор меняется только при подтверждении, печать старой линии сохраняет её размер', async () => {
  const values = { ...base, pressure: '1.7', flow: '300' };
  const filtered = run(values);
  expect(filtered.selected.pipeId).toBe('219x7');
  expect(filtered.rows.some(row => row.pipeId === '219x6')).toBe(false);
  const previous = run(values, null, true);
  expect(previous.selected.pipeId).toBe('219x6');
  const project = newProject('Перенос', { values, manualPipeId: null, atmLocked: true });
  saveLine(project, previous);
  // В сводке версии 0.1 не было отметки принудительного подбора.
  project.pipelines[0].summary.warnings = [];
  await expect(savedReports(project, 'project', localApiAdapter)).rejects.toBeInstanceOf(PrintConfirmation);
  const [page] = await savedReports(project, 'project', localApiAdapter, true);
  expect(page.rows[0].pipeId).toBe('219x6');
  expect(page.warnings.join(' ')).toContain('табл. 3');
});

test('СТО · обе причины, блокировка сохранения и CSV, отдельное подтверждение для печати', async () => {
  const values = { ...base, pressure: '3.9', temp: '450' };
  const project = newProject('Проект', { values, manualPipeId: '426x9', atmLocked: true });
  const blocked = run(values, '426x9');
  expect(blocked.sto.general).toEqual({ pressure: true, temperature: true });
  expect(() => saveLine(project, blocked)).toThrow('СТО');
  expect(() => createReport(blocked, values)).toThrow('СТО');
  const allowed = run(values, '426x9', true);
  expect(allowed.diameterRange).toEqual(blocked.diameterRange);
  const csv = reportCsv(createReport(allowed, values));
  expect(csv).toMatch(/2,2 МПа.*400 °C/);
  saveLine(project, allowed);
  const original = structuredClone(project);
  for (const scope of ['project', 'line:' + project.activePipeId]) {
    await expect(savedReports(project, scope, localApiAdapter)).rejects.toBeInstanceOf(PrintConfirmation);
    const [page] = await savedReports(project, scope, localApiAdapter, true);
    expect(page.rows.map(row => row.pipeId)).toEqual(['426x9']);
    expect(page.warnings.join(' ')).toMatch(/Применимость трубы не подтверждена.*2,2 МПа.*400 °C/);
  }
  expect(project).toEqual(original);
});

test('СТО · проверка параметров запроса и невозможность отменить ограничения IF97', () => {
  const { request } = prepareRequest(base);
  for (const stoCheck of [null, {}, { pressureGaugePa: NaN, allowOutside: false },
    { pressureGaugePa: 0, allowOutside: 'true' }, { pressureGaugePa: 1000000, allowOutside: true }]) {
    expect(calculatePipeline({ ...request, stoCheck }).ok).toBe(false);
  }
  const invalid = run({ temp: '900' }, null, true);
  expect(invalid.ok).toBe(false);
  expect(invalid.errors.map(item => item.code)).toEqual(['TEMPERATURE_OUT_OF_RANGE', 'STO_LIMIT']);
  expect(run({}, null, true).sto.override).toBe(false);
});

test('для общего размера выход за условия указывается у конкретной таблицы', () => {
  const values = { ...base, pressure: '1,7' };
  const report = createReport(run(values, '426x9', true), values);
  expect(report.rows.find(r => r.chosen).cells.at(-1)).toContain('1, 2, 3 (вне условий: давление)');
});
