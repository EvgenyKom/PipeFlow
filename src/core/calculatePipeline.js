import { catalogVersion, getCatalogPipes } from '../data/catalog.js';
import velocities from '../data/velocities.json' with { type: 'json' };
import { waterSteamProperties } from '../thermo/waterSteam.js';
import { calculateVolumeFlow } from './flow.js';
import { selectPipe } from './pipeSelection.js';

// Для насыщенного пара действует отдельная проверка состояния (ENG-002).
const steamPurposes = new Set([
  'freshHigh', 'freshOther', 'super', 'hotReheat', 'coldReheat',
  'lowSteam', 'rou', 'extraction',
]);

function pipelineWarnings(purposeId, state, selection, manualPipeId) {
  const warnings = [];
  if (manualPipeId !== null && selection.selectionMode !== 'manual') {
    warnings.push({ code: 'MANUAL_PIPE_NOT_FOUND', field: 'manualPipeId', details: { manualPipeId } });
  }
  if (purposeId === 'saturated') {
    if (state.phase !== 'satSteam') warnings.push({ code: 'SATURATED_STEAM_REQUIRED', field: 'purposeId' });
  } else if (purposeId !== 'custom' && steamPurposes.has(purposeId) !== (state.region === 2)) {
    warnings.push({ code: 'PURPOSE_PHASE_MISMATCH', field: 'purposeId' });
  }
  if (state.phase === 'satLiquid') warnings.push({ code: 'SATURATED_LIQUID_FLASHING', field: 'state' });
  if (purposeId === 'drain') warnings.push({ code: 'GRAVITY_FLOW_NOT_CALCULATED', field: 'purposeId' });
  if (selection.selected && !selection.selected.velocityAccepted) {
    warnings.push({ code: 'MANUAL_VELOCITY_OUT_OF_RANGE', field: 'manualPipeId' });
  }
  return warnings;
}

// Один режим. Состояние в К и Па абс., расход в кг/с, пределы в м/с.
export function calculatePipeline({ state, massFlowKgS, velocityRange, purposeId, catalogId, manualPipeId = null }) {
  if (!velocities.purposes.some(p => p.id === purposeId)) {
    throw new RangeError('Неизвестное назначение трубопровода.');
  }
  if (manualPipeId !== null && (typeof manualPipeId !== 'string' || !manualPipeId)) {
    throw new TypeError('Требуется идентификатор трубы или null для автоподбора.');
  }

  const properties = waterSteamProperties(state);
  const volumeFlowM3S = calculateVolumeFlow(massFlowKgS, properties.specificVolumeM3Kg);
  const { minMS, maxMS } = velocityRange;
  const selection = selectPipe(getCatalogPipes(catalogId), volumeFlowM3S, { minMS, maxMS }, manualPipeId);

  return {
    methodVersion: 'legacy-2.7',
    catalogId,
    catalogVersion,
    purposeId,
    state: { mode: state.mode, ...properties },
    massFlowKgS,
    volumeFlowM3S,
    velocityRange: { minMS, maxMS },
    manualPipeId,
    ...selection,
    applicability: 'notVerified',
    warnings: pipelineWarnings(purposeId, properties, selection, manualPipeId),
  };
}
