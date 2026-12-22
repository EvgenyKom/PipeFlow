import { catalogVersion, getCatalogPipes } from '../data/catalog.js';
import velocities from '../data/velocities.json' with { type: 'json' };
import { waterSteamProperties } from '../thermo/waterSteam.js';
import { calculateVolumeFlow } from './flow.js';
import { selectionIndicators } from './selectionIndicators.js';
import { selectPipe } from './pipeSelection.js';
import { ckti, cktiAuto, isCkti } from '../data/ckti.js';
import { resolveCkti, selectCkti } from './cktiSelection.js';
import { checkCatalog, generalLimits } from './stoLimits.js';

// Для насыщенного пара действует отдельная проверка состояния (ENG-002).
const steamPurposes = new Set([
  'freshHigh', 'freshOther', 'super', 'hotReheat', 'coldReheat',
  'lowSteam', 'rou', 'extraction',
]);

function pipelineWarnings(purposeId, state, selection, manualPipeId) {
  const warnings = [];
  if (manualPipeId !== null && selection.selectionMode === 'automatic') {
    warnings.push({ code: 'MANUAL_PIPE_NOT_FOUND', field: 'manualPipeId', details: { manualPipeId } });
  }
  if (purposeId === 'saturated') {
    if (state.phase !== 'satSteam') warnings.push({ code: 'SATURATED_STEAM_REQUIRED', field: 'purposeId' });
  } else if (purposeId === 'super' && state.phase === 'satSteam') {
    warnings.push({ code: 'SUPERHEATED_STEAM_REQUIRED', field: 'purposeId' });
  } else if (steamPurposes.has(purposeId) && state.phase === 'supercritical') {
    warnings.push({ code: 'SUPERCRITICAL_STEAM_PURPOSE', field: 'purposeId' });
  } else if (purposeId !== 'custom' && steamPurposes.has(purposeId) !== (state.region === 2)) {
    warnings.push({ code: 'PURPOSE_PHASE_MISMATCH', field: 'purposeId' });
  }
  if (state.phase === 'satLiquid') warnings.push({ code: 'SATURATED_LIQUID_FLASHING', field: 'state' });
  if (purposeId === 'drain') warnings.push({ code: 'GRAVITY_FLOW_NOT_CALCULATED', field: 'purposeId' });
  if (selection.selected && !selection.selected.velocityAccepted) {
    warnings.push({ code: 'MANUAL_VELOCITY_OUT_OF_RANGE', field: selection.selected.variantId ? 'manualVariantId' : 'manualPipeId' });
  }
  return warnings;
}

// Один режим. Состояние в К и Па абс., расход в кг/с, пределы в м/с.
export function calculatePipeline({ state, massFlowKgS, velocityRange, purposeId, catalogId, manualPipeId = null, manualVariantId = null, stoCheck }) {
  if (!velocities.purposes.some(p => p.id === purposeId)) {
    throw new RangeError('Неизвестное назначение трубопровода.');
  }
  if (manualPipeId !== null && (typeof manualPipeId !== 'string' || !manualPipeId)) {
    throw new TypeError('Требуется идентификатор трубы или null для автоподбора.');
  }

  const properties = waterSteamProperties(state);
  const volumeFlowM3S = calculateVolumeFlow(massFlowKgS, properties.specificVolumeM3Kg);
  const { minMS, maxMS } = velocityRange;
  const high = isCkti(catalogId);
  const pipes = high ? [] : getCatalogPipes(catalogId);
  // Запросы API 0.1 содержат только абсолютное давление. Избыточное не угадываем.
  const checked = high ? selectCkti(properties, stoCheck.pressureGaugePa, catalogId, manualVariantId, volumeFlowM3S, velocityRange)
    : stoCheck && checkCatalog(pipes, properties.temperatureK, stoCheck, manualPipeId);
  const selection = checked?.selection ?? selectPipe(checked?.pipes ?? pipes, volumeFlowM3S, { minMS, maxMS }, manualPipeId);
  if (checked?.status.blocked) {
    selection.selected = null;
    selection.selectionMode = 'blocked';
  }
  const warnings = pipelineWarnings(purposeId, properties, selection, manualPipeId);
  if (high) {
    if (checked.ckti.waterOutsideScope) warnings.push({ code: 'CKTI_WATER_LIMIT', field: 'catalogId' });
    // Таблица 1 СТО 747 охватывает весь общий диапазон давления и температуры.
    const limits747 = generalLimits(stoCheck.pressureGaugePa, properties.temperatureK);
    if (!limits747.pressure && !limits747.temperature) {
      warnings.push({ code: 'CKTI_747_AVAILABLE', field: 'catalogId' });
    }
    if (checked.ckti.reason) warnings.push({ code: checked.ckti.reason, field: 'catalogId' });
    if (selection.selected?.note === 'star') warnings.push({ code: 'CKTI_STAR', field: 'catalogId' });
    if (selection.selected?.note === 'also15h') warnings.push({ code: 'CKTI_ALT', field: 'catalogId' });
    if (properties.phase === 'supercritical' && !steamPurposes.has(purposeId)) {
      warnings.push({ code: 'SUPERCRITICAL_STEAM_PURPOSE', field: 'purposeId' });
    }
  } else if (checked?.status.blocked) warnings.push({ code: 'STO_BLOCKED', field: 'catalogId' });
  if (checked?.status.override) warnings.push({ code: 'STO_OVERRIDE', field: 'catalogId' });

  // Подсказка касается только наличия режимов, без проверки скорости и смены стандарта.
  if (!high && checked && (checked.status.general.pressure || checked.status.general.temperature)) {
    checked.status.cktiAvailable = resolveCkti(properties, stoCheck.pressureGaugePa, cktiAuto).eligible.length > 0;
  }
  return {
    methodVersion: 'legacy-2.7',
    catalogId,
    catalogVersion: high ? ckti.version : catalogVersion,
    ...(high && { ckti: checked.ckti, manualVariantId }),
    purposeId,
    state: { mode: state.mode, ...properties },
    massFlowKgS,
    volumeFlowM3S,
    velocityRange: { minMS, maxMS },
    manualPipeId,
    ...selection,
    indicators: selectionIndicators(selection, velocityRange, properties),
    applicability: 'notVerified',
    ...(checked && { sto: checked.status }),
    warnings,
  };
}
