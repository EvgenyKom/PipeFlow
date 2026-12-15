import { millimetersToMeters } from '../units/length.js';

// На границе каталога сохраняем порядок Legacy: вычитаем стенки до перевода в метры.
export function pipeGeometry({ outerDiameterMm, wallThicknessMm }) {
  if (!Number.isFinite(outerDiameterMm) || !Number.isFinite(wallThicknessMm)
    || wallThicknessMm <= 0 || outerDiameterMm <= 2 * wallThicknessMm) {
    throw new RangeError('Требуется положительная стенка и положительный внутренний диаметр.');
  }
  const innerDiameterM = millimetersToMeters(outerDiameterMm - 2 * wallThicknessMm);
  const areaM2 = Math.PI * innerDiameterM ** 2 / 4;
  if (!Number.isFinite(areaM2) || areaM2 <= 0) {
    throw new RangeError('Площадь проходного сечения вне числового диапазона.');
  }
  return {
    outerDiameterM: millimetersToMeters(outerDiameterMm),
    wallThicknessM: millimetersToMeters(wallThicknessMm),
    innerDiameterM,
    areaM2,
  };
}
