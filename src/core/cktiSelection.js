import { cktiAuto, cktiRegimes, cktiPipes, regimeById } from '../data/ckti.js';
import { celsiusToKelvin } from '../units/temperature.js';
import { selectPipe } from './pipeSelection.js';

export const cktiRuleVersion = 'ckti-1.1.0';

// Сравниваем в СИ. Компенсируем только погрешность представления после смены единицы.
function exceeds(value, limit) {
  return value - limit > 4 * Number.EPSILON * Math.max(Math.abs(value), Math.abs(limit));
}

function rejects(point, state) {
  const water = state.phase === 'liquid' || state.phase === 'satLiquid';
  const reasons = [];
  if ((point.medium === 'water') !== water || (state.phase === 'supercritical' && point.group !== 'b1')) {
    reasons.push('medium');
  }
  if (exceeds(state.pressureAbsPa, point.pressureAbsPa)) reasons.push('pressure');
  if (exceeds(state.temperatureK, celsiusToKelvin(point.temperatureC))) reasons.push('temperature');
  return reasons;
}

function dominates(a, b) {
  return a.pressureAbsPa <= b.pressureAbsPa && a.temperatureC <= b.temperatureC
    && (a.pressureAbsPa < b.pressureAbsPa || a.temperatureC < b.temperatureC);
}

export function resolveCkti(state, pressureGaugePa, catalogId) {
  const water = state.phase === 'liquid' || state.phase === 'satLiquid';
  const waterOutsideScope = water && !exceeds(state.temperatureK, celsiusToKelvin(115));
  const steamBlocked = !water && !exceeds(pressureGaugePa, 70000);
  const manual = catalogId !== cktiAuto;
  const eligible = steamBlocked ? [] : cktiRegimes.filter(r => !rejects(r, state).length);
  const first = eligible.some(r => r.appendix === 'А') ? 'А' : 'Б';
  const preferred = eligible.filter(r => r.appendix === first);
  const options = preferred.filter(b => !preferred.some(a => dominates(a, b)));
  const requested = regimeById(catalogId);
  const reasons = manual ? rejects(requested, state) : [];
  let reason = null;
  if (steamBlocked) reason = 'CKTI_STEAM_LIMIT';
  else if (manual && reasons.length) reason = 'CKTI_INVALID_REGIME';
  else if (!eligible.length) {
    reason = 'CKTI_NO_REGIME';
    const limits = cktiRegimes.map(r => rejects(r, state)).filter(list => !list.includes('medium'));
    for (const key of ['pressure', 'temperature']) {
      if (limits.every(list => list.includes(key))) reasons.push(key);
    }
    if (!reasons.length) reasons.push('pair');
  }
  else if (!manual && options.length > 1) reason = 'CKTI_CHOICE';
  const point = reason ? null : manual ? requested : options[0];
  return { manual, waterOutsideScope, reason, reasons, regimeId: point?.id ?? null,
    options: options.map(r => r.id), eligible: eligible.map(r => r.id), ruleVersion: cktiRuleVersion };
}

// Порядок вывода таблицы и приоритет исполнения для рекомендации независимы.
function compare(a, b) {
  return a.outerDiameterM - b.outerDiameterM
    || Number(a.materialId === '15h') - Number(b.materialId === '15h')
    || a.wallThicknessM - b.wallThicknessM;
}

export function selectCkti(state, pressureGaugePa, catalogId, manualVariantId, flow, range) {
  const ckti = resolveCkti(state, pressureGaugePa, catalogId);
  const selection = selectPipe(cktiPipes(ckti.regimeId), flow, range);
  const fitting = selection.rows.filter(row => row.velocityAccepted);
  selection.proposed = fitting.sort(compare)[0] ?? null;
  const chosen = manualVariantId && selection.rows.find(row => row.variantId === manualVariantId);
  if (!ckti.reason && manualVariantId && !chosen) ckti.reason = 'CKTI_STALE_VARIANT';
  selection.selected = ckti.reason ? null : chosen || selection.proposed;
  selection.selectionMode = ckti.reason ? 'blocked' : chosen ? 'manual' : 'automatic';
  return {
    selection, ckti,
    status: { pressureGaugePa, blocked: Boolean(ckti.reason), override: false, excludedIds: [], rejected: [] },
  };
}
