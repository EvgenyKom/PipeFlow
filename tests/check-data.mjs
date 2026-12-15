// Строгое сравнение с локальным «Контуром» 2.7 после проверки его SHA-256.
import assert from 'node:assert/strict';
import { createLegacy, readVelocityReferences, sha256 } from './legacy-harness.mjs';
import { getCatalogPipes } from '../src/data/catalog.js';
import catalog from '../src/data/catalogs/sto-747-2014.json' with { type: 'json' };
import historical from '../src/data/catalogs/legacy-v1.json' with { type: 'json' };
import velocities from '../src/data/velocities.json' with { type: 'json' };
import registry from '../src/data/sources.json' with { type: 'json' };

const legacy = createLegacy();
assert.equal(registry.baseline.sha256, sha256);
assert.deepEqual(
  Object.fromEntries(catalog.tables.map(t => [t.number, t.rows])),
  structuredClone(legacy.tables),
);
const options = [catalog, ...catalog.tables];
assert.deepEqual(options.map(o => ({ value: o.legacyKey, textContent: o.label })), legacy.field('catalog').options);
for (const option of options) {
  const actual = getCatalogPipes(option.id).map(pipe => ({
    d: pipe.outerDiameterMm,
    s: pipe.wallThicknessMm,
    standards: pipe.tableNumbers.map(number => 'СТО, табл. ' + number),
  }));
  assert.deepEqual(actual, structuredClone(legacy.catalogPipes(option.legacyKey)), option.id);
}
console.log('Совпали исходные таблицы, названия, порядок и принадлежность размеров во всех шести вариантах.');

assert.deepEqual(historical.sets.map(set => set.rows), structuredClone(legacy.legacyCatalogs));
assert.deepEqual(historical.sets[0].rows, structuredClone(legacy.pipes));
console.log('Совпали оба исторических набора. DATA.pipes дублирует набор 0.');

const purposes = velocities.purposes.map(p => [p.id, p.label, p.minMS, p.maxMS, p.hint]);
assert.deepEqual(purposes, structuredClone(legacy.purposes));
const references = readVelocityReferences();
for (const [sourceId, reference] of Object.entries(references)) {
  const source = registry.sources[sourceId];
  assert.equal(reference.title, source.title);
  for (const part of [source.workbook, source.sheet, source.sheetRows]) {
    assert.ok(reference.source.includes(part), part);
  }
  if (source.table) assert.ok(reference.source.includes(source.table));
  if (source.page) assert.ok(reference.source.includes(String(source.page)));
}
let checked = 0;
for (const p of velocities.purposes) {
  if (p.id === 'custom') continue;
  const row = references[p.sourceId].rows[p.referenceRow - 1];
  assert.ok(row?.speed, p.id);
  const range = row.speed.replaceAll(',', '.').split('-').map(Number);
  assert.deepEqual(range, [p.minMS, p.maxMS], p.id);
  checked++;
}
assert.equal(checked, 21);
console.log('Совпали 22 назначения. Сверено диапазонов со встроенной справкой:', checked);
