export const phases = {
  liquid: 'Вода, жидкая фаза', vapor: 'Пар, газовая фаза', supercritical: 'Сверхкритическая среда',
  satLiquid: 'Насыщенная вода', satSteam: 'Насыщенный пар',
};

export const pressureUnits = { kgf: 'кгс/см²', mpa: 'МПа', bar: 'бар', kpa: 'кПа' };

export const warningMessages = {
  STO_BLOCKED: 'Подбор по сортаменту приостановлен. Проверьте ограничения СТО.',
  STO_OVERRIDE: 'По подтверждению пользователя учитываются размеры за пределами условий СТО 79814898.747-2014. Применимость трубы не подтверждена.',
  MANUAL_PIPE_NOT_FOUND: 'Выбранного размера нет в этом сортаменте. Показан результат автоподбора.',
  MANUAL_VELOCITY_OUT_OF_RANGE: 'Для выбранной вручную трубы скорость вне заданного диапазона.',
  SUPERHEATED_STEAM_REQUIRED: 'Выбрано назначение для перегретого пара, а пар насыщенный. Проверьте назначение и диапазон скоростей.',
  SUPERCRITICAL_STEAM_PURPOSE: 'Среда в сверхкритическом состоянии. Применимость рекомендаций для пара не подтверждена.',
  PURPOSE_PHASE_MISMATCH: 'Проверьте соответствие назначения трубопровода состоянию среды.',
  SATURATED_STEAM_REQUIRED: 'Для назначения «Насыщенный пар» расчётное состояние отличается от насыщенного пара. Проверьте назначение и режим.',
  SATURATED_LIQUID_FLASHING: 'При снижении давления насыщенная вода может вскипать.',
  GRAVITY_FLOW_NOT_CALCULATED: 'Для свободного слива приведён ориентир скорости. Самотёк и заполнение не рассчитаны.',
};

export function velocityStatus(row, result) {
  if (row.velocityAccepted) return 'В диапазоне';
  return row.velocityMS > result.velocityRange.maxMS ? 'Выше максимума' : 'Ниже минимума';
}
