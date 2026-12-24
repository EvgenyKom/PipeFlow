import { savedReports } from '../../src/ui/projectPrint.js';
import { expect, test, vi, onTestFinished } from 'vitest';
import { localApiAdapter } from '../../src/adapters/localApiAdapter.js';
import { reportCsv } from '../../src/io/csv.js';
import { columns, createReport, printSelection } from '../../src/reports/report.js';
import { prepareRequest } from '../../src/ui/form.js';
import { visibleRows } from '../../src/ui/table.js';
import { describe } from '../../src/ui/diagnostics.js';
import { cases } from '../fixtures/legacy/cases.json';
import { snapshot } from '../../src/projects/workspace.js';

async function calculate(input, changes = {}, allowOutside = false) {
  const values = { ...input.inputs, catalog: 'sto-747-' + input.inputs.catalog, pipeSystem: '', ...changes };
  const result = await localApiAdapter.calculatePipeline(prepareRequest(values, input.manualChoice, allowOutside).request);
  return { values, result };
}

test.each(cases.filter(row => !row.expected.error))('$id · весь сортамент и исходные данные в выдаче', async ({ input, id }) => {
  const { values, result } = await calculate(input, {}, id === 'LEGACY-014');
  // Оба экспорта должны получить одинаковую дату даже при смене секунды.
  vi.useFakeTimers({ toFake: ['Date'] });
  onTestFinished(() => vi.useRealTimers());
  const original = structuredClone(result);
  const report = createReport(result, values);
  const csv = reportCsv(report);
  const fields = Object.fromEntries([...report.inputs, ...report.properties]);
  const [unit, scale] = { kgf: ['кгс/см²', 98066.5], mpa: ['МПа', 1e6], bar: ['бар', 1e5], kpa: ['МПа', 1e6] }[values.unit];
  expect(fields['Абсолютное давление, ' + unit]).toBe(result.state.pressureAbsPa / scale);
  expect(fields['Атмосферное давление, ' + unit]).toBe(Number(values.atm) * 1000 / scale);
  expect(fields['Давление (изб.), ' + unit]).toBeCloseTo(Number(values.pressure.replace(',', '.')) / (values.unit === 'kpa' ? 1000 : 1), 10);
  expect(fields['Объёмный расход, м³/ч']).toBe(result.volumeFlowM3S * 3600);
  expect(fields['Температура, °C']).toBeCloseTo(result.state.temperatureK - 273.15, 9);
  expect(fields['Массовый расход, т/ч']).toBe(Number(values.flow));
  expect(csv.startsWith('\uFEFF')).toBe(true);
  expect(csv).toContain('"Скорость, м/с";"По скорости"');
  expect(csv).not.toContain('Запас');
  expect(csv).toContain(result.state.thermoVersion);
  expect(csv).toContain(result.methodVersion);
  expect(csv).not.toMatch(/прочност|потери давления/i);
  expect(csv).not.toMatch(/NaN|Infinity|undefined/);
  const lines = csv.trimEnd().split('\r\n');
  const start = lines.findIndex(line => line.includes('"Наружный, мм"'));
  expect(start).toBeGreaterThan(0);
  expect(lines.slice(start + 1)).toHaveLength(result.rows.length);
  expect(report.rows.map(row => row.pipeId)).toEqual(result.rows.map(row => row.pipeId));
  for (const [i, row] of report.rows.entries()) {
    const source = result.rows[i];
    expect(row.cells).toHaveLength(columns.length);
    expect(row.cells[3]).toBe(source.velocityMS);
    expect(row.cells[4] === 'В диапазоне').toBe(source.velocityAccepted);
    expect(lines[start + 1 + i]).toContain('"' + String(source.velocityMS).replace('.', ',') + '"');
  }
  expect(report.rows.filter(row => row.chosen).map(row => row.pipeId)).toEqual(result.selected ? [result.selected.pipeId] : []);
  for (const warning of result.warnings) expect(csv).toContain(describe(warning));
  expect(result).toStrictEqual(original);
  expect(reportCsv(createReport(result, values))).toBe(csv);
});

test('ENG-002 · исходный пример аудита при 0,493591 МПа абс. сохраняет автоподбор', async () => {
  const data = { temp: '300', vmin: '20', vmax: '40' };
  const { result } = await calculate(cases[0].input, { ...data, purpose: 'saturated' });
  const control = await calculate(cases[0].input, { ...data, purpose: 'custom' });
  expect(result.state.pressureAbsPa).toBe(493591);
  expect(result.selectionMode).toBe('automatic');
  expect(result.selected).toEqual(control.result.selected);
  expect(result.warnings).toEqual([{ code: 'SATURATED_STEAM_REQUIRED', field: 'purposeId', details: {} }]);
});

test.each([
  ['pt', '300', '4', 'kgf', 'vapor'],
  ['pt', '70', '4', 'kgf', 'liquid'],
  ['pt', '500', '25', 'mpa', 'supercritical'],
  ['satLiquid', '', '4', 'kgf', 'satLiquid'],
  ['satSteam', '', '4', 'kgf', 'satSteam'],
])('ENG-002 · назначение «Насыщенный пар», состояние %s %s °C', async (mode, temp, pressure, unit, phase) => {
  const input = { ...cases[0].input, manualChoice: '426x9' };
  const data = { mode, temp, pressure, unit, purpose: 'saturated', vmin: '20', vmax: '40' };
  const { values, result } = await calculate(input, data, phase === 'supercritical');
  const control = await calculate(input, { ...data, purpose: 'custom' }, phase === 'supercritical');
  expect(result.state.phase).toBe(phase);
  expect(result.rows).toEqual(control.result.rows);
  expect(result.selected.pipeId).toBe('426x9');
  expect(result.selectionMode).toBe('manual');
  const codes = phase === 'satSteam' ? [] : ['SATURATED_STEAM_REQUIRED'];
  expect(snapshot(result).warnings).toEqual([...codes, ...snapshot(control.result).warnings]);
  const report = createReport(result, values);
  expect(reportCsv(report).includes('Для назначения «Насыщенный пар»')).toBe(phase !== 'satSteam');
});

test('ENG-003 · 1e308 т/ч блокирует выдачу результата и отчёта', async () => {
  const { values, result } = await calculate(cases[0].input, { flow: '1e308' });
  expect(result.ok).toBe(false);
  expect(result.errors[0].code).toBe('NUMERIC_RANGE_ERROR');
  expect(result).not.toHaveProperty('rows');
  expect(() => createReport(result, values)).toThrow();
});

test('REPORT-001 · выбор 377 × 9 за пределами скорости отделён от предложения 426 × 9 и фильтра', async () => {
  const { values, result } = await calculate(cases[6].input);
  expect(snapshot(result).warnings).toContain('MANUAL_VELOCITY_OUT_OF_RANGE');
  const report = createReport(result, values);
  expect(visibleRows(result, 'onlyPass', '').map(row => row.pipeId)).toEqual(['426x9']);
  expect(visibleRows(result, 'showAll', '9999')).toHaveLength(0);
  expect(report.rows).toHaveLength(44);
  expect(report.rows.find(row => row.chosen).cells.slice(4, 6)).toEqual(['Выше максимума', 'Вручную']);
  expect(report.rows.find(row => row.pipeId === '426x9').cells[5]).toBe('Предложен');
  expect(reportCsv(report)).toContain('скорость вне заданного диапазона');
});

test('Печать проекта и одной линии сохраняет ручной выбор независимо от фильтров', async () => {
  const pipelines = [];
  for (const id of [0, 6]) {
    const input = cases[id].input;
    const { values, result } = await calculate(input, { name: 'Линия ' + id });
    pipelines.push({ id: String(id), calculation: { values, manualPipeId: input.manualChoice }, summary: snapshot(result) });
  }
  const project = { name: 'Проект', pipelines };
  const original = structuredClone(project);
  const all = await savedReports(project, 'project', localApiAdapter);
  expect(all.map(report => report.rows.map(row => row.pipeId))).toEqual([['426x9'], ['377x9']]);
  expect(all[1].selection.flat()).not.toContain('Предложение');
  expect(all[1].warnings.length).toBeGreaterThan(0);
  expect(await savedReports(project, 'line:6', localApiAdapter)).toEqual([all[1]]);
  expect(project).toEqual(original);
  pipelines[1].summary.pipeId = '426x9';
  await expect(savedReports(project, 'project', localApiAdapter)).rejects.toThrow('Линия 6');
  pipelines[1].calculation.values.flow = '';
  await expect(savedReports(project, 'project', localApiAdapter)).rejects.toThrow('исходные данные');
  await expect(savedReports(project, 'line:7', localApiAdapter)).rejects.toThrow('нет выбранных');
});

test('Отсутствие выбора не подменяется строкой сортамента', async () => {
  const { values, result } = await calculate(cases[0].input, { flow: '0.00001' });
  const report = createReport(result, values);
  expect(printSelection(report).rows).toEqual([]);
  expect(report.rows).toHaveLength(44);
});

test('изменённые пределы скорости не приписываются справочнику', async () => {
  const { values, result } = await calculate(cases[0].input, { vmax: '3,5' });
  const fields = Object.fromEntries(createReport(result, values).inputs);
  expect(fields['Источник диапазона']).toBe('Заданы пользователем');
  expect(fields['Максимальная скорость, м/с']).toBe(3.5);
});

test('сохраняются совместные предупреждения, исходное давление и сравнение с архивом', async () => {
  const input = { ...cases[2].input, manualChoice: '377x50' };
  const { values, result } = await calculate(input, { purpose: 'drain' });
  const comparison = ['Прежний размер 377 × 50 мм отсутствует.'];
  const report = createReport(result, values, { comparison });
  expect(result.warnings).toHaveLength(3);
  const csv = reportCsv(report);
  expect(csv).toContain(comparison[0]);
  expect(csv).toContain('"Давление (изб.), МПа";"0,898675"');
  for (const warning of result.warnings) expect(csv).toContain(describe(warning));
});

test('нет выбранного размера, но сохранены диапазон, предупреждение и все скорости', async () => {
  const { values, result } = await calculate(cases[5].input);
  const report = createReport(result, values);
  expect(report.rows.some(row => row.chosen)).toBe(false);
  expect(reportCsv(report)).toContain('нет трубы в заданном диапазоне');
  expect(reportCsv(report)).toContain('Мин. внутренний диаметр, мм');
});

test.each(['=1+1', ' \t=1+1', '+42', '-20', '@значение'])('защита текстового поля %j без изменения отрицательного давления', async name => {
  const { values, result } = await calculate(cases[16].input, { name, pipeSystem: 'А; «Б» "В"' });
  const csv = reportCsv(createReport(result, values, { projectName: name }));
  expect(csv).toContain(`"Название трубопровода";"'${name}"`);
  expect(csv).toContain('"Технологический узел";"А; «Б» ""В"""');
  expect(csv).toContain('"Давление (изб.), МПа";"-0,05"');
});

test('отказ расчёта не даёт сформировать отчёт', async () => {
  const { values, result } = await calculate(cases[7].input);
  expect(() => createReport(result, values)).toThrow(/успешный/);
});

test('неконечные значения не попадают в CSV', async () => {
  const { values, result } = await calculate(cases[0].input);
  const report = createReport(result, values);
  report.rows[0].cells[3] = Infinity;
  expect(() => reportCsv(report)).toThrow(RangeError);
});

test('печать проекта сохраняет единицы каждой линии и переводит старые кПа в МПа', async () => {
  const pipelines = [];
  for (const [unit, pressure] of [['kgf', '4'], ['mpa', '0,392266'], ['bar', '3,92266'], ['kpa', '392,266']]) {
    const { values, result } = await calculate(cases[0].input, { unit, pressure, atm: '101,325' });
    pipelines.push({ id: unit, calculation: { values, manualPipeId: null }, summary: snapshot(result) });
  }
  const reports = await savedReports({ name: 'Проект', pipelines }, 'project', localApiAdapter);
  const labels = ['кгс/см²', 'МПа', 'бар', 'МПа'];
  const scales = [98066.5, 1e6, 1e5, 1e6];
  reports.forEach((report, i) => {
    const fields = Object.fromEntries([...report.inputs, ...report.properties]);
    expect(fields['Давление (изб.), ' + labels[i]]).toBeCloseTo(392266 / scales[i], 12);
    expect(fields['Атмосферное давление, ' + labels[i]]).toBeCloseTo(101325 / scales[i], 12);
    expect(fields['Абсолютное давление, ' + labels[i]]).toBeCloseTo(493591 / scales[i], 12);
  });
  expect(pipelines[3].calculation.values).toMatchObject({ unit: 'kpa', pressure: '392,266' });
});
