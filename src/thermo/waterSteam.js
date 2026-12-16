import { pressureFromPa } from '../units/pressure.js';
import {
  classifyRegion, criticalPressurePa, maxPressurePa, maxSaturationPa,
  maxTemperatureK, minPressurePa,
} from './if97/boundaries.js';
import { criticalTemperatureK, minTemperatureK, saturationTemperatureK } from './if97/saturation.js';
import { region1Volume } from './if97/region1.js';
import { region2Volume } from './if97/region2.js';

export const thermoVersion = 'if97-1.0.0';

export class ThermoError extends RangeError {
  constructor(code, field, message, details = {}) {
    super(message);
    this.name = 'ThermoError';
    this.code = code;
    this.field = field;
    this.details = details;
  }
}

function stateFromPT(temperatureK, pressureAbsPa) {
  if (!Number.isFinite(temperatureK) || temperatureK < minTemperatureK || temperatureK > maxTemperatureK) {
    throw new ThermoError('TEMPERATURE_OUT_OF_RANGE', 'temperatureK',
      'Требуется температура от 273,15 до 1073,15 К.', { minTemperatureK, maxTemperatureK });
  }
  const region = classifyRegion(temperatureK, pressureAbsPa);
  if (region === 4) {
    throw new ThermoError('AMBIGUOUS_SATURATION', 'state',
      'Вблизи линии насыщения выберите насыщенную воду или насыщенный пар.');
  }
  if (region === 3) {
    throw new ThermoError('UNSUPPORTED_IF97_REGION', 'state',
      'Область 3 IAPWS-IF97 не поддерживается.', { region });
  }
  let phase = region === 1 ? 'liquid' : 'vapor';
  if (temperatureK >= criticalTemperatureK && pressureAbsPa >= criticalPressurePa) {
    phase = 'supercritical';
  }
  return { temperatureK, region, phase };
}

function stateFromSaturation(mode, pressureAbsPa, pressureAbsMPa) {
  if (pressureAbsPa > maxSaturationPa) {
    throw new ThermoError('SATURATION_PRESSURE_OUT_OF_RANGE', 'pressureAbsPa',
      'Давление превышает предел расчёта насыщения при 350 °C.', { maxSaturationPa });
  }
  return {
    temperatureK: saturationTemperatureK(pressureAbsMPa),
    region: mode === 'satLiquid' ? 1 : 2,
    phase: mode,
  };
}

/**
 * Свойства чистой воды и пара. Для насыщения температура определяется по давлению.
 * @param {{ mode: 'pt'|'satLiquid'|'satSteam', pressureAbsPa: number, temperatureK?: number }} state
 */
export function waterSteamProperties(state) {
  const { mode, pressureAbsPa, temperatureK } = state ?? {};
  if (mode !== 'pt' && mode !== 'satLiquid' && mode !== 'satSteam') {
    throw new ThermoError('UNKNOWN_STATE_MODE', 'mode', 'Неизвестный режим определения свойств.');
  }
  if (!Number.isFinite(pressureAbsPa) || pressureAbsPa < minPressurePa || pressureAbsPa > maxPressurePa) {
    throw new ThermoError('PRESSURE_OUT_OF_RANGE', 'pressureAbsPa',
      'Абсолютное давление вне диапазона расчёта.', { minPressurePa, maxPressurePa });
  }
  const pressureAbsMPa = pressureFromPa(pressureAbsPa, 'mpa');
  const resolved = mode === 'pt'
    ? stateFromPT(temperatureK, pressureAbsPa)
    : stateFromSaturation(mode, pressureAbsPa, pressureAbsMPa);
  if (mode === 'pt') {
    resolved.saturationTemperatureK = pressureAbsPa <= maxSaturationPa
      ? saturationTemperatureK(pressureAbsMPa) : null;
  }

  const volume = resolved.region === 1 ? region1Volume : region2Volume;
  const specificVolumeM3Kg = volume(resolved.temperatureK, pressureAbsMPa);
  const densityKgM3 = 1 / specificVolumeM3Kg;
  if (!(specificVolumeM3Kg > 0) || !Number.isFinite(specificVolumeM3Kg) || !Number.isFinite(densityKgM3)) {
    throw new ThermoError('INVALID_PROPERTIES', 'state', 'Не удалось определить свойства среды.');
  }
  return { ...resolved, pressureAbsPa, specificVolumeM3Kg, densityKgM3, thermoVersion };
}
