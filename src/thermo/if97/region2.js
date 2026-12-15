import { gasConstantKJkgK, region2Terms } from './coefficients.js';

// Здесь p* = 1 МПа. Первый член производной даёт идеальная часть.
export function region2Volume(temperatureK, pressureAbsMPa) {
  const tau = 540 / temperatureK;
  let derivative = 1 / pressureAbsMPa;
  for (const [i, j, n] of region2Terms) {
    derivative += n * i * pressureAbsMPa ** (i - 1) * (tau - 0.5) ** j;
  }
  return derivative * gasConstantKJkgK * temperatureK / 1000;
}
