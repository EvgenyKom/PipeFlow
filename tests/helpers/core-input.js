// Только для сравнительных испытаний на данных формы 2.7.
import catalog from '../../src/data/catalogs/sto-747-2014.json' with { type: 'json' };
import { pressureToPa, gaugeToAbsolutePa } from '../../src/units/pressure.js';
import { celsiusToKelvin } from '../../src/units/temperature.js';
import { tonnesPerHourToKgPerSecond } from '../../src/units/flow.js';

const read = text => text.trim() ? Number(text.replace(',', '.')) : NaN;

export function coreInput({ inputs, manualChoice }) {
  const { mode, pressure, unit, atm, flow, temp, vmin, vmax, purpose } = inputs;
  const pressureAbsPa = gaugeToAbsolutePa({
    pressureGaugePa: pressureToPa(read(pressure), unit),
    atmosphericPressurePa: pressureToPa(read(atm), 'kpa'),
  });
  const state = { mode, pressureAbsPa };
  if (mode === 'pt') state.temperatureK = celsiusToKelvin(read(temp));
  return {
    state,
    massFlowKgS: tonnesPerHourToKgPerSecond(read(flow)),
    velocityRange: { minMS: read(vmin), maxMS: read(vmax) },
    purposeId: purpose,
    catalogId: [catalog, ...catalog.tables].find(set => set.legacyKey === inputs.catalog).id,
    manualPipeId: manualChoice,
  };
}
