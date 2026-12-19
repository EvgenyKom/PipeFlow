import { pressureFromPa } from '../units/pressure.js';
import { number } from './format.js';
import { warningMessages } from '../reports/labels.js';
import { generalMessage } from '../reports/sto.js';
import { maxFieldLength } from '../projects/fields.js';

const inputIds = {
  'state.mode': 'mode', 'state.pressureAbsPa': 'pressure', 'state.temperatureK': 'temp',
  massFlowKgS: 'flow', 'velocityRange.minMS': 'vmin', 'velocityRange.maxMS': 'vmax',
  velocityRange: 'vmin', purposeId: 'purpose', catalogId: 'catalog',
};

const names = {
  name: 'Название линии', pipeSystem: 'Технологический узел', purpose: 'Назначение', mode: 'Режим',
  unit: 'Единица давления', catalog: 'Сортамент',
  flow: 'Массовый расход', vmin: 'Минимальная скорость', vmax: 'Максимальная скорость',
  pressure: 'Рабочее давление', atm: 'Атмосферное давление', temp: 'Температура',
};

const messages = {
  INVALID_ATMOSPHERE: 'Атмосферное давление должно быть больше нуля.',
  INVALID_PRESSURE: 'Проверьте давление и единицу. Абсолютное давление должно быть положительным конечным числом.',
  INVALID_VELOCITY_RANGE: 'Минимальная скорость превышает максимальную.',
  PRESSURE_OUT_OF_RANGE: 'Абсолютное давление вне диапазона расчёта. Проверьте давление и единицу.',
  TEMPERATURE_OUT_OF_RANGE: 'Введите температуру от 0 до 800 °C.',
  AMBIGUOUS_SATURATION: 'Точка вблизи линии насыщения. Выберите насыщенную воду или насыщенный пар.',
  SATURATION_PRESSURE_OUT_OF_RANGE: 'Давление выше предела расчёта насыщения при 350 °C.',
  UNSUPPORTED_IF97_REGION: 'Режим попадает в область 3 IAPWS-IF97. Она не поддерживается.',
  UNKNOWN_STATE_MODE: 'Выберите режим определения состояния среды.',
  INVALID_PROPERTIES: 'Не удалось определить свойства среды.',
  NUMERIC_RANGE_ERROR: 'Результат вне числового диапазона. Проверьте значения и единицы.',
  UNKNOWN_PURPOSE: 'Выберите назначение трубопровода.',
  UNKNOWN_CATALOG: 'Выберите доступный сортамент.',
  ...warningMessages,
  CALCULATION_FAILED: 'Не удалось выполнить расчёт. Проверьте исходные данные и повторите попытку.',
};

export function describe({ code, field, details }) {
  if (code === 'STO_LIMIT') return generalMessage(details);
  const id = inputIds[field] ?? field;
  if (code === 'PRESSURE_OUT_OF_RANGE' && details?.minPressurePa && details?.maxPressurePa) {
    return 'Абсолютное давление должно быть от ' + number(pressureFromPa(details.minPressurePa, 'mpa'), 9)
      + ' до ' + number(pressureFromPa(details.maxPressurePa, 'mpa'), 0) + ' МПа. Проверьте давление и единицу.';
  }
  if (code === 'FIELD_TOO_LONG') return 'Сократите значение поля «' + names[id] + '» до ' + maxFieldLength + ' символов.';
  if (code === 'INVALID_NUMBER') return 'Введите число в поле «' + names[id] + '».';
  if (code === 'NON_POSITIVE_VALUE') return 'Значение поля «' + names[id] + '» должно быть больше нуля.';
  return messages[code] ?? 'Не удалось обработать расчёт. Код диагностики — ' + code + '.';
}

export function diagnostics(target, items, form) {
  target.hidden = !items.length;
  target.replaceChildren(...items.map(item => {
    const text = document.createElement('p');
    text.textContent = describe(item);
    const input = form?.elements.namedItem(inputIds[item.field] ?? item.field);
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      if (input.id === 'atm') text.textContent += ' Проверьте давление в настройках проекта.';
    }
    return text;
  }));
}
