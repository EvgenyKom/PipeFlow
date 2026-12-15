import { diagnostic, errorCodes } from './errorCodes.js';

export function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && [Object.prototype, null].includes(Object.getPrototypeOf(value));
}

export function checkObject(value, path, required, optional = []) {
  if (!isRecord(value)) {
    return [diagnostic(errorCodes.invalidObject, path || 'request')];
  }

  const prefix = path ? path + '.' : '';
  const errors = [];
  for (const key of required) {
    if (!Object.hasOwn(value, key)) errors.push(diagnostic(errorCodes.required, prefix + key));
  }
  for (const key of Object.keys(value).sort()) {
    if (!required.includes(key) && !optional.includes(key)) {
      errors.push(diagnostic(errorCodes.unknownField, prefix + key));
    }
  }
  return errors;
}

export function checkNumber(value, field, positive = false) {
  if (!Number.isFinite(value)) return [diagnostic(errorCodes.invalidNumber, field)];
  if (positive && value <= 0) return [diagnostic(errorCodes.nonPositive, field)];
  return [];
}
