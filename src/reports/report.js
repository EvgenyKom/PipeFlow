import catalog from '../data/catalogs/sto-747-2014.json' with { type: 'json' };
import velocities from '../data/velocities.json' with { type: 'json' };
import packageInfo from '../../package.json' with { type: 'json' };
import limits from '../data/stoLimits.json' with { type: 'json' };
import { parseNumber } from '../projects/fields.js';
import { cubicMetersPerSecondToPerHour } from '../units/flow.js';
import { metersToMillimeters } from '../units/length.js';
import { displayPressures } from './pressures.js';
import { kelvinToCelsius } from '../units/temperature.js';
import { phases, velocityStatus, warningMessages } from './labels.js';
import { stoMessage } from './sto.js';

const modes = { pt: 'По температуре и давлению', satLiquid: 'Насыщенная вода', satSteam: 'Насыщенный пар' };
const size = row => row ? row.pipeId.replace('x', ' × ').replaceAll('.', ',') + ' мм' : 'Нет выбора';

export const columns = [
  'Наружный, мм', 'Стенка, мм', 'Внутренний, мм', 'Скорость, м/с',
  'По скорости', 'Выбор', 'Таблицы',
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
      metersToMillimeters(row.innerDiameterM), row.velocityMS,
      velocityStatus(row, result), selection, row.tableNumbers.map(n => {
        const rule = result.sto?.rejected.find(r => r.number === n);
        if (!rule) return String(n);
        return n + ' (вне условий: ' + [rule.pressure && 'давление', rule.temperature && 'температура'].filter(Boolean).join(', ') + ')';
      }).join(', ')
        + (result.sto?.excludedIds.includes(row.pipeId) ? ' · вне условий СТО' : ''),
    ],
  };
}

// Числа остаются без экранного округления. Источник строк — выполненный расчёт.
export function createReport(result, values, context = {}) {
  if (!result?.ok) throw new Error('Для отчёта нужен успешный расчёт.');
  if (result.sto?.blocked) throw new Error('Подбор приостановлен из-за ограничений СТО.');
  const { state, selected, velocityRange, diameterRange } = result;
  const purpose = velocities.purposes.find(item => item.id === result.purposeId);
  const set = [catalog, ...catalog.tables].find(item => item.id === result.catalogId);
  const manualLimits = purpose.kind === 'userDefined'
    || purpose.minMS !== velocityRange.minMS || purpose.maxMS !== velocityRange.maxMS;
  const limitSource = manualLimits ? 'Заданы пользователем' : purpose.hint;
  const identity = [
    ['Проект', context.projectName || '—'], ['Объект', context.object || '—'],
    ['Технологический узел', values.pipeSystem || '—'], ['Название линии', values.name || 'Трубопровод'],
  ];
  const pressure = displayPressures(values, state.pressureAbsPa);
  const inputs = [
    ['Назначение', purpose.label], ['Источник диапазона', limitSource],
    ['Сортамент', set.label], ['Режим', modes[state.mode]],
    ['Температура, °C', state.mode === 'pt' ? parseNumber(values.temp) : kelvinToCelsius(state.temperatureK), 2],
    ['Давление (изб.), ' + pressure.label, parseNumber(pressure.gauge)],
    ['Атмосферное давление, ' + pressure.label, pressure.atmosphere, 6],
    ['Массовый расход, т/ч', parseNumber(values.flow)],
    ['Минимальная скорость, м/с', velocityRange.minMS],
    ['Максимальная скорость, м/с', velocityRange.maxMS],
  ];
  const properties = [
    ['Состояние', phases[state.phase]], ['Область IAPWS-IF97', state.region],
    ['Абсолютное давление, ' + pressure.label, pressure.absolute, 6],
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
  ];
  const warnings = result.warnings.map(item => warningMessages[item.code] ?? item.code);
  if (result.sto?.excludedIds.length) {
    const note = result.sto.override ? '' : ' Исключено типоразмеров — ' + result.sto.excludedIds.length + '.';
    warnings.push(stoMessage(result.sto) + note);
  }
  if (!result.proposed) warnings.push('В выбранном сортаменте нет трубы в заданном диапазоне скорости.');
  const limitations = [
    'Предварительный подбор по скорости для одного режима. Прочность, потери давления и применимость материала и стенки к рабочим условиям не проверены.',
    'Геометрия по СТО 79814898 747-2014. Сверка с первоисточником не завершена.',
  ];
  const versions = [
    ['PipeFlow', packageInfo.version], ['Формат проекта', '1'], ['Правила СТО', limits.version],

    ['Методика', result.methodVersion], ['Свойства', state.thermoVersion],
    ['Каталог', result.catalogVersion], ['API', result.apiVersion],
  ];
  return {
    identity, inputs, properties, selection, warnings, comparison: context.comparison ?? [],
    limitations, versions, rows: result.rows.map(row => pipeRow(row, result)),
  };
}

export function printSelection(report) {
  return {
    ...report,
    selection: report.selection.filter(([label]) => label !== 'Предложение'),
    rows: report.rows.filter(row => row.chosen),
  };
}
