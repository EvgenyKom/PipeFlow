import { expect, test } from 'vitest';
import {
  pressureToPa, pressureFromPa, gaugeToAbsolutePa, absoluteToGaugePa,
} from '../../src/units/pressure.js';
import { pressure } from '../fixtures/calculations/analytical.json';

test.each([...pressure, { value: 1, unit: 'pa', expectedPa: 1 }])(
  'давление в $unit и обратно без изменения точки отсчёта',
  ({ value, unit, expectedPa }) => {
    expect(pressureToPa(value, unit)).toBe(expectedPa);
    expect(pressureFromPa(expectedPa, unit)).toBe(value);
    for (const input of [-0.125, 0, 0.000611212677444, 101.325]) {
      expect(pressureFromPa(pressureToPa(input, unit), unit)).toBeCloseTo(input, 12);
    }
  },
);

test('UNIT-006 · 4 кгс/см² изб. при стандартной атмосфере', () => {
  const atmosphericPressurePa = pressureToPa(101.325, 'kpa');
  const pressureGaugePa = pressureToPa(4, 'kgf');
  const pressureAbsPa = gaugeToAbsolutePa({ pressureGaugePa, atmosphericPressurePa });
  expect(pressureGaugePa).toBe(392266);
  expect(pressureAbsPa).toBe(493591);
  expect(pressureFromPa(pressureAbsPa, 'mpa')).toBe(0.493591);
  expect(absoluteToGaugePa({ pressureAbsPa, atmosphericPressurePa })).toBe(pressureGaugePa);
});

test.each([
  [-50000, 101325, 51325],
  [-94999, 95000, 1],
  [0, 95000, 95000],
  [300000, 95000, 395000],
])('избыточное %i Па при атмосфере %i Па', (pressureGaugePa, atmosphericPressurePa, pressureAbsPa) => {
  expect(gaugeToAbsolutePa({ pressureGaugePa, atmosphericPressurePa })).toBe(pressureAbsPa);
  expect(absoluteToGaugePa({ pressureAbsPa, atmosphericPressurePa })).toBe(pressureGaugePa);
});

test('атмосфера обязательна, поля абсолютного и избыточного давления не взаимозаменяемы', () => {
  expect(() => gaugeToAbsolutePa({ pressureGaugePa: 0 })).toThrow(TypeError);
  expect(() => absoluteToGaugePa({ pressureAbsPa: 101325 })).toThrow(TypeError);
  expect(() => gaugeToAbsolutePa({ pressureAbsPa: 493591, atmosphericPressurePa: 101325 })).toThrow(TypeError);
  expect(() => absoluteToGaugePa({ pressureGaugePa: 4, atmosphericPressurePa: 101325 })).toThrow(TypeError);
});

test.each([0, -1])('недопустимое абсолютное или атмосферное давление %i Па', value => {
  expect(() => gaugeToAbsolutePa({ pressureGaugePa: value - 100, atmosphericPressurePa: 100 })).toThrow(RangeError);
  expect(() => absoluteToGaugePa({ pressureAbsPa: value, atmosphericPressurePa: 100 })).toThrow(RangeError);
  expect(() => gaugeToAbsolutePa({ pressureGaugePa: 100, atmosphericPressurePa: value })).toThrow(RangeError);
  expect(() => absoluteToGaugePa({ pressureAbsPa: 100, atmosphericPressurePa: value })).toThrow(RangeError);
});

test.each(['psi', 'MPa', 'toString', '', null, undefined])('неизвестная единица %s', unit => {
  expect(() => pressureToPa(1, unit)).toThrow(RangeError);
  expect(() => pressureFromPa(1, unit)).toThrow(RangeError);
});

test('некорректные числа и переполнение при смене единицы или сложении', () => {
  expect(() => pressureToPa('1', 'bar')).toThrow(TypeError);
  expect(() => pressureFromPa(NaN, 'pa')).toThrow(TypeError);
  expect(() => gaugeToAbsolutePa({ pressureGaugePa: 0, atmosphericPressurePa: Infinity })).toThrow(TypeError);
  expect(() => absoluteToGaugePa({ pressureAbsPa: '100', atmosphericPressurePa: 50 })).toThrow(TypeError);
  expect(() => pressureToPa(Number.MAX_VALUE, 'mpa')).toThrow(RangeError);
  expect(() => gaugeToAbsolutePa({
    pressureGaugePa: Number.MAX_VALUE, atmosphericPressurePa: Number.MAX_VALUE,
  })).toThrow(RangeError);
});
