import { diagnostic, errorCodes } from './errorCodes.js';
import { checkNumber, checkObject } from './fields.js';

// Здесь проверяется форма запроса. Диапазоны и фазу определяет waterSteamProperties.
export function validateState(state) {
  const errors = checkObject(state, 'state', ['mode', 'pressureAbsPa'], ['temperatureK']);
  if (errors.length) return errors;

  if (!['pt', 'satLiquid', 'satSteam'].includes(state.mode)) {
    errors.push(diagnostic(errorCodes.unknownMode, 'state.mode'));
  }
  errors.push(...checkNumber(state.pressureAbsPa, 'state.pressureAbsPa'));
  if (Object.hasOwn(state, 'temperatureK')) {
    errors.push(...checkNumber(state.temperatureK, 'state.temperatureK'));
  } else if (state.mode === 'pt') {
    errors.push(diagnostic(errorCodes.required, 'state.temperatureK'));
  }
  return errors;
}
