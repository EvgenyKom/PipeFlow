import { parseNumber } from './fields.js';
import { snapshot } from './workspace.js';

function close(a, b) {
  return a === b || (Number.isFinite(a) && Number.isFinite(b)
    && Math.abs(a - b) <= Math.max(1e-12, Math.abs(b) * 1e-10));
}

const phases = {
  liquid: 'Вода, жидкая фаза', vapor: 'Пар, газовая фаза',
  supercritical: 'Сверхкритическая среда, область 2',
  satLiquid: 'Насыщенная вода', satSteam: 'Насыщенный пар',
};

export function priorValues(summary) {
  if (!summary.legacy) return summary;
  const old = summary.legacy;
  return {
    temperatureC: old.temperature, flowTH: old.flow, pipeId: old.size?.join('x') ?? null,
    phase: old.phase, velocityMS: old.velocity, velocityAccepted: old.pass, warnings: [],
  };
}

export function differences(line, result) {
  const old = priorValues(line.summary);
  const next = snapshot(result);
  const changes = [];
  if (old.modes?.length !== result.modes?.length) changes.push('число режимов');
  else result.modes?.forEach((mode, index) => {
    const diff = differences({ ...line, summary: old.modes[index] }, mode);
    if (!mode.primary && diff.length) changes.push(mode.label + ' — ' + diff.join(', '));
  });
  if (old.ckti?.regimeId !== next.ckti?.regimeId) changes.push('режим ЦКТИ');
  if (old.ckti?.variantId !== next.ckti?.variantId || old.ckti?.steel !== next.ckti?.steel) changes.push('исполнение');
  if (old.pipeId !== next.pipeId) changes.push('размер');
  if (!close(old.velocityMS, next.velocityMS)) changes.push('скорость');
  if (old.velocityAccepted !== next.velocityAccepted) changes.push('соответствие скорости');
  if (!close(old.temperatureC, next.temperatureC)) changes.push('температура');
  if (!close(old.flowTH, next.flowTH)) changes.push('расход');
  const legacy = line.summary.legacy;
  if (legacy) {
    const input = line.calculation.original.inputs;
    if (old.phase !== phases[next.phase]) changes.push('состояние среды');
    if ((legacy.unit !== undefined && legacy.unit !== input.unit)
      || (legacy.pressure !== undefined && !close(parseNumber(legacy.pressure), parseNumber(input.pressure)))) {
      changes.push('давление');
    }
  } else {
    if (old.phase !== next.phase) changes.push('состояние среды');
    if (!close(old.pressureAbsPa, next.pressureAbsPa)) changes.push('давление');
    if (old.warnings.join() !== next.warnings.join()) changes.push('предупреждения');
    if ((old.stoVersion && old.stoVersion !== next.stoVersion) || ['methodVersion', 'thermoVersion', 'catalogVersion', 'apiVersion'].some(key => old[key] !== next[key])) {
      changes.push('версии');
    }
  }
  return changes;
}
