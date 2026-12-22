import packageInfo from '../../package.json' with { type: 'json' };
import { encode, maxBytes } from './files.js';

export function projectFile(project) {
  return encode({ application: 'pipeflow-project', version: 1,
    project: { ...project, revision: (project.revision ?? 0) + 1, appVersion: packageInfo.version } });
}

export async function readProjectText(file) {
  if (file.size > maxBytes) throw new Error('Файл превышает 10 000 000 байт.');
  return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
}

export async function writeProject(handle, raw, expected) {
  const stream = await handle.createWritable({ mode: 'exclusive' });
  try {
    const file = await handle.getFile();
    if (expected === undefined ? file.size !== 0 : await readProjectText(file) !== expected) {
      throw new Error('Содержимое файла изменилось. Сохраните копию под другим именем.');
    }
    await stream.write(raw);
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => {});
    throw error;
  }
}
