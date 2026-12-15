import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { getCatalogPipes } from '../../src/data/catalog.js';
import catalog from '../../src/data/catalogs/sto-747-2014.json';
import { cases } from '../fixtures/legacy/cases.json';

test.each([catalog, ...catalog.tables])('CAT-009 · геометрия $legacyKey совпадает со снимком 2.7', option => {
  const snapshot = cases.find(row => row.input.inputs.catalog === option.legacyKey && row.expected.geometrySha256);
  // Снимки содержат ключи после сортировки строк по диаметру и стенке.
  const keys = getCatalogPipes(option.id)
    .sort((a, b) => a.outerDiameterMm - b.outerDiameterMm || a.wallThicknessMm - b.wallThicknessMm)
    .map(pipe => pipe.outerDiameterMm + 'x' + pipe.wallThicknessMm);
  const digest = createHash('sha256').update(JSON.stringify(keys)).digest('hex');
  expect(digest).toBe(snapshot.expected.geometrySha256);
});
