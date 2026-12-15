import { expect, test } from 'vitest';
import { celsiusToKelvin, kelvinToCelsius } from '../../src/units/temperature.js';
import { millimetersToMeters, metersToMillimeters } from '../../src/units/length.js';
import {
  tonnesPerHourToKgPerSecond, kgPerSecondToTonnesPerHour,
  cubicMetersPerHourToPerSecond, cubicMetersPerSecondToPerHour,
} from '../../src/units/flow.js';

const pairs = [
  {
    units: '°C ↔ К', toSI: celsiusToKelvin, fromSI: kelvinToCelsius,
    examples: [[-273.15, 0], [0, 273.15], [70, 343.15], [350, 623.15], [800, 1073.15]],
  },
  {
    units: 'мм ↔ м', toSI: millimetersToMeters, fromSI: metersToMillimeters,
    examples: [[0, 0], [2.5, 0.0025], [408, 0.408], [1620, 1.62]],
  },
  {
    units: 'т/ч ↔ кг/с', toSI: tonnesPerHourToKgPerSecond, fromSI: kgPerSecondToTonnesPerHour,
    examples: [[0, 0], [3.6, 1], [36, 10], [1300, 361.1111111111111]],
  },
  {
    units: 'м³/ч ↔ м³/с', toSI: cubicMetersPerHourToPerSecond, fromSI: cubicMetersPerSecondToPerHour,
    examples: [[0, 0], [36, 0.01], [3600, 1], [1329.3087739353414, 0.3692524372042615]],
  },
];

test.each(pairs)('$units · контрольные точки и обратимость', ({ toSI, fromSI, examples }) => {
  for (const [original, si] of examples) {
    expect(toSI(original)).toBeCloseTo(si, 12);
    expect(fromSI(si)).toBeCloseTo(original, 12);
    expect(fromSI(toSI(original))).toBeCloseTo(original, 12);
  }
});

test.each(pairs)('$units · только конечные числа, без разбора строк', ({ toSI, fromSI }) => {
  for (const invalid of [NaN, Infinity, -Infinity, '1', '0,5', null, undefined, true, []]) {
    expect(() => toSI(invalid)).toThrow(TypeError);
    expect(() => fromSI(invalid)).toThrow(TypeError);
  }
});

test('отказ при переполнении результата', () => {
  expect(() => metersToMillimeters(Number.MAX_VALUE)).toThrow(RangeError);
  expect(() => kgPerSecondToTonnesPerHour(Number.MAX_VALUE)).toThrow(RangeError);
  expect(() => cubicMetersPerSecondToPerHour(Number.MAX_VALUE)).toThrow(RangeError);
});
