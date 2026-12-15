import { saturationCoefficients as n } from './coefficients.js';

export const minTemperatureK = 273.15;
export const criticalTemperatureK = 647.096;
export const maxSupportedSaturationK = 623.15;

// Линия насыщения по уравнению (30), в том числе для поиска корня.
export function saturationPressureMPa(temperatureK) {
  const z = temperatureK + n[9] / (temperatureK - n[10]);
  const a = z * z + n[1] * z + n[2];
  const b = n[3] * z * z + n[4] * z + n[5];
  const c = n[6] * z * z + n[7] * z + n[8];
  return (2 * c / (-b + Math.sqrt(b * b - 4 * a * c))) ** 4;
}

// Для совместимости с версией 2.7 сохранены интервал и 80 делений пополам.
// Давление проверяется на входе в модуль свойств.
export function saturationTemperatureK(pressureAbsMPa) {
  let low = minTemperatureK;
  let high = criticalTemperatureK;
  for (let i = 0; i < 80; i++) {
    const mid = (low + high) / 2;
    if (saturationPressureMPa(mid) > pressureAbsMPa) high = mid;
    else low = mid;
  }
  return (low + high) / 2;
}
