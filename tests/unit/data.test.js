import { expect, test } from 'vitest';
import { getCatalogPipes } from '../../src/data/catalog.js';
import catalog from '../../src/data/catalogs/sto-747-2014.json';
import historical from '../../src/data/catalogs/legacy-v1.json';
import velocities from '../../src/data/velocities.json';
import { sources } from '../../src/data/sources.json';

function checkGeometry(rows) {
  expect(new Set(rows.map(pair => pair.join('x'))).size).toBe(rows.length);
  for (const pair of rows) {
    expect(pair).toHaveLength(2);
    const [outer, wall] = pair;
    expect(pair.every(Number.isFinite)).toBe(true);
    expect(wall).toBeGreaterThan(0);
    expect(outer).toBeGreaterThan(2 * wall);
  }
}

test('CAT-001 · таблицы и количество исходных строк', () => {
  expect(catalog.columns).toEqual(['outerDiameterMm', 'wallThicknessMm']);
  expect(catalog.tables.map(t => [t.number, t.rows.length])).toEqual([
    [1, 20], [2, 17], [3, 17], [6, 15], [7, 8],
  ]);
  expect(catalog.tables.map(t => t.number)).toEqual(sources[catalog.sourceId].tables);
  expect(sources[catalog.sourceId].unit).toBe('mm');
  const options = [catalog, ...catalog.tables];
  expect(new Set(options.map(o => o.id)).size).toBe(6);
  expect(new Set(options.map(o => o.legacyKey)).size).toBe(6);
});

test.each(catalog.tables)('CAT-002 · геометрия и выбор одной таблицы $number', table => {
  checkGeometry(table.rows);
  expect(getCatalogPipes(table.id)).toEqual(table.rows.map(([outerDiameterMm, wallThicknessMm]) =>
    ({ outerDiameterMm, wallThicknessMm, tableNumbers: [table.number] })));
});

test('CAT-003 · объединение сохраняет все принадлежности и альтернативные стенки', () => {
  const all = getCatalogPipes(catalog.id);
  expect(all).toHaveLength(44);
  checkGeometry(all.map(p => [p.outerDiameterMm, p.wallThicknessMm]));
  expect(all.flatMap(p => p.tableNumbers)).toHaveLength(77);
  for (const pipe of all) {
    const matches = catalog.tables.filter(t => t.rows.some(([d, s]) =>
      d === pipe.outerDiameterMm && s === pipe.wallThicknessMm));
    expect(pipe.tableNumbers).toEqual(matches.map(t => t.number));
    expect(pipe.tableNumbers.length).toBeGreaterThan(0);
  }
  expect(all.filter(p => p.outerDiameterMm === 89).map(p => p.wallThicknessMm).sort()).toEqual([3, 3.5, 4]);
});

test('CAT-004 · изменения результата не затрагивают следующие вызовы', () => {
  const pipes = getCatalogPipes(catalog.id);
  pipes[0].outerDiameterMm = 0;
  pipes[0].tableNumbers.length = 0;
  expect(getCatalogPipes(catalog.id)[0]).toEqual({
    outerDiameterMm: 14, wallThicknessMm: 2, tableNumbers: [1, 2, 3],
  });
});

test('CAT-005 · исторические и неизвестные ключи не подменяются общим каталогом', () => {
  for (const key of ['0', '1', 'sto-747-t4', 'sto-747-t5', 'sto-747-t8', '', null, undefined]) {
    expect(() => getCatalogPipes(key)).toThrow(RangeError);
  }
});

test('CAT-006 · исторические размеры изолированы от действующего сортамента', () => {
  expect(historical.usage).toBe('migrationOnly');
  expect(historical.columns).toEqual(catalog.columns);
  expect(historical.sets.map(set => set.legacyKey)).toEqual(['0', '1']);
  expect(sources[historical.sourceId].unit).toBe('mm');
  const active = getCatalogPipes(catalog.id);
  for (const { rows } of historical.sets) {
    checkGeometry(rows);
    expect(rows).toHaveLength(28);
    const missing = rows.filter(([d, s]) => !active.some(p => p.outerDiameterMm === d && p.wallThicknessMm === s));
    expect(missing).toEqual([[377, 50], [273, 16], [325, 28]]);
  }
});

test('CAT-007 · назначения, диапазоны и пользовательская настройка', () => {
  const { purposes, unit } = velocities;
  expect(unit).toBe('m/s');
  expect(purposes).toHaveLength(22);
  expect(new Set(purposes.map(p => p.id)).size).toBe(22);
  for (const p of purposes) {
    expect(p.label.trim()).not.toBe('');
    expect(p.hint.trim()).not.toBe('');
    expect([p.minMS, p.maxMS].every(Number.isFinite)).toBe(true);
    expect(p.minMS).toBeGreaterThan(0);
    expect(p.maxMS).toBeGreaterThanOrEqual(p.minMS);
    if (p.id === 'custom') {
      expect(p).toMatchObject({ kind: 'userDefined', sourceId: null, referenceRow: null });
    } else {
      expect(p.kind).toBe('recommendation');
      expect(sources[p.sourceId].unit).toBe(unit);
      expect(Number.isInteger(p.referenceRow) && p.referenceRow > 0).toBe(true);
    }
  }
  expect(purposes.filter(p => p.sourceId === 'speedStation')).toHaveLength(9);
  expect(purposes.filter(p => p.sourceId === 'speedHeating')).toHaveLength(12);
});

test('CAT-008 · ограничения и статус проверки источников указаны явно', () => {
  for (const source of Object.values(sources)) {
    expect(source.scope.trim()).not.toBe('');
    expect(source.limitations.trim()).not.toBe('');
    expect(source.redistribution).toBe('unconfirmed');
  }
  expect(sources.speedStation.verification).toBe('primarySourceUnknown');
  expect(sources.legacyV1.verification).toBe('primarySourceUnknown');
  expect(sources.speedHeating.verification).toBe('originalNotChecked');
  expect(sources.sto747.verification).toBe('originalNotChecked');
});
