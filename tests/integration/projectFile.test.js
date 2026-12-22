import packageInfo from '../../package.json' with { type: 'json' };
import { expect, test, vi } from 'vitest';
import { decodeFile } from '../../src/io/files.js';
import { projectFile, writeProject } from '../../src/io/projectFile.js';
import { newProject } from '../../src/projects/workspace.js';

const values = {
  name: 'Пар', pipeSystem: 'Котёл', catalog: 'ckti-auto', purpose: 'freshHigh', mode: 'pt',
  pressure: '12,8', unit: 'mpa', atm: '101,325', temp: '555', flow: '10', vmin: '1', vmax: '60',
};

test('проект .pipeflow сохраняет черновик, автора и номер редакции без изменения оригинала', () => {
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
