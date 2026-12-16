// Только для локальной справки. Не исполняем код исходного HTML и не записываем его в legacy/.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import registry from '../src/data/sources.json' with { type: 'json' };

const { baseline, sources } = registry;
const root = new URL('../', import.meta.url);
const original = new URL(baseline.file, root);
const html = existsSync(original) ? readFileSync(original) : execFileSync(
  'git', ['show', '0.1:' + baseline.file],
  { cwd: fileURLToPath(root), maxBuffer: 10_000_000, env: { ...process.env, GIT_ALLOW_PROTOCOL: '' } },
);
if (createHash('sha256').update(html).digest('hex') !== baseline.sha256) {
  throw new Error('Контрольная сумма образца не совпадает. Справка не обновлена.');
}

const json = html.toString('utf8').match(/^const REFERENCE_DATA=(.+);$/m);
if (!json) throw new Error('В исходном файле не найдена справка.');
const references = JSON.parse(json[1]);
const images = {};
for (const number of sources.sto747.tables) {
  const { table, scans } = references['sto' + number];
  if (Number(table) !== number || scans.length !== 2) throw new Error('Проверьте таблицу ' + number);
  images[number] = scans.map(({ data }) => {
    if (!data.startsWith('data:image/jpeg;base64,')) throw new Error('Неизвестный формат скана.');
    return data;
  });
}

mkdirSync(new URL('local/', root), { recursive: true });
writeFileSync(new URL('local/sto-scans.json', root), JSON.stringify(images));
console.log('Подготовлены фрагменты СТО для локальной сборки. Права на распространение не подтверждены.');
