import { isCkti, validVariant } from '../data/ckti.js';
import catalog from '../data/catalogs/sto-747-2014.json' with { type: 'json' };
import velocities from '../data/velocities.json' with { type: 'json' };
import { diagnostic, errorCodes } from './errorCodes.js';
import { checkNumber, checkObject, isRecord } from './fields.js';
import { validateState } from './validateState.js';

export const schemaVersion = 1;
const required = ['schemaVersion', 'state', 'massFlowKgS', 'velocityRange', 'purposeId', 'catalogId'];
const catalogIds = new Set([catalog.id, ...catalog.tables.map(table => table.id)]);
const purposeIds = new Set(velocities.purposes.map(purpose => purpose.id));

function validateVelocityRange(range) {
  const errors = checkObject(range, 'velocityRange', ['minMS', 'maxMS']);
  if (errors.length) return errors;
  errors.push(...checkNumber(range.minMS, 'velocityRange.minMS', true));
  errors.push(...checkNumber(range.maxMS, 'velocityRange.maxMS', true));
  if (!errors.length && range.minMS > range.maxMS) {
    errors.push(diagnostic(errorCodes.invertedRange, 'velocityRange'));
  }
  return errors;
}

export function validateInput(request) {
  if (isRecord(request) && Object.hasOwn(request, 'schemaVersion') && request.schemaVersion !== schemaVersion) {
    return [diagnostic(errorCodes.unsupportedVersion, 'schemaVersion', { supported: schemaVersion })];
  }
  const errors = checkObject(request, '', required, ['manualPipeId', 'stoCheck', 'manualVariantId']);
  if (errors.length) return errors;

  errors.push(...validateState(request.state));
  if (Object.hasOwn(request, 'stoCheck')) {
    const check = request.stoCheck;
    const shape = checkObject(check, 'stoCheck', ['pressureGaugePa', 'allowOutside']);
    errors.push(...shape);
    if (!shape.length) {
      errors.push(...checkNumber(check.pressureGaugePa, 'stoCheck.pressureGaugePa'));
      if (Number.isFinite(check.pressureGaugePa) && Number.isFinite(request.state?.pressureAbsPa)
          && check.pressureGaugePa >= request.state.pressureAbsPa) {
        errors.push(diagnostic('INVALID_PRESSURE', 'stoCheck.pressureGaugePa'));
      }
      if (typeof check.allowOutside !== 'boolean') errors.push(diagnostic('INVALID_BOOLEAN', 'stoCheck.allowOutside'));
    }
  }
  errors.push(...checkNumber(request.massFlowKgS, 'massFlowKgS', true));
  errors.push(...validateVelocityRange(request.velocityRange));
  if (!purposeIds.has(request.purposeId)) errors.push(diagnostic(errorCodes.unknownPurpose, 'purposeId'));
  if (isCkti(request.catalogId)) {
    if (!Object.hasOwn(request, 'stoCheck')) errors.push(diagnostic(errorCodes.required, 'stoCheck'));
    if (request.stoCheck?.allowOutside === true) errors.push(diagnostic('CKTI_OVERRIDE', 'stoCheck.allowOutside'));
    if (request.manualPipeId != null || (request.manualVariantId !== null && Object.hasOwn(request, 'manualVariantId')
      && !validVariant(request.catalogId, request.manualVariantId))) {
      errors.push(diagnostic('CKTI_BAD_VARIANT', 'manualVariantId'));
    }
  } else {
    if (!catalogIds.has(request.catalogId)) errors.push(diagnostic(errorCodes.unknownCatalog, 'catalogId'));
    if (Object.hasOwn(request, 'manualVariantId')) errors.push(diagnostic('CKTI_BAD_VARIANT', 'manualVariantId'));
  }
  const { manualPipeId } = request;
  if (Object.hasOwn(request, 'manualPipeId') && manualPipeId !== null
    && (typeof manualPipeId !== 'string' || !manualPipeId.trim())) {
    errors.push(diagnostic(errorCodes.invalidManualPipe, 'manualPipeId'));
  }
  return errors;
}
