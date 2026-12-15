import { expect, test } from 'vitest';
import { apiVersion, calculatePipeline, schemaVersion } from '../../src/api/index.js';
import { localApiAdapter } from '../../src/adapters/localApiAdapter.js';
import { calculatePipeline as calculateCore } from '../../src/core/calculatePipeline.js';
import { cases } from '../fixtures/legacy/cases.json';
import { coreInput } from '../helpers/core-input.js';

const versions = { apiVersion: '1.0.0', schemaVersion: 1 };
const sample = { schemaVersion: 1, ...coreInput(cases[0].input) };

async function checkContract(request) {
  const result = calculatePipeline(request);
  expect(JSON.parse(JSON.stringify(result))).toStrictEqual(result);
  expect(calculatePipeline(request)).toStrictEqual(result);
  const pending = localApiAdapter.calculatePipeline(request);
  expect(pending).toBeInstanceOf(Promise);
  await expect(pending).resolves.toStrictEqual(result);
  return result;
}

test.each(cases.filter(row => !row.expected.error))('$id · API и адаптер сохраняют весь результат ядра', async ({ input }) => {
  const values = coreInput(input);
  const initial = structuredClone(values);
  Object.freeze(values.state);
  Object.freeze(values.velocityRange);
  const result = await checkContract(Object.freeze({ schemaVersion, ...values }));
  const core = calculateCore(initial);
  expect({ apiVersion, schemaVersion }).toEqual(versions);
  expect(result).toStrictEqual({
    ...versions, ok: true, ...core, errors: [],
    warnings: core.warnings.map(item => ({ details: {}, ...item })),
  });
  expect(values).toStrictEqual(initial);
});

const failures = [
  ['LEGACY-008', 'NON_POSITIVE_VALUE', 'massFlowKgS', {}],
  ['LEGACY-009', 'INVALID_VELOCITY_RANGE', 'velocityRange', {}],
  ['LEGACY-010', 'UNSUPPORTED_IF97_REGION', 'state', { region: 3 }],
  ['LEGACY-011', 'AMBIGUOUS_SATURATION', 'state', {}],
  ['LEGACY-012', 'SATURATION_PRESSURE_OUT_OF_RANGE', 'state.pressureAbsPa', { maxSaturationPa: expect.any(Number) }],
  ['LEGACY-015', 'TEMPERATURE_OUT_OF_RANGE', 'state.temperatureK', { minTemperatureK: 273.15, maxTemperatureK: 1073.15 }],
];

test.each(failures)('%s · отказ без расчётных полей', async (id, code, field, details) => {
  const request = { schemaVersion, ...coreInput(cases.find(row => row.id === id).input) };
  expect(await checkContract(request)).toStrictEqual({
    ...versions, ok: false, warnings: [], errors: [{ code, field, details }],
  });
});

test.each([
  [undefined, 'INVALID_OBJECT', 'request'],
  [null, 'INVALID_OBJECT', 'request'],
  [[], 'INVALID_OBJECT', 'request'],
  [{ ...sample, schemaVersion: '1' }, 'UNSUPPORTED_SCHEMA_VERSION', 'schemaVersion'],
  [{ ...sample, schemaVersion: 2 }, 'UNSUPPORTED_SCHEMA_VERSION', 'schemaVersion'],
  [{ ...sample, state: { mode: 'wet', pressureAbsPa: 1e6 } }, 'UNKNOWN_STATE_MODE', 'state.mode'],
  [{ ...sample, state: { mode: 'satSteam', pressureAbsPa: 0 } }, 'PRESSURE_OUT_OF_RANGE', 'state.pressureAbsPa'],
  [{ ...sample, massFlowKgS: 1n }, 'INVALID_NUMBER', 'massFlowKgS'],
  [{ ...sample, massFlowKgS: NaN }, 'INVALID_NUMBER', 'massFlowKgS'],
  [{ ...sample, massFlowKgS: Number.MIN_VALUE }, 'NUMERIC_RANGE_ERROR', 'request'],
  [{ ...sample, massFlowKgS: 1e308 }, 'NUMERIC_RANGE_ERROR', 'request'],
])('ошибочный запрос %# · сериализуемый отказ', async (request, code, field) => {
  expect(await checkContract(request)).toStrictEqual({
    ...versions, ok: false, warnings: [], errors: [{ code, field, details: expect.any(Object) }],
  });
});

test('запрос другой версии не проверяется по списку полей текущей схемы', async () => {
  const result = await checkContract({ schemaVersion: 2, inputs: {} });
  expect(result.errors).toEqual([
    { code: 'UNSUPPORTED_SCHEMA_VERSION', field: 'schemaVersion', details: { supported: 1 } },
  ]);
});

test('сохраняются все предупреждения и ключ отсутствующего размера', async () => {
  const request = {
    ...sample, manualPipeId: '377x50', purposeId: 'drain',
    state: { mode: 'satSteam', pressureAbsPa: 1e6 },
  };
  const result = await checkContract(request);
  expect(result.ok).toBe(true);
  expect(result.selectionMode).toBe('automatic');
  expect(result.warnings).toStrictEqual([
    { code: 'MANUAL_PIPE_NOT_FOUND', field: 'manualPipeId', details: { manualPipeId: '377x50' } },
    { code: 'PURPOSE_PHASE_MISMATCH', field: 'purposeId', details: {} },
    { code: 'GRAVITY_FLOW_NOT_CALCULATED', field: 'purposeId', details: {} },
  ]);
  expect(calculatePipeline({ ...request, state: { ...request.state, temperatureK: 300 } })).toEqual(result);
});

test('отсутствие подходящей трубы сохраняет расчёт и список строк', async () => {
  const request = { schemaVersion, ...coreInput(cases[5].input) };
  delete request.manualPipeId;
  const result = await checkContract(request);
  expect(result).toMatchObject({ ok: true, selected: null, proposed: null, manualPipeId: null, errors: [] });
  expect(result.rows.length).toBeGreaterThan(0);
});

test('изменение ответа клиента не влияет на следующий вызов', async () => {
  const first = await localApiAdapter.calculatePipeline(sample);
  first.selected.tableNumbers.length = 0;
  first.warnings.push({});
  const second = await localApiAdapter.calculatePipeline(sample);
  expect(second.selected.tableNumbers).toEqual([1, 2, 3]);
  expect(second.warnings).toEqual([]);
});
