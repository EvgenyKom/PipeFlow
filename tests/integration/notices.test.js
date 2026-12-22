import { expect, test } from 'vitest';
import { localApiAdapter } from '../../src/adapters/localApiAdapter.js';
import { formNotices } from '../../src/ui/notices.js';
import { noticeLevel, needsReview } from '../../src/reports/noticeLevels.js';
import { scheduleRow } from '../../src/ui/schedule.js';
import { prepareRequest } from '../../src/ui/form.js';
import { snapshot } from '../../src/projects/workspace.js';
import { createReport } from '../../src/reports/report.js';
import { reportCsv } from '../../src/io/csv.js';

const base = {
  name: 'Вода', pipeSystem: '', purpose: 'custom', mode: 'pt', pressure: '1,6', unit: 'mpa',
  atm: '101,325', temp: '145', flow: '100', vmin: '1', vmax: '3', catalog: 'sto-747-all',
};

async function calculate(values, choice = null) {
  return localApiAdapter.calculatePipeline(prepareRequest(values, choice).request);
}

test.each([
  ['6', '105', true], ['2,2', '90', true], ['1', '420', true],
  ['30', '600', false], ['6', '350', true],
])('переход к ЦКТИ зависит от наличия режима при %s МПа изб. и %s °C', async (pressure, temp, available) => {
  const result = await calculate({ ...base, pressure, temp });
  expect(result.sto).toMatchObject({ blocked: true, cktiAvailable: available });
  expect(result.selected).toBeNull();
  expect(formNotices(result)).toEqual([]);
});

test('частичное исключение доступно в отчёте без повторного предупреждения', async () => {
  const values = { ...base, temp: '90' };
  const result = await calculate(values);
  expect(result.sto.excludedIds).toHaveLength(3);
  expect(result.rows).toHaveLength(41);
  expect(formNotices(result)).toEqual([]);
  expect(reportCsv(createReport(result, values))).toContain('табл. 7');
});

test('выход за скорость остаётся в отчёте и карточке', async () => {
  const result = await calculate(base);
  const outside = result.rows.find(row => !row.velocityAccepted);
  const manual = await calculate(base, outside.pipeId);
  expect(manual.selected.velocityAccepted).toBe(false);
  expect(formNotices(manual)).toEqual([]);
  expect(createReport(manual, base).warnings.join()).toContain('вне заданного диапазона');
});

test.each([
  ['145', 'custom', 'ok'], ['90', 'custom', 'warning'], ['145', 'freshHigh', 'warning'],
])('ведомость при %s °C и назначении %s сохраняет приоритет замечаний', async (temp, purpose, level) => {
  const values = { ...base, temp, purpose, catalog: 'ckti-a2-2-200' };
  const result = await calculate(values);
  const line = { calculation: { values, manualPipeId: null }, summary: snapshot(result) };
  const row = await scheduleRow(line, localApiAdapter);
  expect(row.level).toBe(level);
  expect(needsReview(level)).toBe(level === 'warning');
  expect(result.warnings.map(item => item.code)).toContain('CKTI_747_AVAILABLE');
  expect(row.cells.at(-1)).not.toContain('747');
  expect(reportCsv(createReport(result, values))).not.toContain('СТО 747');
  if (purpose === 'freshHigh') expect(formNotices(result).join()).toContain('среда — вода');
});

test('неизвестный код не скрывается как справочная информация', () => {
  expect(needsReview(noticeLevel('NEW_CODE'))).toBe(true);
  expect(needsReview(noticeLevel('CKTI_STALE_VARIANT'))).toBe(true);
  expect(needsReview(noticeLevel('CKTI_ALT'))).toBe(false);
});
