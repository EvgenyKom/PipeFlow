import { expect, test } from 'vitest';
import { pipeGeometry } from '../../src/core/geometry.js';
import { calculateVolumeFlow, calculateVelocity, calculateDiameterRange } from '../../src/core/flow.js';
import { selectPipe } from '../../src/core/pipeSelection.js';
import { tonnesPerHourToKgPerSecond } from '../../src/units/flow.js';
import { flow } from '../fixtures/calculations/analytical.json';

const pipe = (outerDiameterMm, wallThicknessMm) => ({ outerDiameterMm, wallThicknessMm, tableNumbers: [1] });
const sample = pipe(flow.outerMm, flow.wallMm);
const q = flow.expectedVolumeFlowM3S;
const w = flow.expectedVelocityMS;

test('GEO-001 · геометрия трубы 426 × 9 мм в СИ', () => {
  const geometry = pipeGeometry(pipe(426, 9));
  expect(geometry).toMatchObject({ outerDiameterM: 0.426, wallThicknessM: 0.009, innerDiameterM: 0.408 });
  expect(geometry.areaM2).toBeCloseTo(0.1307405198717928, 14);
});

test.each([[100, 50], [100, 51], [100, 0], [100, -1], [0, 1], [NaN, 1], [100, '5'], [Infinity, 2]])(
  'GEO-002 · отклонить геометрию %s × %s', (outer, wall) => {
    expect(() => pipeGeometry(pipe(outer, wall))).toThrow(RangeError);
  },
);

test('FLOW-001, 002 · независимые примеры расхода и скорости', () => {
  expect(calculateVolumeFlow(1, 0.001)).toBe(0.001);
  const volume = calculateVolumeFlow(tonnesPerHourToKgPerSecond(flow.massFlowTH), flow.specificVolumeM3Kg);
  expect(volume).toBe(q);
  const geometry = pipeGeometry(sample);
  expect(geometry.innerDiameterM).toBe(0.1);
  expect(calculateVelocity(volume, geometry.areaM2)).toBeCloseTo(4 / Math.PI, 14);
});

test('FLOW-003 · обратное определение прохода, максимальной скорости соответствует минимум', () => {
  const range = calculateDiameterRange(q, { minMS: w / 4, maxMS: w });
  expect(range.minM).toBeCloseTo(0.1, 14);
  expect(range.maxM).toBeCloseTo(0.2, 14);
});

test.each([0, -1, NaN, Infinity, '1', null])('FLOW-004 · ошибочное значение %s', value => {
  expect(() => calculateVolumeFlow(value, 1)).toThrow(RangeError);
  expect(() => calculateVolumeFlow(1, value)).toThrow(RangeError);
  expect(() => calculateVelocity(q, value)).toThrow(RangeError);
  expect(() => calculateDiameterRange(q, { minMS: value, maxMS: 2 })).toThrow(RangeError);
  expect(() => calculateDiameterRange(q, { minMS: 1, maxMS: value })).toThrow(RangeError);
});

test('FLOW-005 · недопустимый диапазон и численное переполнение', () => {
  expect(() => calculateDiameterRange(q, { minMS: 3, maxMS: 2 })).toThrow(RangeError);
  expect(() => calculateVolumeFlow(Number.MAX_VALUE, 2)).toThrow(RangeError);
  expect(() => calculateVelocity(1, Number.MIN_VALUE)).toThrow(RangeError);
  expect(() => calculateDiameterRange(q, { minMS: Number.MIN_VALUE, maxMS: 1 })).toThrow(RangeError);
  expect(() => selectPipe([sample], q, { minMS: 1e-309, maxMS: 1e-309 })).toThrow(RangeError);
});

test.each([
  [w, 2, true], [1, w, true], [w, w, true],
  [w * (1 + 5e-13), 2, true], [1, w * (1 - 5e-13), true],
  [w * (1 + 2e-12), 2, false], [1, w * (1 - 2e-12), false],
])('SIZE-001, 002 · проверка скорости на границах %s…%s', (minMS, maxMS, accepted) => {
  const result = selectPipe([sample], q, { minMS, maxMS });
  expect(result.rows[0].velocityAccepted).toBe(accepted);
  expect(result.selected !== null).toBe(accepted);
  expect(result.rows[0].velocityMargin).toBeCloseTo((maxMS - w) / maxMS, 14);
});

test('SIZE-003 · нет подходящей трубы и есть запас до верхней скорости', () => {
  const result = selectPipe([sample], q, { minMS: 2, maxMS: 3 });
  expect(result).toMatchObject({ proposed: null, selected: null, nearestPipeIds: ['110x5'] });
  expect(result.rows[0].velocityMargin).toBeGreaterThan(0);
  expect(selectPipe([], q, { minMS: 2, maxMS: 3 })).toMatchObject({
    rows: [], selected: null, proposed: null, nearestPipeIds: [],
  });
});

test('SIZE-004 · первыми сравниваются наружный диаметр и стенка', () => {
  const pipes = [pipe(115, 10), pipe(110, 6), sample];
  const result = selectPipe(pipes, q, { minMS: 1, maxMS: 2 }, '115x10');
  expect(result.rows.map(row => row.pipeId)).toEqual(['110x5', '110x6', '115x10']);
  expect(result.proposed.pipeId).toBe('110x5');
  expect(result.selected.pipeId).toBe('115x10');
  expect(result.nearestPipeIds).toEqual([]);
  expect(pipes[0].outerDiameterMm).toBe(115);
  expect(selectPipe(pipes, q, { minMS: 1.3, maxMS: 2 }).proposed.pipeId).toBe('110x6');
});

test('SIZE-005 · порядок ближайших при равных проходах по обе стороны', () => {
  const pipes = [pipe(80, 5), pipe(100, 5), pipe(110, 10), pipe(120, 5), pipe(130, 10), pipe(150, 5)];
  const result = selectPipe(pipes, q, { minMS: w, maxMS: w });
  expect(result.selected).toBeNull();
  expect(result.nearestPipeIds).toEqual(['110x10', '120x5']);
});
