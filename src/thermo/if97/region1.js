import { gasConstantKJkgK, region1Terms } from './coefficients.js';

// Производная по приведённому давлению. Результат в м³/кг.
export function region1Volume(temperatureK, pressureAbsMPa) {
  const pi = pressureAbsMPa / 16.53;
  const tau = 1386 / temperatureK;
  let derivative = 0;
  for (const [i, j, n] of region1Terms) {
    if (i === 0) continue;
    derivative -= n * i * (7.1 - pi) ** (i - 1) * (tau - 1.222) ** j;
  }
  return derivative * gasConstantKJkgK * temperatureK / 16.53 / 1000;
}
