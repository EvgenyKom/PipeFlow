import { beforeAll, expect, test } from 'vitest';
import { build } from 'vite';

let output;

beforeAll(async () => {
  // Проверяем рабочую конфигурацию без перезаписи dist.
  const bundle = await build({ logLevel: 'silent', build: { write: false } });
  output = bundle.output;
});

test('сборка содержит только PipeFlow.html', () => {
  expect(output.map(file => file.fileName)).toEqual(['PipeFlow.html']);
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
