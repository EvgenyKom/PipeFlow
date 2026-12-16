import { prepareRequest } from './form.js';

// Новый ввод отменяет вывод любого предыдущего ответа, даже при ошибке разбора формы.
export function createCalculation(adapter, display) {
  let revision = 0;
  let manualPipeId = null;

  return async function calculate(values, choice = manualPipeId, allowOutside = false) {
    const current = ++revision;
    manualPipeId = choice;
    display.pending();
    try {
      const { request, errors } = prepareRequest(values, choice, allowOutside);
      if (errors) return display.failure(errors);
      const result = await adapter.calculatePipeline(request);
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
