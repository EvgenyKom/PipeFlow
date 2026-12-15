import catalog from '../data/catalogs/sto-747-2014.json' with { type: 'json' };
import velocities from '../data/velocities.json' with { type: 'json' };
import { parseNumber } from '../projects/fields.js';
import { cubicMetersPerSecondToPerHour } from '../units/flow.js';
import { metersToMillimeters } from '../units/length.js';
import { pressureFromPa } from '../units/pressure.js';
import { kelvinToCelsius } from '../units/temperature.js';
import { phases, pressureUnits, velocityStatus, warningMessages } from './labels.js';

const modes = { pt: 'По температуре и давлению', satLiquid: 'Насыщенная вода', satSteam: 'Насыщенный пар' };
const size = row => row ? row.pipeId.replace('x', ' × ').replaceAll('.', ',') + ' мм' : 'Нет выбора';

export const columns = [
  'Наружный, мм', 'Стенка, мм', 'Внутренний, мм', 'Скорость, м/с',
  'Запас, %', 'По скорости', 'Выбор', 'Таблицы',
];

function pipeRow(row, result) {
  const chosen = row.pipeId === result.selected?.pipeId;
  const auto = row.pipeId === result.proposed?.pipeId;
  const selection = chosen ? result.selectionMode === 'manual' ? 'Вручную' : 'Автоподбор'
    : auto ? 'Предложен' : '';
  return {
    pipeId: row.pipeId, chosen,
    cells: [
      metersToMillimeters(row.outerDiameterM), metersToMillimeters(row.wallThicknessM),
      metersToMillimeters(row.innerDiameterM), row.velocityMS, row.velocityMargin * 100,
      velocityStatus(row, result), selection, row.tableNumbers.join(', '),
    ],
  };
}

// Числа остаются без экранного округления. Источник строк — выполненный расчёт.
export function createReport(result, values, context = {}) {
  if (!result?.ok) throw new Error('Для отчёта нужен успешный расчёт.');
  const { state, selected, velocityRange, diameterRange } = result;
  const purpose = velocities.purposes.find(item => item.id === result.purposeId);
  const set = [catalog, ...catalog.tables].find(item => item.id === result.catalogId);
  const manualLimits = purpose.kind === 'userDefined'
    || purpose.minMS !== velocityRange.minMS || purpose.maxMS !== velocityRange.maxMS;
  const limitSource = manualLimits ? 'Заданы пользователем' : purpose.hint;
  const identity = [
    ['Проект', context.projectName || '—'], ['Объект', context.object || '—'],
    ['Система', values.pipeSystem || '—'], ['Название линии', values.name || 'Трубопровод'],
  ];
  const inputs = [
    ['Назначение', purpose.label], ['Источник диапазона', limitSource],
    ['Сортамент', set.label], ['Режим', modes[state.mode]],
    ['Температура, °C', state.mode === 'pt' ? parseNumber(values.temp) : kelvinToCelsius(state.temperatureK), 2],
    ['Давление (изб.), ' + pressureUnits[values.unit], parseNumber(values.pressure)],
    ['Атмосферное давление, кПа', parseNumber(values.atm)],
    ['Массовый расход, т/ч', parseNumber(values.flow)],
    ['Минимальная скорость, м/с', velocityRange.minMS],
    ['Максимальная скорость, м/с', velocityRange.maxMS],
  ];
  const properties = [
    ['Состояние', phases[state.phase]], ['Область IAPWS-IF97', state.region],
    ['Абсолютное давление, МПа', pressureFromPa(state.pressureAbsPa, 'mpa'), 6],
    ['Плотность, кг/м³', state.densityKgM3, 2],
    ['Удельный объём, м³/кг', state.specificVolumeM3Kg, 8],
    ['Объёмный расход, м³/ч', cubicMetersPerSecondToPerHour(result.volumeFlowM3S), 2],
    ['Мин. внутренний диаметр, мм', metersToMillimeters(diameterRange.minM), 1],
    ['Макс. внутренний диаметр, мм', metersToMillimeters(diameterRange.maxM), 1],
  ];
  const selection = [
    ['Предложение', size(result.proposed)], ['Выбранный размер', size(selected)],
    ['Способ выбора', result.selectionMode === 'manual' ? 'Ручной выбор' : 'Автоподбор'],
    ['По скорости', selected ? velocityStatus(selected, result) : 'Нет выбора'],
    ['Внутренний диаметр, мм', selected ? metersToMillimeters(selected.innerDiameterM) : '—', 1],
    ['Скорость в трубе, м/с', selected?.velocityMS ?? '—', 3],
    ['Запас до верхнего предела, %', selected ? selected.velocityMargin * 100 : '—', 1],
  ];
  const warnings = result.warnings.map(item => warningMessages[item.code] ?? item.code);
  if (!result.proposed) warnings.push('В выбранном сортаменте нет трубы в заданном диапазоне скорости.');
  const limitations = [
    'Предварительный подбор по скорости для одного режима. Прочность, потери давления и применимость материала и стенки к рабочим условиям не проверены.',
    'Геометрия из «Контура» 2.7 по СТО 79814898 747-2014. Сверка с первоисточником не завершена.',
  ];
  const versions = [
    ['Методика', result.methodVersion], ['Свойства', state.thermoVersion],
    ['Каталог', result.catalogVersion], ['API', result.apiVersion],
  ];
  return {
    identity, inputs, properties, selection, warnings, comparison: context.comparison ?? [],
    limitations, versions, rows: result.rows.map(row => pipeRow(row, result)),
  };
}

export function printSelection(report, scope) {
  const rows = scope.ids ? report.rows.filter(row => scope.ids.has(row.pipeId)) : report.rows;
  const hiddenChoice = report.rows.some(row => row.chosen) && !rows.some(row => row.chosen);
  return { rows, hiddenChoice };
}
