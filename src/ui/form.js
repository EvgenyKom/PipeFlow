import catalog from '../data/catalogs/sto-747-2014.json' with { type: 'json' };
import velocities from '../data/velocities.json' with { type: 'json' };
import { pressureFromPa, pressureToPa, gaugeToAbsolutePa } from '../units/pressure.js';
import { celsiusToKelvin } from '../units/temperature.js';
import { tonnesPerHourToKgPerSecond } from '../units/flow.js';
import { maxFieldLength, oversizedFields, parseNumber, valueFields } from '../projects/fields.js';
export { parseNumber };

export function prepareRequest(values, manualPipeId = null, allowOutside = false) {
  const numbers = {};
  const errors = oversizedFields(values).map(field => ({ field, code: 'FIELD_TOO_LONG' }));
  if (errors.length) return { errors };
  const fields = ['flow', 'vmin', 'vmax', 'pressure', 'atm'];
  if (values.mode === 'pt') fields.push('temp');
  for (const field of fields) {
    numbers[field] = parseNumber(values[field]);
    if (!Number.isFinite(numbers[field])) errors.push({ field, code: 'INVALID_NUMBER' });
  }
  if (errors.length) return { errors };
  if (numbers.atm <= 0) return { errors: [{ field: 'atm', code: 'INVALID_ATMOSPHERE' }] };

  let pressureAbsPa, pressureGaugePa;
  try {
    pressureGaugePa = pressureToPa(numbers.pressure, values.unit);
    pressureAbsPa = gaugeToAbsolutePa({
      pressureGaugePa,
      atmosphericPressurePa: pressureToPa(numbers.atm, 'kpa'),
    });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return { errors: [{ field: 'pressure', code: 'INVALID_PRESSURE' }] };
  }
  const state = { mode: values.mode, pressureAbsPa };
  if (state.mode === 'pt') state.temperatureK = celsiusToKelvin(numbers.temp);
  return {
    request: {
      schemaVersion: 1, state, stoCheck: { pressureGaugePa, allowOutside },
      massFlowKgS: tonnesPerHourToKgPerSecond(numbers.flow),
      velocityRange: { minMS: numbers.vmin, maxMS: numbers.vmax },
      catalogId: values.catalog, purposeId: values.purpose, manualPipeId,
    },
  };
}

export function convertPressureInput(text, from, to) {
  const value = parseNumber(text);
  if (from === to || !Number.isFinite(value) || text.length > maxFieldLength) return text;
  const converted = pressureFromPa(pressureToPa(value, from), to);
  if (value !== 0 && converted === 0) throw new RangeError('Слишком малое давление.');
  return String(converted).replace('.', ',');
}

export function initForm(form) {
  const fields = form.elements;
  function options(select, items) {
    select.replaceChildren(...items.map(item => new Option(item.label, item.id)));
    select.options[0].defaultSelected = true;
  }
  options(fields.purpose, velocities.purposes);
  options(fields.catalog, [catalog, ...catalog.tables]);

  // При последовательных переключениях всегда переводим исходную запись.
  // Вызов sync() при загрузке линии принимает её значение и единицу как новую пару.
  let source;
  function sync(changedField) {
    if (changedField === 'unit' && source) {
      try {
        fields.pressure.value = convertPressureInput(source.text, source.unit, fields.unit.value);
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        fields.unit.value = source.unit;
        fields.pressure.value = source.text;
      }
    } else if (!changedField || changedField === 'pressure') {
      source = { text: fields.pressure.value, unit: fields.unit.value };
    }
    if (changedField === 'purpose') {
      const purpose = velocities.purposes.find(item => item.id === fields.purpose.value);
      fields.vmin.value = String(purpose.minMS).replace('.', ',');
      fields.vmax.value = String(purpose.maxMS).replace('.', ',');
    }
    const saturated = fields.mode.value !== 'pt';
    // Скрытое поле также входит в JSON. Оставляем его доступным для исправления.
    fields.temp.disabled = saturated && fields.temp.value.length <= maxFieldLength;
    form.querySelector('#temperatureField').hidden = fields.temp.disabled;
    if (fields.atm.value.length > maxFieldLength) fields.atmLocked.checked = false;
    fields.atm.disabled = fields.atmLocked.checked;
    if (fields.atm.disabled && parseNumber(fields.atm.value) !== 101.325) fields.atm.value = fields.atm.defaultValue;
    form.querySelector('#atmSummary').textContent =
      'Атмосферное давление · ' + (fields.atm.value.replace('.', ',') || '—') + ' кПа';
  }

  function read() {
    return Object.fromEntries(valueFields.map(id => [id, fields.namedItem(id).value]));
  }
  return { sync, read };
}
