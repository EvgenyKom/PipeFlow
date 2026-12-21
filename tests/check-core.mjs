// Сравнение полного расчёта с функциями идентифицированного образца 2.7.
import assert from 'node:assert/strict';
import { createLegacy } from './legacy-harness.mjs';
import { coreInput } from './helpers/core-input.js';
import { calculatePipeline } from '../src/core/calculatePipeline.js';
import snapshots from './fixtures/legacy/cases.json' with { type: 'json' };

const { cases } = snapshots;
const legacy = createLegacy();
const key = row => row ? row.d + 'x' + row.s : null;
const counts = { calculations: 0, rows: 0, maxVelocityDifference: 0 };
let refinedWarnings = 0;
let superheatedWarnings = 0;

function close(value, expected, label) {
  assert.ok(Math.abs(value - expected) <= Math.max(1e-12, Math.abs(expected) * 1e-10),
    label + ' — получено ' + value + ', ожидалось ' + expected);
}

function compare(project) {
  const request = coreInput(project);
  const label = JSON.stringify(request);
  const expected = legacy.run(project);
  assert.ok(expected, label);
  const actual = calculatePipeline(request);
  assert.equal(actual.state.region, expected.region, label);
  close(actual.volumeFlowM3S, expected.q / 3600, label);
  assert.equal(actual.rows.length, expected.rows.length, label);
  for (const [i, row] of actual.rows.entries()) {
    const other = expected.rows[i];
    assert.equal(row.pipeId, key(other), label);
    assert.equal(row.velocityAccepted, other.pass, label);
    close(row.innerDiameterM, other.di / 1000, label);
    close(row.velocityMS, other.w, label);
    close(row.velocityMargin, other.margin, label);
    counts.maxVelocityDifference = Math.max(counts.maxVelocityDifference, Math.abs(row.velocityMS - other.w));
  }
  assert.equal(actual.proposed?.pipeId ?? null, key(expected.proposed), label);
  assert.equal(actual.selected?.pipeId ?? null, key(expected.best), label);
  assert.equal(actual.selectionMode === 'manual', expected.manual, label);
  assert.deepEqual(actual.nearestPipeIds, [...legacy.nearestSizes(expected.rows)], label);

  const stateText = legacy.field('stateInfo').textContent;
  const warnings = [];
  if (project.manualChoice && !expected.manual) warnings.push('MANUAL_PIPE_NOT_FOUND');
  if (request.purposeId === 'saturated' && expected.region === 1) {
    // ENG-002. Для воды общая диагностика 2.7 заменена конкретной.
    assert.ok(stateText.includes('фаза не совпадают'), label);
    warnings.push('SATURATED_STEAM_REQUIRED');
    refinedWarnings++;
  } else if (stateText.includes('фаза не совпадают')) warnings.push('PURPOSE_PHASE_MISMATCH');
  // В 0.2 насыщенный пар при назначении для перегретого требует предупреждения.
  if (request.purposeId === 'super' && request.state.mode === 'satSteam') {
    warnings.push('SUPERHEATED_STEAM_REQUIRED');
    superheatedWarnings++;
  }
  if (stateText.includes('может вскипать')) warnings.push('SATURATED_LIQUID_FLASHING');
  if (stateText.includes('Самотёк')) warnings.push('GRAVITY_FLOW_NOT_CALCULATED');
  if (stateText.includes('не проходит проверку')) warnings.push('MANUAL_VELOCITY_OUT_OF_RANGE');
  assert.deepEqual(actual.warnings.map(w => w.code), warnings, label);
  counts.calculations++;
  counts.rows += actual.rows.length;
}

for (const { input, expected } of cases) {
  if (!expected.error) compare(input);
}

// Два состояния, все варианты каталога, все назначения и ручной выбор каждой пары.
for (const example of [cases[0].input, cases[2].input]) {
  for (const { value: catalog } of legacy.field('catalog').options) {
    const inputs = { ...example.inputs, catalog };
    for (const [purpose, , min, max] of legacy.purposes) {
      compare({ ...example, inputs: { ...inputs, purpose, vmin: String(min), vmax: String(max) } });
    }
    for (const row of legacy.catalogPipes(catalog)) {
      compare({ ...example, inputs, manualChoice: key(row) });
    }
    compare({ ...example, inputs, manualChoice: '377x50' });
  }
}

// Равные пределы прямо на скорости каждой трубы исходного примера.
const example = cases[0].input;
for (const { w } of legacy.run(example).rows) {
  compare({ ...example, inputs: { ...example.inputs, vmin: String(w), vmax: String(w) } });
}
assert.equal(refinedWarnings, 6);
assert.equal(superheatedWarnings, 6);
console.log('Совпали численные результаты с Legacy 2.7', counts);
console.log('ENG-002 · уточнено предупреждений для воды:', refinedWarnings);
