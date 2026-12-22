import { expect, test } from 'vitest';
import { calculatePipeline } from '../../src/api/index.js';
import { prepareRequest, rangeDiffers } from '../../src/ui/form.js';
import { deviationLabel } from '../../src/ui/results.js';
import { reportCsv } from '../../src/io/csv.js';
import { createReport } from '../../src/reports/report.js';
import { selectPipe } from '../../src/core/pipeSelection.js';
import { selectionIndicators } from '../../src/core/selectionIndicators.js';

const base = {
  name: 'Пар', pipeSystem: 'Котёл', catalog: 'ckti-auto', purpose: 'freshHigh', mode: 'pt',
  pressure: '12,8', unit: 'mpa', atm: '101,325', temp: '540', flow: '175', vmin: '40', vmax: '60',
};
const calc = (changes, choice) => calculatePipeline(prepareRequest({ ...base, ...changes }, choice).request);

test('Б.3 — превышение относительно верхнего предела и перегрев при абсолютном давлении линии', () => {
  const result = calc({}, 'ckti-b3-545:219x28:12h');
  const { deviation, thermal } = result.indicators;
  expect(deviation.limitMS).toBe(60);
  expect(deviation.deltaMS).toBeCloseTo(2.029, 3);
  expect(deviation.percent).toBeCloseTo(3.38, 2);
  expect(deviationLabel(result)).toContain('(+3,4 %)');
  expect(thermal.kind).toBe('superheat');
  expect(thermal.deltaK).toBeCloseTo(209.74, 2);
  expect(result.indicators.noFit).toBeNull();
  const report = createReport(result, base);
  expect(Object.fromEntries(report.selection)['Отклонение, %']).toBe(deviation.percent);
  expect(Object.fromEntries(report.properties)['Перегрев, °C']).toBe(thermal.deltaK);
  expect(reportCsv(report)).toContain('Температура насыщения, °C');
});

test('недобор скорости рассчитывается от нижней границы, знак сохраняется в выгрузке', () => {
  const values = { ...base, vmin: '50' };
  const result = calc(values, 'ckti-b3-545:245x28:15h');
  const { deviation } = result.indicators;
  expect(deviation.limitMS).toBe(50);
  expect(deviation.deltaMS).toBeCloseTo(-3.864, 3);
  expect(deviationLabel(result)).toContain('(−7,7 %)');
  expect(reportCsv(createReport(result, values))).toContain('"-3,86');
});

test('округление и допуск сравнения скоростей не создают ложного предупреждения', () => {
  const range = { minMS: 1, maxMS: 1 };
  const selection = selectPipe([{ outerDiameterMm: 110, wallThicknessMm: 5, tableNumbers: [1] }],
    Math.PI * 0.05 ** 2 * (1 + 5e-13), range);
  expect(selection.selected.velocityAccepted).toBe(true);
  expect(selectionIndicators(selection, range, {})).toMatchObject({ noFit: null, deviation: null });
});

test.each([
  ['1000000', 'largerBore', 1], ['0,00001', 'smallerBore', 1], ['175', 'betweenSizes', 2],
])('отсутствие размера при расходе %s т/ч', (flow, reason, count) => {
  const result = calc({ vmin: '60', flow });
  expect(result.indicators.noFit).toBe(reason);
  expect(result.nearestPipeIds).toHaveLength(count);
  expect(result.selected).toBeNull();
  expect(result.indicators.deviation).toBeNull();
});

test('блокировка режима не трактуется как отсутствие размера', () => {
  const result = calc({ pressure: '3,7', temp: '500' });
  expect(result.sto.blocked).toBe(true);
  expect(result.indicators.noFit).toBeNull();
});

test('для воды до насыщения используется разность температур при том же абсолютном давлении', () => {
  const result = calc({ catalog: 'sto-747-all', pressure: '1,6', temp: '90' });
  expect(result.indicators.thermal.kind).toBe('subcooling');
  expect(result.indicators.thermal.deltaK).toBeCloseTo(114.35, 2);
  expect(result.indicators.thermal.deltaK).toBe(result.state.saturationTemperatureK - result.state.temperatureK);
});

test.each([{ mode: 'satLiquid' }, { mode: 'satSteam' }, { pressure: '24' }, { pressure: '18' }])(
  'разница температур не выводится при насыщении или без расчётной температуры насыщения %j', changes => {
    const result = calc(changes);
    expect(result.ok).toBe(true);
    expect(result.indicators.thermal).toBeNull();
  });

test('ручной диапазон определяется по числам, для своего диапазона нет рекомендации', () => {
  const purpose = { minMS: 1.5, maxMS: 3, kind: 'recommendation' };
  expect(rangeDiffers(purpose, '1,50', '3.0')).toBe(false);
  expect(rangeDiffers(purpose, '1,55', '3')).toBe(true);
  expect(rangeDiffers(purpose, '1.5', '4')).toBe(true);
  expect(rangeDiffers({ ...purpose, kind: 'userDefined' }, '2', '4')).toBe(false);
});
