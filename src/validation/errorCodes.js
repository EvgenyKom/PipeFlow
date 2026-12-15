// Коды схемы запроса. Коды IF97 и предупреждений подбора приходят из профильных модулей.
export const errorCodes = Object.freeze({
  required: 'REQUIRED_FIELD',
  unknownField: 'UNKNOWN_FIELD',
  invalidObject: 'INVALID_OBJECT',
  unsupportedVersion: 'UNSUPPORTED_SCHEMA_VERSION',
  invalidNumber: 'INVALID_NUMBER',
  nonPositive: 'NON_POSITIVE_VALUE',
  invertedRange: 'INVALID_VELOCITY_RANGE',
  unknownMode: 'UNKNOWN_STATE_MODE',
  unknownPurpose: 'UNKNOWN_PURPOSE',
  unknownCatalog: 'UNKNOWN_CATALOG',
  invalidManualPipe: 'INVALID_MANUAL_PIPE_ID',
  numericRange: 'NUMERIC_RANGE_ERROR',
});

export function diagnostic(code, field, details = {}) {
  return { code, field, details };
}
