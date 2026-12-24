import { activeLine, projectTemplate, snapshot } from '../projects/workspace.js';
import { parseNumber } from '../projects/fields.js';
import { differences } from '../projects/comparison.js';
import { calculateModes } from './operatingModes.js';
import { describe } from './diagnostics.js';

export function differs(calculation, atmosphere) {
  return parseNumber(calculation.values.atm) !== parseNumber(atmosphere.value);
}

async function calculate(calculation, adapter) {
  const { values, manualPipeId } = calculation;
  const result = await calculateModes(adapter, calculation);
  const prefix = 'Трубопровод «' + values.name + '». ';
  if (!result.ok) throw new Error(prefix + describe(result.errors[0]));
  if (result.sto.blocked || result.sto.override || result.modeBlocked) {
    throw new Error(prefix + 'Требуется отдельная проверка ограничений СТО. Групповой пересчёт отменён.');
  }
  if ((manualPipeId && result.selected?.pipeId !== manualPipeId)
      || (calculation.manualVariantId && result.selected?.variantId !== calculation.manualVariantId)) {
    throw new Error(prefix + 'Не удалось сохранить ручной выбор размера.');
  }
  return result;
}

// До подтверждения пользователя меняется только копия проекта.
export async function prepareAtmosphere(project, atmosphere, adapter) {
  const updated = structuredClone(project);
  updated.atmosphere = atmosphere;
  const changes = [];
  let archives = 0;
  let count = 0;
  if (!activeLine(updated)?.summary.legacy) {
    if (differs(updated.draft, atmosphere)) delete updated.draft.referenceSummary;
    updated.draft = projectTemplate(updated, updated.draft);
  }
  for (const line of updated.pipelines) {
    if (line.summary.legacy) {
      archives++;
      continue;
    }
    const previous = line.calculation;
    line.calculation = projectTemplate(updated, previous);
    if (!differs(previous, atmosphere)) continue;
    const before = await calculate(previous, adapter);
    if (differences({ ...line, calculation: previous }, before).length) {
      throw new Error('Трубопровод «' + previous.values.name + '». Сводка отличается от пересчёта. Проверьте трубопровод отдельно.');
    }
    const result = await calculate(line.calculation, adapter);
    const next = snapshot(result);
    const old = line.summary;
    const details = [];
    if (old.pipeId !== next.pipeId) details.push((old.pipeId ?? '—') + ' → ' + (next.pipeId ?? '—'));
    if (old.ckti?.regimeId !== next.ckti?.regimeId) details.push('изменится режим ЦКТИ');
    if (old.ckti?.steel !== next.ckti?.steel) details.push('изменится сталь');
    if (old.phase !== next.phase) details.push('изменится фаза');
    if (!next.velocityAccepted) details.push('нет подтверждения по скорости');
    if (next.warnings.length) details.push(...result.warnings.map(describe));
    for (const [i, mode] of (result.modes ?? []).entries()) {
      if (mode.primary) continue;
      if (mode.state.phase !== old.modes[i].phase) details.push(mode.label + ' — изменится фаза');
      if (!mode.selected?.velocityAccepted) details.push(mode.label + ' — нет подтверждения по скорости');
      for (const warning of mode.warnings) details.push(mode.label + ' — ' + describe(warning));
    }
    const label = [previous.values.pipeSystem, previous.values.name].filter(Boolean).join(' / ');
    if (details.length) changes.push(label + ' — ' + details.join(', '));
    line.summary = next;
    line.updatedAt = new Date().toISOString();
    count++;
  }
  return { updated, count, archives, changes };
}
