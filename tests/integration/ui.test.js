import { expect, test, vi } from 'vitest';
import { localApiAdapter } from '../../src/adapters/localApiAdapter.js';
import { createCalculation } from '../../src/ui/calculation.js';
import { convertPressureInput, parseNumber, prepareRequest, validDecimalEdit } from '../../src/ui/form.js';
import { describe } from '../../src/ui/diagnostics.js';
import { number, pipeSize } from '../../src/ui/format.js';
import { speedPosition } from '../../src/ui/results.js';
import { autoNearest, visibleRows } from '../../src/ui/table.js';
import { cases } from '../fixtures/legacy/cases.json';
import { coreInput } from '../helpers/core-input.js';

function values(input) {
  return { ...input.inputs, catalog: 'sto-747-' + input.inputs.catalog };
}

const sample = values(cases[0].input);
const failures = {
  'LEGACY-008': 'NON_POSITIVE_VALUE', 'LEGACY-009': 'INVALID_VELOCITY_RANGE',
  'LEGACY-010': 'UNSUPPORTED_IF97_REGION', 'LEGACY-011': 'AMBIGUOUS_SATURATION',
  'LEGACY-012': 'SATURATION_PRESSURE_OUT_OF_RANGE', 'LEGACY-013': 'INVALID_PRESSURE',
  'LEGACY-015': 'TEMPERATURE_OUT_OF_RANGE', 'LEGACY-016': 'INVALID_NUMBER',
};

function setup(adapter = localApiAdapter) {
  const display = { pending: vi.fn(), success: vi.fn(), failure: vi.fn() };
  return { display, calculate: createCalculation(adapter, display) };
}

test.each(cases)('$id · от строк формы до отображения результата либо ошибки', async ({ id, input, expected }) => {
  const { display, calculate } = setup();
  const data = values(input);
  await calculate(data, input.manualChoice);
  expect(display.pending).toHaveBeenCalledOnce();
  if (expected.error) {
    expect(display.success).not.toHaveBeenCalled();
    const [error] = display.failure.mock.calls[0][0];
    expect(error.code).toBe(failures[id]);
    expect(describe(error)).not.toMatch(/undefined|Код диагностики/);
    return;
  }
  const { stoCheck, ...request } = prepareRequest(data, input.manualChoice).request;
  expect(request).toEqual({ schemaVersion: 1, ...coreInput(input) });
  expect(stoCheck.allowOutside).toBe(false);
  expect(stoCheck.pressureGaugePa + parseNumber(data.atm) * 1000).toBe(request.state.pressureAbsPa);
  expect(display.failure).not.toHaveBeenCalled();
  const [result] = display.success.mock.calls[0];
  if (id === 'LEGACY-014') {
    expect(result.sto.blocked).toBe(true);
    expect(result.rows).toEqual([]);
    await calculate(data, input.manualChoice, true);
    expect(display.success.mock.calls[1][0].nearestPipeIds).toEqual(expected.nearest);
    return;
  }
  expect(result.selected?.pipeId ?? null).toBe(expected.selected);
  expect(result.selectionMode).toBe(expected.manual ? 'manual' : 'automatic');
  expect(result.nearestPipeIds).toEqual(expected.nearest);
});

test.each(['', ' ', '0x10', '1,2.3', '1 000', 'NaN', '1e500', '1,2 м'])('недопустимый ввод «%s»', text => {
  expect(Number.isFinite(parseNumber(text))).toBe(false);
});

test.each(['flow', 'pressure', 'temp', 'atm', 'vmin', 'vmax'])('DATA-001 · длинное поле %s сохраняется для правки без вызова API', async field => {
  const adapter = { calculatePipeline: vi.fn() };
  const { calculate, display } = setup(adapter);
  const text = '0'.repeat(151) + '1';
  const input = { ...sample, [field]: text, mode: 'satSteam' };
  await calculate(input);
  expect(adapter.calculatePipeline).not.toHaveBeenCalled();
  expect(display.failure).toHaveBeenCalledWith([{ code: 'FIELD_TOO_LONG', field }]);
  expect(describe(display.failure.mock.calls[0][0][0])).toContain('150');
  expect(input[field]).toBe(text);
});

test('десятичная запятая и точка, знак, экспонента', () => {
  expect(parseNumber(' -1,2e+3 ')).toBe(-1200);
  expect(parseNumber('+.25')).toBe(0.25);
  expect(prepareRequest({ ...sample, atm: '0' }).errors[0].code).toBe('INVALID_ATMOSPHERE');
  expect(prepareRequest({ ...sample, mode: 'satLiquid', temp: 'не используется' }).request.state)
    .toEqual({ mode: 'satLiquid', pressureAbsPa: 493591 });
});

test('компактная таблица сохраняет варианты стали и ручной выбор', () => {
  const rows = [4, 2, 1, 2, 3].map((innerDiameterM, variantId) => ({ innerDiameterM, variantId, pipeId: String(innerDiameterM) }));
  const compact = selected => visibleRows({ rows, selected }, 'compact', '99', 'сталь');
  expect(compact(rows[3])).toEqual([rows[1], rows[3], rows[4]]);
  expect(compact(rows[2])).toEqual([rows[2], rows[1]]);
  expect(compact(rows[0])).toEqual([rows[4], rows[0]]);
  expect(visibleRows({ rows, nearestPipeIds: ['3'] }, 'compact', '')).toEqual([rows[4]]);
});

test('три фильтра, точный диаметр и скрытый ручной выбор', async () => {
  const result = await localApiAdapter.calculatePipeline(prepareRequest(sample, '377x9').request);
  const keys = (filter, d = '') => visibleRows(result, filter, d).map(row => row.pipeId);
  expect(keys('onlyPass')).toEqual(['426x9']);
  expect(keys('withNearest')).toEqual(['377x9', '426x9', '530x8']);
  expect(keys('showAll')).toHaveLength(44);
  expect(keys('showAll', '42')).toEqual([]);
  expect(keys('showAll', ' 426 ')).toEqual(['426x9']);
  expect(result.selected.pipeId).toBe('377x9');
  expect(pipeSize(result.selected)).toBe('377 × 9');
  expect(number(result.proposed.velocityMS, 3)).toBe('2,824');
  expect(number(1e-8, 3)).not.toBe('0,000');
});

test('ручной выбор сохраняется при ошибке ввода и снимается после исключения размера из каталога', async () => {
  const { calculate, display } = setup();
  await calculate(sample, '377x9');
  await calculate({ ...sample, flow: '' });
  await calculate(sample);
  await calculate({ ...sample, catalog: 'sto-747-t6' });
  await calculate(sample);
  const responses = display.success.mock.calls.map(([result]) => result);
  expect(responses.map(r => r.selectionMode)).toEqual(['manual', 'manual', 'automatic', 'automatic']);
  expect(responses[2].warnings[0].code).toBe('MANUAL_PIPE_NOT_FOUND');
  expect(responses[3].selected.pipeId).toBe('426x9');
});

test('запоздалый результат и запоздалый отказ не меняют последний ответ', async () => {
  const first = Promise.withResolvers();
  const second = Promise.withResolvers();
  const adapter = { calculatePipeline: vi.fn().mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise).mockResolvedValueOnce({ ok: true, id: 3 }) };
  const { calculate, display } = setup(adapter);
  const a = calculate(sample);
  const b = calculate(sample);
  await calculate(sample);
  first.resolve({ ok: true, id: 1 });
  second.reject(new Error('Отказ адаптера'));
  await Promise.all([a, b]);
  expect(display.failure).not.toHaveBeenCalled();
  expect(display.success).toHaveBeenCalledExactlyOnceWith({ ok: true, id: 3 }, sample);
});

test('ошибка разбора отменяет прежний запрос, сбой адаптера виден', async () => {
  const { calculate, display } = setup();
  const pending = calculate(sample);
  await calculate({ ...sample, pressure: '' });
  await pending;
  expect(display.success).not.toHaveBeenCalled();
  expect(display.failure).toHaveBeenCalledOnce();
  const failed = setup({ calculatePipeline: vi.fn().mockRejectedValue(new Error('Отказ')) });
  await failed.calculate(sample);
  expect(failed.display.failure).toHaveBeenCalledWith([{ code: 'CALCULATION_FAILED' }]);
});

test('Границы шкалы скорости и выход за пределы', () => {
  const range = { minMS: 2, maxMS: 3 };
  expect([1, 2, 2.5, 3, 5].map(v => speedPosition(v, range))).toEqual([0, 20, 50, 80, 100]);
  expect(speedPosition(2, { minMS: 2, maxMS: 2 })).toBe(50);
});

test('Ближайшие размеры предлагаются только при отсутствии решения без блокировки', () => {
  const result = { proposed: null, nearestPipeIds: ['426x9', '530x8'] };
  expect(autoNearest(result)).toBe(true);
  expect(autoNearest({ ...result, proposed: {} })).toBe(false);
  expect(autoNearest({ ...result, sto: { blocked: true } })).toBe(false);
});

test.each([
  ['4', 'kgf', 'mpa', '0,392266'],
  ['4', 'kgf', 'bar', '3,92266'],
  ['4', 'kgf', 'kpa', '392,266'],
  ['0,392266', 'mpa', 'kgf', '4'],
  ['-0.05', 'mpa', 'bar', '-0,5'],
  ['0', 'bar', 'kpa', '0'],
  ['', 'mpa', 'kgf', ''],
  ['-', 'bar', 'mpa', '-'],
  ['1e', 'kpa', 'bar', '1e'],
])('Перевод давления %s из %s в %s', (text, from, to, expected) => {
  expect(convertPressureInput(text, from, to)).toBe(expected);
});

test('Сводка линии · компактная запись без потери значащих цифр', () => {
  expect(number(70, 1, 0)).toBe('70');
  expect(number(70.5, 1, 0)).toBe('70,5');
  expect(number(1300, 2, 0).replace(/\s/g, ' ')).toBe('1 300');
  expect(number(12.50, 2, 0)).toBe('12,5');
  expect(number(12.05, 2, 0)).toBe('12,05');
  expect(number(0.001, 2, 0)).not.toBe('0');
  expect(number(2.8, 3)).toBe('2,800');
});

test.each(['temp', 'flow', 'pressure', 'atm', 'vmin', 'vmax'])('ввод десятичного числа · %s', id => {
  for (const value of ['', '0', '12', '0,', '.5', '12.3', '1,25']) {
    expect(validDecimalEdit(id, value)).toBe(true);
  }
  for (const value of ['а', '12м', '1e3', '1,2.3', '1..3', '1,,3', '1 2', '1-2', '+2', '--1']) {
    expect(validDecimalEdit(id, value)).toBe(false);
  }
  expect(validDecimalEdit(id, '-0,05')).toBe(id === 'pressure');
});

test('числовой фильтр наружного диаметра', async () => {
  const result = await localApiAdapter.calculatePipeline(prepareRequest(sample).request);
  for (const text of ['426', '426,0', '426.00']) {
    expect(visibleRows(result, 'showAll', text).map(row => row.pipeId)).toEqual(['426x9']);
  }
  expect(visibleRows(result, 'showAll', '42')).toEqual([]);
});
