import { prepareRequest } from './form.js';

// Вторичные режимы проверяем на том же исполнении, включая конкретную таблицу ЦКТИ.
export async function calculateModes(adapter, calculation, allowOutside = false) {
  const { values, operatingModes, primaryIndex, manualPipeId, manualVariantId } = calculation;
  async function run(input, choice) {
    const { request, errors } = prepareRequest(input, choice, allowOutside);
    return errors ? { ok: false, errors } : adapter.calculatePipeline(request);
  }
  const main = await run(values, manualVariantId ?? manualPipeId);
  if (!operatingModes) return main;
  const choice = main.selected?.variantId ?? main.selected?.pipeId;
  const errors = [];
  const modes = [];
  for (const [index, mode] of operatingModes.entries()) {
    const { label, ...fields } = mode;
    const input = { ...values, ...fields };
    const primary = index === primaryIndex;
    const result = primary ? main : await run({
      ...input, catalog: main.ckti?.regimeId ?? values.catalog,
    }, choice ?? null);
    if (!result.ok) {
      errors.push(...result.errors.map(error => ({ ...error, label, index })));
      continue;
    }
    // Без общего размера самостоятельный автоподбор для проверки не используется.
    const selected = choice ? result.selected : null;
    if (choice && !result.sto.blocked && (selected?.variantId ?? selected?.pipeId) !== choice) {
      errors.push({ code: 'MODE_PIPE_MISMATCH', label, index });
      continue;
    }
    const warnings = result.warnings.map(item => !primary && item.code === 'MANUAL_VELOCITY_OUT_OF_RANGE'
      ? { ...item, code: 'MODE_VELOCITY_OUT_OF_RANGE' } : item);
    modes.push({ ...result, warnings, selected, label, primary, values: input });
  }
  if (errors.length) return { ok: false, errors };
  return { ...main, modes, modeBlocked: modes.some(m => m.sto.blocked) };
}
