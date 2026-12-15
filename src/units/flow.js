import { finiteNumber, finiteResult } from './numbers.js';

const secondsPerHour = 3_600;
const tonnesPerHourPerKgS = secondsPerHour / 1_000;

export function tonnesPerHourToKgPerSecond(massFlowTH) {
  return finiteNumber(massFlowTH) / tonnesPerHourPerKgS;
}

export function kgPerSecondToTonnesPerHour(massFlowKgS) {
  return finiteResult(finiteNumber(massFlowKgS) * tonnesPerHourPerKgS);
}

export function cubicMetersPerHourToPerSecond(volumeFlowM3H) {
  return finiteNumber(volumeFlowM3H) / secondsPerHour;
}

export function cubicMetersPerSecondToPerHour(volumeFlowM3S) {
  return finiteResult(finiteNumber(volumeFlowM3S) * secondsPerHour);
}
