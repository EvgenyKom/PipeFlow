import { expect, test } from 'vitest';
import { calculatePipeline } from '../../src/core/calculatePipeline.js';
import { cubicMetersPerSecondToPerHour } from '../../src/units/flow.js';
import { metersToMillimeters } from '../../src/units/length.js';
import { cases } from '../fixtures/legacy/cases.json';
import { coreInput } from '../helpers/core-input.js';

function close(value, expected) {
  expect(Math.abs(value - expected)).toBeLessThanOrEqual(Math.max(1e-12, Math.abs(expected) * 1e-10));
}

test.each(cases.filter(row => !row.expected.error))('$id · весь расчёт и все скорости', ({ input, expected }) => {
  const request = coreInput(input);
  const original = structuredClone(request);
  Object.freeze(request.state);
  Object.freeze(request.velocityRange);
  const result = calculatePipeline(Object.freeze(request));
  expect(request).toEqual(original);
  expect(result).toEqual(calculatePipeline(request));
  expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  expect(result.applicability).toBe('notVerified');
  close(result.state.densityKgM3, expected.densityKgM3);
  close(cubicMetersPerSecondToPerHour(result.volumeFlowM3S), expected.volumeFlowM3H);
  expect(result.rows).toHaveLength(expected.velocitiesMS.length);
  for (const [i, row] of result.rows.entries()) close(row.velocityMS, expected.velocitiesMS[i]);
  expect(result.rows.filter(row => row.velocityAccepted).map(row => row.pipeId)).toEqual(expected.accepted);
  expect(result.nearestPipeIds).toEqual(expected.nearest);
  expect(result.proposed?.pipeId ?? null).toBe(expected.proposed);
  expect(result.selected?.pipeId ?? null).toBe(expected.selected);
  expect(result.selectionMode).toBe(expected.manual ? 'manual' : 'automatic');
  if (result.selected) {
    close(metersToMillimeters(result.selected.innerDiameterM), expected.selectedInnerMm);
    close(result.selected.velocityMS, expected.selectedVelocityMS);
    close(result.selected.velocityMargin, expected.selectedMargin);
  }
  expect(result.warnings.map(item => item.code)).toEqual([
    ...(expected.stateText.includes('может вскипать') ? ['SATURATED_LIQUID_FLASHING'] : []),
    ...(expected.stateText.includes('не проходит проверку') ? ['MANUAL_VELOCITY_OUT_OF_RANGE'] : []),
  ]);
});

const failures = {
  'LEGACY-008': /Массовый расход/,
  'LEGACY-009': /Минимальная скорость/,
  'LEGACY-010': expect.objectContaining({ code: 'UNSUPPORTED_IF97_REGION' }),
  'LEGACY-011': expect.objectContaining({ code: 'AMBIGUOUS_SATURATION' }),
  'LEGACY-012': expect.objectContaining({ code: 'SATURATION_PRESSURE_OUT_OF_RANGE' }),
  'LEGACY-013': /Абсолютное и атмосферное/,
  'LEGACY-015': expect.objectContaining({ code: 'TEMPERATURE_OUT_OF_RANGE' }),
  'LEGACY-016': /конечное число/,
};

test.each(cases.filter(row => row.expected.error))('$id · отклонение при нормализации или в ядре', ({ id, input }) => {
  expect(failures[id]).toBeDefined();
  expect(() => calculatePipeline(coreInput(input))).toThrow(failures[id]);
});

const example = coreInput(cases[0].input);

test('LEGACY-001 · интервал диаметров, версии и происхождение трубы', () => {
  const result = calculatePipeline(example);
  expect(result).toMatchObject({
    methodVersion: 'legacy-2.7', catalogVersion: '1.0.0', state: { thermoVersion: 'if97-1.0.0' },
    selected: { pipeId: '426x9', tableNumbers: [1, 2, 3], velocityAccepted: true },
  });
  close(result.diameterRange.minM, 0.39587321414745197);
  close(result.diameterRange.maxM, 0.48484368874839606);
  result.selected.tableNumbers.length = 0;
  expect(calculatePipeline(example).selected.tableNumbers).toEqual([1, 2, 3]);
});

test('ручной выбор при отсутствии подходящей трубы и возврат к автоподбору', () => {
  const request = coreInput(cases[5].input);
  const manual = calculatePipeline({ ...request, manualPipeId: '530x8' });
  expect(manual.proposed).toBeNull();
  expect(manual.selected.pipeId).toBe('530x8');
  expect(manual.warnings[0].code).toBe('MANUAL_VELOCITY_OUT_OF_RANGE');
  expect(calculatePipeline(request).selected).toBeNull();
});

test('исчезнувшая из каталога труба · явное предупреждение и автоподбор по правилам 2.7', () => {
  const result = calculatePipeline({ ...example, manualPipeId: '377x50' });
  expect(result.selectionMode).toBe('automatic');
  expect(result.selected.pipeId).toBe('426x9');
  expect(result.warnings).toContainEqual({
    code: 'MANUAL_PIPE_NOT_FOUND', field: 'manualPipeId', details: { manualPipeId: '377x50' },
  });
});

test('предупреждения назначения и свободного слива сохраняются одновременно', () => {
  const request = { ...example, state: { mode: 'satSteam', pressureAbsPa: 1e6 }, purposeId: 'drain' };
  expect(calculatePipeline(request).warnings.map(w => w.code)).toEqual([
    'PURPOSE_PHASE_MISMATCH', 'GRAVITY_FLOW_NOT_CALCULATED',
  ]);
  expect(calculatePipeline({ ...request, purposeId: 'custom' }).warnings).toEqual([]);
  expect(calculatePipeline({ ...example, purposeId: 'super' }).warnings[0].code).toBe('PURPOSE_PHASE_MISMATCH');
});

test.each([
  { catalogId: 'unknown' }, { purposeId: 'unknown' }, { manualPipeId: 426 },
  { massFlowKgS: '1' }, { massFlowKgS: 1e308 }, { velocityRange: { minMS: 0, maxMS: 2 } },
])('нет результата при недопустимых данных %j', override => {
  expect(() => calculatePipeline({ ...example, ...override })).toThrow();
});
