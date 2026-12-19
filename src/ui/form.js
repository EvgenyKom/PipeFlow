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

// При редактировании допустимы промежуточные значения, например «0,» и «-».
// Проверка законченного числа и разбор старых проектов остаются в parseNumber.
export function validDecimalEdit(id, text) {
  return id === 'pressure' ? /^-?\d*(?:[.,]\d*)?$/.test(text) : /^\d*(?:[.,]\d*)?$/.test(text);
}

export function restrictDecimalInput(field) {
  let previous = { value: field.value };
  function rejected() {
    const warning = document.getElementById('inputWarning');
    field.after(warning);
    warning.textContent = 'Ввод отклонён. Осталось ' + (field.value || 'пустое поле') + '.';
    warning.hidden = false;
  }
  field.addEventListener('blur', () => { document.getElementById('inputWarning').hidden = true; });
  field.addEventListener('paste', event => {
    const raw = event.clipboardData?.getData('text/plain');
    if (!raw) return;
    const clean = raw.trim().replace(/^(-?\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?)$/, s => s.replace(/\s/g, ''));
    const next = field.value.slice(0, field.selectionStart) + clean + field.value.slice(field.selectionEnd);
    if (!validDecimalEdit(field.id, next) || next.length > maxFieldLength) {
      event.preventDefault();
      rejected();
    } else if (clean !== raw) {
      event.preventDefault();
      field.setRangeText(clean, field.selectionStart, field.selectionEnd, 'end');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  field.addEventListener('beforeinput', event => {
    const { value, selectionStart: start, selectionEnd: end } = field;
    previous = { value, start, end };
    if (!event.inputType.startsWith('insert') || event.data == null) return;
    const next = value.slice(0, start) + event.data + value.slice(end);
    if (!validDecimalEdit(field.id, next)) { event.preventDefault(); rejected(); }
  });

  // При вставке и вводе с экранной клавиатуры beforeinput иногда нельзя отменить.
  field.addEventListener('input', event => {
    const before = previous;
    if (!event.inputType?.startsWith('insert') || validDecimalEdit(field.id, field.value)) {
      document.getElementById('inputWarning').hidden = true;
      previous = { value: field.value };
      return;
    }
    field.value = before.value;
    field.setSelectionRange(before.start ?? field.value.length, before.end ?? field.value.length);
    rejected();
    event.stopPropagation();
  });
  return () => { previous = { value: field.value }; };
}

export function initForm(form) {
  const fields = form.elements;
  const rememberInputs = ['temp', 'flow', 'pressure', 'vmin', 'vmax']
    .map(id => restrictDecimalInput(fields.namedItem(id)));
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
    // Учитываем программную загрузку линии и смену единиц без события input.
    for (const remember of rememberInputs) remember();
  }

  function read() {
    return Object.fromEntries(valueFields.map(id => [id, fields.namedItem(id).value]));
  }
  return { sync, read };
}
