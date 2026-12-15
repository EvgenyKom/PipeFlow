import catalog from './catalogs/sto-747-2014.json' with { type: 'json' };

export const catalogVersion = catalog.version;

// Порядок первого появления, как в catalogPipes версии 2.7.
// Подбор и перевод в СИ выполняются за пределами справочника.
export function getCatalogPipes(catalogId) {
  const tables = catalogId === catalog.id
    ? catalog.tables
    : catalog.tables.filter(table => table.id === catalogId);
  if (!tables.length) throw new RangeError('Неизвестный набор типоразмеров труб.');

  const pipes = new Map();
  for (const table of tables) {
    for (const [outerDiameterMm, wallThicknessMm] of table.rows) {
      const key = outerDiameterMm + 'x' + wallThicknessMm;
      if (!pipes.has(key)) {
        pipes.set(key, { outerDiameterMm, wallThicknessMm, tableNumbers: [] });
      }
      pipes.get(key).tableNumbers.push(table.number);
    }
  }
  return [...pipes.values()];
}
