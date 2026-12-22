import { beforeAll, expect, test } from 'vitest';
import { build } from 'vite';
import { referenceTables } from '../../src/data/stoReference.js';
import catalog from '../../src/data/catalogs/sto-747-2014.json' with { type: 'json' };

let output;

beforeAll(async () => {
  // Проверяем рабочую конфигурацию без перезаписи dist.
  const bundle = await build({ logLevel: 'silent', build: { write: false } });
  output = bundle.output;
});

test('сборка содержит только PipeFlow.html', () => {
  expect(output.map(file => file.fileName)).toEqual(['PipeFlow.html']);
});

test('Справка содержит текст СТО без встроенных сканов', () => {
  const html = output[0].source;
  expect(html).not.toContain('data:image/jpeg;base64,');
  for (const data of Object.values(referenceTables)) {
    expect(html).toContain(data.after.at(-1).slice(0, 7));
  }
});

test.each(catalog.tables)('Справка · таблица $number · геометрия и объединённые ячейки', ({ number, rows }) => {
  const data = referenceTables[number];
  const sizes = [];
  for (const [, diameter, wall, inner] of data.rows) {
    sizes.push([diameter, wall]);
    expect(diameter - 2 * wall).toBe(inner);
    const alt = data.alternatives?.[diameter];
    if (alt) {
      sizes.push([diameter, alt[0]]);
      expect(diameter - 2 * alt[0]).toBe(alt[1]);
    }
  }
  expect(sizes).toEqual(rows);
  for (const groups of [data.steel, data.supply]) {
    expect(groups.reduce((sum, [span]) => sum + span, 0)).toBe(data.rows.length);
  }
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

test('Контурные значки масштабируются в пределах сетки 24 × 24', () => {
  const icons = output[0].source.match(/<svg class="icon"[^>]*>/g);
  expect(icons.length).toBeGreaterThan(0);
  for (const tag of icons) {
    expect(tag).toContain('viewBox="0 0 24 24"');
    expect(tag).toContain('aria-hidden="true"');
  }
});

test('инструкция и все снимки встроены в HTML, индикатор режима запуска убран', () => {
  const html = output[0].source;
  expect(html).toContain('id="guide"');
  expect(html).toContain('id="guideDialog"');
  expect(html.match(/data:image\/webp;base64,/g)).toHaveLength(11);
  expect(html).not.toContain('id="launch"');
  expect(html).not.toContain('Автономный режим');
});
