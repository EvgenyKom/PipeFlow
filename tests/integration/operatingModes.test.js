import { describe, expect, it } from 'vitest';
import { localApiAdapter as api } from '../../src/adapters/localApiAdapter.js';
import { calculateModes } from '../../src/ui/operatingModes.js';
import { sameInput, saveLine, newProject, workspace } from '../../src/projects/workspace.js';
import { differences } from '../../src/projects/comparison.js';
import { checkCalculation } from '../../src/io/schema.js';
import { decodeFile, encode, exportDocument } from '../../src/io/files.js';
import { nodeDocument } from '../../src/io/nodeFile.js';
import { savedReports, PrintConfirmation } from '../../src/ui/projectPrint.js';
import { scheduleRow, scheduleCsv } from '../../src/ui/schedule.js';
import { createReport } from '../../src/reports/report.js';
import { reportCsv } from '../../src/io/csv.js';
import { prepareAtmosphere } from '../../src/ui/projectAtmosphere.js';

const base = { mode: 'pt', temp: '70', flow: '1300', pressure: '4', vmin: '2', vmax: '3' };
function draft() {
  const values = { name: 'Подача', pipeSystem: 'Узел', purpose: 'netPressure', catalog: 'sto-747-all',
    atm: '101,325', unit: 'kgf', ...base };
  return { values, atmLocked: true, manualPipeId: null, primaryIndex: 0,
    operatingModes: [{ ...base, label: 'Зима' }, { ...base, label: 'Лето', flow: '650' }] };
}

describe('Общая труба для режимов работы', () => {
  it('сохраняет прежний автоподбор, при половинном расходе скорость вдвое ниже', async () => {
    const input = draft();
    const single = await calculateModes(api, { values: input.values });
    const result = await calculateModes(api, input);
    expect(single.modes).toBeUndefined();
    expect(result.selected).toEqual(single.selected);
    expect(result.selected.pipeId).toBe('426x9');
    expect(result.modes[1].selected.velocityMS).toBeCloseTo(single.selected.velocityMS / 2, 12);
    expect(result.modes[1].selected.velocityAccepted).toBe(false);
    input.primaryIndex = 1;
    input.values.flow = '650';
    expect((await calculateModes(api, input)).selected.pipeId).not.toBe('426x9');
    input.manualPipeId = '426x9';
    expect((await calculateModes(api, input)).modes.map(m => m.selected.pipeId)).toEqual(['426x9', '426x9']);
  });

  it('не выдаёт отдельный подбор за общий, если у основного режима нет подходящей трубы', async () => {
    const input = draft();
    input.values.flow = input.operatingModes[0].flow = '1000000';
    const result = await calculateModes(api, input);
    expect(result.selected).toBeNull();
    expect(result.modes[1].proposed).toBeTruthy();
    expect(result.modes[1].selected).toBeNull();
    expect(result.modes[1].rows.length).toBeGreaterThan(0);
  });

  it('проверяет независимые диапазоны и ошибки строк', async () => {
    const input = draft();
    input.operatingModes[1].vmin = '1';
    expect((await calculateModes(api, input)).modes[1].selected.velocityAccepted).toBe(true);
    input.operatingModes.push({ ...base, label: 'Пуск', flow: '' });
    input.operatingModes[1].pressure = '';
    expect((await calculateModes(api, input)).errors.map(e => e.label)).toEqual(['Лето', 'Пуск']);
  });

  it('не заменяет исполнение ЦКТИ и не допускает неподходящую среду', async () => {
    const input = draft();
    Object.assign(input.values, { catalog: 'ckti-auto', unit: 'mpa', purpose: 'freshHigh' });
    const steam = { temp: '545', pressure: '13,3', flow: '480', vmin: '40', vmax: '60' };
    Object.assign(input.values, steam);
    for (const mode of input.operatingModes) Object.assign(mode, steam);
    input.operatingModes[1].flow = '200';
    const result = await calculateModes(api, input);
    expect(result.selected.variantId).toBeTruthy();
    expect(result.modes[1].selected.variantId).toBe(result.selected.variantId);
    input.operatingModes[1].temp = '80';
    const blocked = await calculateModes(api, input);
    expect(blocked.modeBlocked).toBe(true);
    expect(blocked.modes[1].ckti.reason).toBe('CKTI_INVALID_REGIME');
    expect(() => saveLine(newProject('Тест', input), blocked)).toThrow();
  });

  it('требует нового подтверждения СТО для печати при выходе второго режима за пределы', async () => {
    const input = draft();
    input.operatingModes[1].pressure = '30';
    const project = newProject('Тест', input);
    expect((await calculateModes(api, input)).modeBlocked).toBe(true);
    saveLine(project, await calculateModes(api, input, true));
    await expect(savedReports(project, 'project', api)).rejects.toBeInstanceOf(PrintConfirmation);
    expect(await savedReports(project, 'project', api, true)).toHaveLength(1);
  });

  it('сохраняет все три режима в четырёх видах файлов и сверяет дополнительные результаты', async () => {
    const input = draft();
    input.operatingModes.push({ ...base, label: 'Пуск', mode: 'satLiquid' });
    const project = newProject('Тест', input);
    const result = await calculateModes(api, input);
    saveLine(project, result);
    const state = workspace(project);
    for (const doc of [nodeDocument(project, 'Узел'), ...['calculation', 'project', 'workspace']
      .map(kind => exportDocument(state, kind, result))]) {
      expect(decodeFile(encode(doc))).toEqual(doc);
    }
    const line = project.pipelines[0];
    expect(differences(line, result)).toEqual([]);
    const { updated } = await prepareAtmosphere(project, { value: '99', locked: false }, api);
    expect(updated.pipelines[0].summary.modes[2].pressureAbsPa).toBeCloseTo(491266, 1);
    line.summary.modes[1].velocityMS += 1;
    expect(differences(line, result).join()).toContain('Лето');
    input.operatingModes[1].flow = '500';
    expect(sameInput(input, line.calculation)).toBe(false);
  });

  it('включает все режимы в ведомость, CSV и отчёт', async () => {
    const input = draft();
    const project = newProject('Тест', input);
    const result = await calculateModes(api, input);
    saveLine(project, result);
    const row = await scheduleRow(project.pipelines[0], api);
    expect(row.group.map(m => m.cells[5])).toEqual(['426 × 9', '426 × 9']);
    expect(row.group[1].level).toBe('warning');
    for (const text of [scheduleCsv(project, [row]), reportCsv(createReport(result, input.values)),
      JSON.stringify(await savedReports(project, 'project', api))]) {
      expect(text).toContain('Зима');
      expect(text).toContain('Лето');
    }
  });

  it('отклоняет повторы, лишние строки и противоречивые параметры', () => {
    for (const change of [d => d.operatingModes.push(base, base), d => { d.primaryIndex = 1; },
      d => { d.operatingModes[1].label = 'зима'; }, d => { d.operatingModes[1].unit = 'bar'; }]) {
      const input = draft();
      change(input);
      expect(() => checkCalculation(input)).toThrow();
    }
  });
});
