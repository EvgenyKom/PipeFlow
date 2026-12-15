// Только чтение. Ожидаемые значения при проверке не обновляются.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLegacy, observe, sha256 } from './legacy-harness.mjs';

function fixture(name) {
  return JSON.parse(readFileSync(new URL('./fixtures/' + name + '.json', import.meta.url), 'utf8'));
}

function close(actual, expected, tolerance = 1e-12) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    'Получено ' + actual + ', ожидалось ' + expected + ' ± ' + tolerance);
}

const l = createLegacy();
const base = fixture('legacy/cases');
assert.equal(base.sha256, sha256);
console.log('SHA-256 Legacy совпадает:', sha256);

const ref = fixture('if97/reference');
assert.deepEqual([ref.volume.length, ref.saturationPressure.length, ref.saturationTemperature.length], [6, 3, 3]);
const deviations = [];
function checkReference(actual, expected, tolerance = expected * 1e-8) {
  close(actual, expected, tolerance);
  deviations.push(Math.abs(actual / expected - 1));
}
for (const row of ref.volume) {
  const state = l.properties(row.temperatureK - 273.15, row.pressureAbsMPa);
  assert.equal(state.region, row.region);
  checkReference(state.v, row.expectedM3Kg);
}
for (const row of ref.saturationPressure) checkReference(l.psat(row.temperatureK), row.expectedMPa);
for (const row of ref.saturationTemperature) checkReference(l.tsat(row.pressureAbsMPa), row.expectedK, 1e-5);
console.log('IAPWS: 12 точек, максимальное относительное отклонение', Math.max(...deviations));

const { pressure, flow } = fixture('calculations/analytical');
for (const p of pressure) close(l.convertPressure(p.value, p.unit) * 1e6, p.expectedPa, 1e-9);
close(flow.massFlowTH / 3.6 * flow.specificVolumeM3Kg, flow.expectedVolumeFlowM3S);
const w = flow.expectedVelocityMS;
for (const [lo, hi, pass] of [[w, 2, true], [1, w, true], [w, w, true], [1, 1.2, false], [1.3, 2, false]]) {
  const [row] = l.pipeRows([{d: flow.outerMm, s: flow.wallMm}], flow.massFlowTH, flow.specificVolumeM3Kg, lo, hi);
  assert.equal(row.di, flow.expectedInnerMm);
  close(row.w, w);
  assert.equal(row.pass, pass);
}
assert.deepEqual(Object.values(l.tables).map(rows => rows.length), [20, 17, 17, 15, 8]);
assert.equal(l.catalogPipes('all').length, 44);
assert.ok(l.catalogPipes('all').every(({ d, s }) => d > 2 * s && s > 0));
console.log('Давление: 4 единицы. Скорость: 5 диапазонов. Геометрия: 77 строк, 44 пары.');

assert.equal(base.cases.length, 17);
for (const [i, test] of base.cases.entries()) {
  assert.equal(test.id, 'LEGACY-' + String(i + 1).padStart(3, '0'));
  const actual = observe(l, l.validateProject(test.input));
  // Числа сравниваем с допуском, остальные свойства и порядок строк — точно.
  function compare(value, expected, path) {
    if (typeof expected === 'number') {
      close(value, expected, Math.max(1e-12, Math.abs(expected) * 1e-10));
    } else if (expected && typeof expected === 'object') {
      assert.equal(Array.isArray(value), Array.isArray(expected), path);
      assert.deepEqual(Object.keys(value).sort(), Object.keys(expected).sort(), path);
      for (const key of Object.keys(expected)) compare(value[key], expected[key], path + '.' + key);
    } else assert.equal(value, expected, path);
  }
  compare(actual, test.expected, test.id);
  if (actual.error) assert.ok(l.field('csv').disabled && l.field('savePipe').disabled && l.field('print').disabled);
}
assert.equal(base.cases[0].expected.selected, '426x9');
close(base.cases[0].expected.pressureAbsMPa, 0.493591);
console.log('Legacy: 17 сценариев совпали, включая ошибки ввода.');

const old = fixture('projects/calculation-v1');
const current = fixture('projects/calculation-v2');
const library = fixture('projects/library-v2');
const project = fixture('projects/project-v3');
const workspace = fixture('projects/workspace-v3');
assert.deepEqual([old.version, current.version, library.version, project.version, workspace.version], [1, 2, 2, 3, 3]);
assert.deepEqual([library.application, project.application, workspace.application],
  ['kontur-library', 'kontur-project', 'kontur-workspace']);
assert.deepEqual(workspace.projects, [project.project]);
assert.equal(workspace.activeProjectId, project.project.id);
assert.deepEqual(library.pipelines, project.project.pipelines);
assert.deepEqual(library.pipelines[0].project, current);
assert.equal(l.validateProjectFile(project.project).draft.inputs.mode, 'satSteam');
const entry = l.validatedEntry(library.pipelines[0]);
close(l.run(entry.project).best.w, entry.summary.velocity);
const migrated = l.validateProject(old);
assert.equal(migrated.version, 2);
close(l.run(migrated).P, 0.493591);
console.log('Проверены 5 синтетических файлов и преобразование абсолютного давления v1.');

// Здесь фиксируем дефекты исходника. Для новой реализации нужны отдельные критерии.
function defect(id, test) {
  test();
  console.log('Воспроизведено', id);
}
defect('ENG-001', () => {
  assert.ok(migrated.custom.some(([d,s]) => d === 377 && s === 50));
  assert.equal(migrated.manualChoice, '377x50');
  assert.equal(observe(l, migrated).selected, '426x9');
  assert.equal(l.getProject().manualChoice, null);
});
function changed(fields) {
  return { ...current, manualChoice: null, inputs: { ...current.inputs, ...fields } };
}
defect('ENG-002', () => {
  const result = observe(l, changed({purpose:'saturated', temp:'300', vmin:'20', vmax:'40'}));
  assert.equal(result.region, 2);
  assert.ok(result.stateText.trim().endsWith('м³/кг.'));
});
defect('ENG-003', () => {
  assert.equal(l.run(changed({flow:'1e308'})).q, Infinity);
  assert.equal(l.field('csv').disabled, false);
});
defect('DATA-001', () => {
  assert.equal(l.run(changed({flow:'0'.repeat(151) + '1'})).G, 1);
  assert.throws(() => l.validateProject(l.getProject()), /Некорректное поле flow/);
});
defect('DATA-002', () => {
  assert.equal(l.run(changed({flow:'0'})), null);
  assert.equal(l.allowDiscard(), true);
});
defect('DATA-003', () => {
  const backup = l.backupAtLimit();
  assert.throws(() => l.importProjects(backup), /Допускается до 100 проектов/);
});
defect('DATA-004', () => {
  const stale = structuredClone(library.pipelines[0]);
  stale.summary.velocity = 123;
  assert.equal(l.validatedEntry(stale).summary.velocity, 123);
  assert.notEqual(l.run(stale.project).best.w, 123);
});
defect('REPORT-001', () => {
  assert.equal(l.run(base.cases[6].input).best.pass, false);
  const csv = l.csv();
  assert.match(csv, /Выбран вручную/);
  assert.doesNotMatch(csv, /вне диапазона/);
});
