import { pressureFromPa, pressureToPa } from '../../units/pressure.js';
import { b23Coefficients } from './coefficients.js';
import { maxSupportedSaturationK, saturationPressureMPa } from './saturation.js';

export const minPressurePa = pressureToPa(0.000611212677444, 'mpa');
export const maxPressurePa = pressureToPa(100, 'mpa');
export const maxSaturationPa = pressureToPa(saturationPressureMPa(maxSupportedSaturationK), 'mpa');
export const maxTemperatureK = 1073.15;
export const criticalPressurePa = pressureToPa(22.064, 'mpa');

export function boundary23PressurePa(temperatureK) {
  const [a, b, c] = b23Coefficients;
  return pressureToPa(a + b * temperatureK + c * temperatureK * temperatureK, 'mpa');
}

// Для P–T код 4 обозначает полосу неоднозначности Legacy вокруг линии насыщения.
export function classifyRegion(temperatureK, pressureAbsPa) {
  if (temperatureK <= maxSupportedSaturationK) {
    // У границы допуска важен исходный порядок операций в МПа.
    const pressureMPa = pressureFromPa(pressureAbsPa, 'mpa');
    const saturationMPa = saturationPressureMPa(temperatureK);
    const toleranceMPa = Math.max(1e-8, saturationMPa * 1e-5);
    if (Math.abs(pressureMPa - saturationMPa) <= toleranceMPa) return 4;
    return pressureMPa > saturationMPa ? 1 : 2;
  }
  // Сравниваем в Па, чтобы обратный перевод в МПа не сдвинул точку с границы.
  if (temperatureK < 863.15 && pressureAbsPa > boundary23PressurePa(temperatureK)) return 3;
  return 2;
}
