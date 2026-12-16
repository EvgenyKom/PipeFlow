import limits from '../data/stoLimits.json' with { type: 'json' };
import { celsiusToKelvin } from '../units/temperature.js';

// Проверяем только давление и температуру режима. Допуск материала и стенки не определяется.
export function generalLimits(pressureGaugePa, temperatureK) {
  return {
    pressure: pressureGaugePa >= limits.pressureExclusivePa,
    temperature: temperatureK > celsiusToKelvin(limits.maxTemperatureC),
  };
}

export function checkCatalog(pipes, temperatureK, { pressureGaugePa, allowOutside }, manualPipeId) {
  const general = generalLimits(pressureGaugePa, temperatureK);
  const outside = general.pressure || general.temperature;
  const rejected = [];
  for (const number of new Set(pipes.flatMap(pipe => pipe.tableNumbers))) {
    const rule = limits.tables[number];
    const pressure = rule.maxPressurePa != null && pressureGaugePa > rule.maxPressurePa;
    const temperature = temperatureK > celsiusToKelvin(rule.maxTemperatureC);
    if (pressure || temperature) rejected.push({ number, pressure, temperature });
  }
  const excludedIds = [];
  const available = [];
  for (const pipe of pipes) {
    const tableNumbers = pipe.tableNumbers.filter(n => !rejected.some(item => item.number === n));
    if (outside || !tableNumbers.length) {
      excludedIds.push(pipe.outerDiameterMm + 'x' + pipe.wallThicknessMm);
    } else {
      available.push({ ...pipe, tableNumbers });
    }
  }
  const override = allowOutside === true && excludedIds.length > 0;
  const manualExcluded = excludedIds.includes(manualPipeId);
  const blocked = !override && (!available.length || manualExcluded);
  return {
    pipes: override ? pipes : available,
    status: { general, pressureGaugePa, rejected, excludedIds, manualExcluded, blocked, override },
  };
}
