import { beforeAll, expect, test } from 'vitest';
import { build } from 'vite';
import { existsSync, readFileSync } from 'node:fs';

let output;

beforeAll(async () => {
  // Проверяем рабочую конфигурацию без перезаписи dist.
  const bundle = await build({ logLevel: 'silent', build: { write: false } });
  output = bundle.output;
});

test('сборка содержит только PipeFlow.html', () => {
  expect(output.map(file => file.fileName)).toEqual(['PipeFlow.html']);
});

test('локальные сканы СТО встраиваются без дублирования и перекодирования', () => {
  const file = new URL('../../local/sto-scans.json', import.meta.url);
  const images = existsSync(file) ? Object.values(JSON.parse(readFileSync(file, 'utf8'))).flat() : [];
  const html = output[0].source;
  expect(images).toHaveLength(existsSync(file) ? 10 : 0);
  expect(html.match(/data:image\/jpeg;base64,/g) ?? []).toHaveLength(images.length);
  for (const data of images) expect(html.includes(data)).toBe(true);
});

test('компактная сборка сохраняет справку без сканов СТО', async () => {
  const bundle = await build({ mode: 'compact', logLevel: 'silent', build: { write: false } });
  const html = bundle.output[0].source;
  expect(html.includes('data:image/jpeg;base64,')).toBe(false);
  expect(html.includes('id="catalogGroups"')).toBe(true);
});

test('в сборку вошли форма, таблица и встроенные данные расчёта', () => {
  const html = output[0].source;
  for (const id of ['parameters', 'purpose', 'pressure', 'catalog', 'selected', 'rows', 'autoSelect']) {
    expect(html).toContain('id="' + id + '"');
  }
  for (const value of ['sto-747-all', 'netPressure', 'if97-1.0.0', 'legacy-2.7']) {
    expect(html).toContain(value);
  }
});

test('код и стили встроены в документ', () => {
  const html = output.find(file => file.fileName === 'PipeFlow.html').source;
  expect(html).toMatch(/<script\b[^>]*>\s*[^<\s]/i);
  expect(html).toMatch(/<style\b[^>]*>\s*[^<\s]/i);
  expect(html).not.toMatch(/<(?:script|img|link|iframe)\b[^>]*\b(?:src|href)\s*=\s*["'](?!data:)/i);
  // Граница слова отделяет CSS url(...) от браузерного метода createObjectURL(...).
  expect(html).not.toMatch(/@import\b|\burl\(\s*["']?(?!["']|data:|#)[^\s"')]/i);
});
