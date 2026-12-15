// Стенд только для зафиксированного «Контура» 2.7. Файлы пользователя не открывает.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../legacy/index.html', import.meta.url));
export const sha256 = createHash('sha256').update(html).digest('hex');
assert.equal(sha256, '343bb141865d452ef88d64ea0deccc5b97f70d1c984b1b163cea03a3447f2b9a',
  'Исходный HTML отличается от обследованной версии. Выполнение остановлено.');
const lines = html.toString('utf8').split(/\r?\n/);
const markup = lines.slice(15, 57).join('\n');
const source = lines.slice(60, 188).join('\n');

// Справку читаем только при сверке данных. В результаты не входят сканы СТО.
export function readVelocityReferences() {
  const json = lines[58].trim().slice('const REFERENCE_DATA='.length, -1);
  const { speedStation, speedHeating } = JSON.parse(json);
  return { speedStation, speedHeating };
}

export function createLegacy() {
  const fields = new Map();
  for (const [, id, body] of markup.matchAll(/<select id="(\w+)"[^>]*>(.*?)<\/select>/gs)) {
    const options = Array.from(body.matchAll(/<option value="([^"]+)">([^<]+)/g),
      ([, value, textContent]) => ({ value, textContent }));
    fields.set(id, { tagName: 'SELECT', options, addEventListener() {},
      replaceChildren(...items) { this.options = items; } });
  }
  function field(id) {
    if (!fields.has(id)) fields.set(id, {
      value: '', classList: { add() {}, remove() {} },
      addEventListener() {}, replaceChildren() {}
    });
    return fields.get(id);
  }
  const document = {
    getElementById: field, createElement: () => ({}), addEventListener() {},
    querySelector(selector) {
      const id = selector.match(/"([^"]+)"/)[1];
      const label = markup.split('for="' + id + '">')[1].split('<')[0];
      return { textContent: label };
    }
  };
  // Изолируем отрисовку, таймеры, подтверждения и запись файлов.
  const legacy = runInNewContext(source + `
    renderRows = () => {};
    toast = () => {};
    let csvText;
    download = text => { csvText = text; };
    ({
      defaults, properties, psat, tsat, convertPressure, pipeRows, catalogPipes, nearestSizes,
      validateProject, validatedEntry, validateProjectFile, getProject, allowDiscard,
      importProjects, tables: DATA.stoTables, region1: DATA.region1, region2: DATA.region2,
      purposes: PURPOSES, legacyCatalogs: DATA.catalogs, pipes: DATA.pipes,
      backupAtLimit() {
        projects = [blankProject()];
        return { application: 'kontur-workspace', version: 3,
          projects: Array.from({length: 100}, () => blankProject()) };
      },
      csv() { $('csv').onclick(); return csvText; },
      run(project) {
        applyProject(project);
        return result;
      }
    })`, { document, window: { addEventListener() {} }, confirm: () => false });
  return { ...legacy, field };
}

export function observe(legacy, project) {
  const result = legacy.run(project);
  if (!result) return { error: legacy.field('error').textContent };
  const key = row => row ? row.d + 'x' + row.s : null;
  const { rows, best, proposed } = result;
  return {
    temperatureK: result.T, pressureAbsMPa: result.P, region: result.region, phase: result.phase,
    specificVolumeM3Kg: result.v, densityKgM3: result.rho, volumeFlowM3H: result.q,
    geometrySha256: createHash('sha256').update(JSON.stringify(rows.map(key))).digest('hex'),
    velocitiesMS: rows.map(row => row.w), accepted: rows.filter(row => row.pass).map(key),
    proposed: key(proposed), selected: key(best), manual: result.manual,
    selectedInnerMm: best?.di ?? null, selectedVelocityMS: best?.w ?? null,
    selectedMargin: best?.margin ?? null, nearest: [...legacy.nearestSizes(rows)],
    selectionText: legacy.field('selectionInfo').textContent,
    stateText: legacy.field('stateInfo').textContent
  };
}
