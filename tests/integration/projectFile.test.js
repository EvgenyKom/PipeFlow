import packageInfo from '../../package.json' with { type: 'json' };
import { expect, test, vi } from 'vitest';
import { decodeFile, encode, prepareImport, readCalculation } from '../../src/io/files.js';
import { projectFile, writeProject } from '../../src/io/projectFile.js';
import { newProject, workspace } from '../../src/projects/workspace.js';

const values = {
  name: 'Пар', pipeSystem: 'Котёл', catalog: 'ckti-auto', purpose: 'freshHigh', mode: 'pt',
  pressure: '12,8', unit: 'mpa', atm: '101,325', temp: '555', flow: '10', vmin: '1', vmax: '60',
};

test('проект .pfproject сохраняет черновик, автора и номер редакции без изменения оригинала', () => {
  const item = newProject('ТЭЦ', { values, manualPipeId: null, atmLocked: true });
  item.author = 'Инженер';
  const first = decodeFile(projectFile(item)).project;
  expect(first).toEqual({ ...item, revision: 1, appVersion: packageInfo.version });
  expect(item.revision).toBeUndefined();
  expect(decodeFile(projectFile(first)).project.revision).toBe(2);
  expect(() => projectFile({ ...item, revision: -5 })).toThrow();
});

function target(text) {
  const stream = { write: vi.fn(), close: vi.fn(), abort: vi.fn(async () => {}) };
  const handle = { getFile: async () => new Blob([text]), createWritable: async () => stream };
  return { stream, handle };
}

test('чужая запись блокирует обновление и закрывает поток без записи', async () => {
  const { handle, stream } = target('чужие изменения');
  await expect(writeProject(handle, 'новый', 'старый')).rejects.toThrow('изменилось');
  expect(stream.abort).toHaveBeenCalledOnce();
  expect(stream.write).not.toHaveBeenCalled();
});

test('прямая запись завершается после проверки предыдущего снимка', async () => {
  const { handle, stream } = target('старый');
  await writeProject(handle, 'новый', 'старый');
  expect(stream.write).toHaveBeenCalledWith('новый');
  expect(stream.close).toHaveBeenCalledOnce();
});

test('старый проект открывается отдельным расчётом, импорт копии сохраняет оба черновика', () => {
  const first = newProject('ТЭЦ', { values, manualPipeId: null, atmLocked: true });
  const old = projectFile(first);
  const { state, legacy } = readCalculation(old);
  expect(legacy).toBe(true);
  expect(state).toEqual(workspace(decodeFile(old).project));
  const next = prepareImport(state, decodeFile(old));
  expect(next.projects[1].id).not.toBe(next.projects[0].id);
  next.projects[1].draft.values.flow = '33';
  expect(next.projects[0].draft.values.flow).toBe('10');
  expect(readCalculation(encode(next))).toEqual({ state: next, legacy: false });
  expect(state.projects).toHaveLength(1);
});

test('открытие расчёта отклоняет файл трубопровода и повреждённый JSON', () => {
  const line = { application: 'pipeflow-calculation', version: 1, calculation: { values, manualPipeId: null, atmLocked: true } };
  expect(() => readCalculation(encode(line))).toThrow('Импорт');
  expect(() => readCalculation('{')).toThrow();
});
