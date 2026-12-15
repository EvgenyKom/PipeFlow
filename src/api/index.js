import { calculatePipeline as calculate } from '../core/calculatePipeline.js';
import { NumericRangeError } from '../core/flow.js';
import { ThermoError } from '../thermo/waterSteam.js';
import { diagnostic, errorCodes } from '../validation/errorCodes.js';
import { schemaVersion, validateInput } from '../validation/validateInput.js';

export const apiVersion = '1.0.0';
export { schemaVersion };

function failure(errors) {
  return { apiVersion, schemaVersion, ok: false, errors, warnings: [] };
}

// Публичный расчёт одного режима в СИ. Ошибки реализации не маскируем под ошибки ввода.
export function calculatePipeline(request) {
  const errors = validateInput(request);
  if (errors.length) return failure(errors);

  try {
    const result = calculate(request);
    const warnings = result.warnings.map(({ code, field, details }) => diagnostic(code, field, details));
    return { apiVersion, schemaVersion, ok: true, ...result, warnings, errors: [] };
  } catch (error) {
    if (error instanceof ThermoError) {
      const field = error.field === 'state' ? 'state' : 'state.' + error.field;
      return failure([diagnostic(error.code, field, error.details)]);
    }
    if (error instanceof NumericRangeError) {
      return failure([diagnostic(errorCodes.numericRange, 'request')]);
    }
    throw error;
  }
}
