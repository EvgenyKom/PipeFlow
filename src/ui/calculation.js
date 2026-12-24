import { calculateModes } from './operatingModes.js';

// Новый ввод отменяет вывод любого предыдущего ответа, даже при ошибке разбора формы.
export function createCalculation(adapter, display) {
  let revision = 0;
  let manualPipeId = null;

  return async function calculate(values, choice = manualPipeId, allowOutside = false, draft) {
    const current = ++revision;
    manualPipeId = choice;
    display.pending();
    try {
      const result = await calculateModes(adapter, draft ?? { values, manualPipeId: choice }, allowOutside);
      if (current !== revision) return;
      if (!result.ok) return display.failure(result.errors);
      if (result.selectionMode === 'automatic') manualPipeId = null;
      display.success(result, values);
    } catch (error) {
      if (current !== revision) return;
      display.failure([{ code: error instanceof RangeError ? 'NUMERIC_RANGE_ERROR' : 'CALCULATION_FAILED' }]);
    }
  };
}
