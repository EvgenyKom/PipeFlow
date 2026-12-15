import { expect, test } from 'vitest';
import { validateInput } from '../../src/validation/validateInput.js';

const sample = {
  schemaVersion: 1,
  state: { mode: 'pt', temperatureK: 343.15, pressureAbsPa: 493591 },
  massFlowKgS: 1,
  velocityRange: { minMS: 2, maxMS: 3 },
  purposeId: 'netPressure',
  catalogId: 'sto-747-all',
};

test.each(['schemaVersion', 'state', 'state.mode', 'state.temperatureK', 'state.pressureAbsPa',
  'massFlowKgS', 'velocityRange', 'velocityRange.minMS', 'velocityRange.maxMS', 'purposeId', 'catalogId'])(
  'обязательное поле %s', field => {
    const input = structuredClone(sample);
    const [parent, key] = field.split('.');
    if (key) delete input[parent][key];
    else delete input[parent];
    expect(validateInput(input)).toEqual([{ code: 'REQUIRED_FIELD', field, details: {} }]);
  },
);

test.each([
  [{ state: [] }, 'INVALID_OBJECT', 'state'],
  [{ velocityRange: null }, 'INVALID_OBJECT', 'velocityRange'],
  [{ state: { ...sample.state, mode: 'wet' } }, 'UNKNOWN_STATE_MODE', 'state.mode'],
  [{ massFlowKgS: '1' }, 'INVALID_NUMBER', 'massFlowKgS'],
  [{ massFlowKgS: null }, 'INVALID_NUMBER', 'massFlowKgS'],
  [{ massFlowKgS: -1 }, 'NON_POSITIVE_VALUE', 'massFlowKgS'],
  [{ state: { ...sample.state, pressureAbsPa: Infinity } }, 'INVALID_NUMBER', 'state.pressureAbsPa'],
  [{ state: { ...sample.state, temperatureK: '343' } }, 'INVALID_NUMBER', 'state.temperatureK'],
  [{ velocityRange: { minMS: 0, maxMS: 2 } }, 'NON_POSITIVE_VALUE', 'velocityRange.minMS'],
  [{ velocityRange: { minMS: 2, maxMS: NaN } }, 'INVALID_NUMBER', 'velocityRange.maxMS'],
  [{ velocityRange: { minMS: 2, maxMS: -1 } }, 'NON_POSITIVE_VALUE', 'velocityRange.maxMS'],
  [{ purposeId: 'missing' }, 'UNKNOWN_PURPOSE', 'purposeId'],
  [{ catalogId: 1 }, 'UNKNOWN_CATALOG', 'catalogId'],
  [{ manualPipeId: 426 }, 'INVALID_MANUAL_PIPE_ID', 'manualPipeId'],
  [{ manualPipeId: '  ' }, 'INVALID_MANUAL_PIPE_ID', 'manualPipeId'],
  [{ pressureUnit: 'bar' }, 'UNKNOWN_FIELD', 'pressureUnit'],
  [{ state: { ...sample.state, pressureGaugePa: 1 } }, 'UNKNOWN_FIELD', 'state.pressureGaugePa'],
  [{ velocityRange: { ...sample.velocityRange, unit: 'km/h' } }, 'UNKNOWN_FIELD', 'velocityRange.unit'],
])('проверка запроса %j → %s', (override, code, field) => {
  expect(validateInput({ ...sample, ...override })).toEqual([{ code, field, details: {} }]);
});

test('независимые ошибки выдаются вместе без изменения входа', () => {
  const request = Object.freeze({ ...sample, massFlowKgS: 0, purposeId: null, catalogId: 'missing' });
  expect(validateInput(request).map(error => error.field)).toEqual(['massFlowKgS', 'purposeId', 'catalogId']);
});

test('допустимы равные пределы скорости, произвольное назначение custom и насыщение без температуры', () => {
  expect(validateInput({
    ...sample, state: { mode: 'satLiquid', pressureAbsPa: 1e6 },
    velocityRange: { minMS: 2, maxMS: 2 }, purposeId: 'custom',
  })).toEqual([]);
});
