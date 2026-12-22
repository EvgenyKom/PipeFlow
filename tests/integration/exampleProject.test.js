import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { localApiAdapter } from '../../src/adapters/localApiAdapter.js';
import { decodeFile, decodeWorkspace, encode } from '../../src/io/files.js';
import { activeLine, projectNodes, workspace } from '../../src/projects/workspace.js';
import { createExampleProject } from '../../src/ui/exampleProject.js';
import { scheduleRow } from '../../src/ui/schedule.js';

test('Примерная ТЭЦ — три узла по три линии и открытая первая линия без правок', async () => {
  const example = await createExampleProject(localApiAdapter);
  const project = decodeWorkspace(encode(workspace(example))).projects[0];
  expect(project.name).toBe('Примерная ТЭЦ');
  expect(projectNodes(project)).toEqual(['Сетевая вода', 'Острый пар', 'Охлаждающая вода']);
  expect(project.pipelines.map(line => line.calculation.values.pipeSystem)).toEqual(
    project.nodeNames.flatMap(name => [name, name, name]));
  expect(activeLine(project)).toEqual(project.pipelines[0]);
  expect(project.draft).toEqual(activeLine(project).calculation);
  expect(project.schedulePressureUnit).toBe('mpa');
});

test('девять автоматических подборов пересчитываются без замечаний и совпадают с файлом примера', async () => {
  const project = await createExampleProject(localApiAdapter);
  const file = readFileSync(new URL('../../examples/ExampleCHP.pipeflow', import.meta.url), 'utf8');
  const saved = decodeFile(file).project;
  expect(saved.pipelines.map(line => line.calculation)).toEqual(project.pipelines.map(line => line.calculation));
  for (const [i, line] of project.pipelines.entries()) {
    const { values } = line.calculation;
    const steam = values.pipeSystem === 'Острый пар';
    expect(values.catalog).toBe(steam ? 'ckti-auto' : 'sto-747-all');
    expect(values.unit).toBe('mpa');
    expect(line.summary.pressureAbsPa).toBeCloseTo(Number(values.pressure.replace(',', '.')) * 1e6 + 101325);
    expect(line.summary.velocityAccepted).toBe(true);
    expect(line.summary.warnings).toEqual([]);
    if (steam) expect(line.summary.ckti).toMatchObject({ regimeId: 'ckti-b3-545', steel: '12Х1МФ' });
    else expect(line.summary.ckti).toBeUndefined();
    const row = await scheduleRow(saved.pipelines[i], localApiAdapter);
    expect(row.level).toBe('ok');
    expect(row.cells[9]).toBe('Авто');
  }
});

test('ошибка расчёта в середине примера не возвращает неполный проект', async () => {
  const adapter = {
    calculatePipeline(request) {
      return request.purposeId === 'freshHigh' ? { ok: false } : localApiAdapter.calculatePipeline(request);
    },
  };
  await expect(createExampleProject(adapter)).rejects.toThrow('Главный паропровод от котла');
});
