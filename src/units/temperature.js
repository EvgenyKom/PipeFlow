import { finiteNumber } from './numbers.js';

const kelvinOffset = 273.15;

export function celsiusToKelvin(temperatureC) {
  return finiteNumber(temperatureC) + kelvinOffset;
}

export function kelvinToCelsius(temperatureK) {
  return finiteNumber(temperatureK) - kelvinOffset;
}
