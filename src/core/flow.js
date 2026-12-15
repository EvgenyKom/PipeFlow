// Позволяет API отличать выход за числовой диапазон от прочих исключений.
export class NumericRangeError extends RangeError {}

function positive(value, name) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new NumericRangeError(name + ' должен быть положительным конечным числом.');
  }
  return value;
}

export function calculateVolumeFlow(massFlowKgS, specificVolumeM3Kg) {
  positive(massFlowKgS, 'Массовый расход');
  positive(specificVolumeM3Kg, 'Удельный объём');
  return positive(massFlowKgS * specificVolumeM3Kg, 'Объёмный расход');
}

export function calculateVelocity(volumeFlowM3S, areaM2) {
  positive(volumeFlowM3S, 'Объёмный расход');
  positive(areaM2, 'Размер проходного сечения');
  return positive(volumeFlowM3S / areaM2, 'Модуль скорости');
}

export function calculateDiameterRange(volumeFlowM3S, { minMS, maxMS }) {
  positive(volumeFlowM3S, 'Объёмный расход');
  positive(minMS, 'Нижний предел скорости');
  positive(maxMS, 'Верхний предел скорости');
  if (minMS > maxMS) throw new RangeError('Минимальная скорость превышает максимальную.');

  function diameterAt(velocityMS) {
    const diameterM = Math.sqrt(4 * volumeFlowM3S / (Math.PI * velocityMS));
    return positive(diameterM, 'Требуемый внутренний диаметр');
  }
  // Максимальной скорости соответствует минимальный проход.
  return { minM: diameterAt(maxMS), maxM: diameterAt(minMS) };
}
