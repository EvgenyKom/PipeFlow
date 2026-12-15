import { finiteNumber, finiteResult } from './numbers.js';

const millimetersPerMeter = 1_000;

export function millimetersToMeters(lengthMm) {
  return finiteNumber(lengthMm) / millimetersPerMeter;
}

export function metersToMillimeters(lengthM) {
  return finiteResult(finiteNumber(lengthM) * millimetersPerMeter);
}
