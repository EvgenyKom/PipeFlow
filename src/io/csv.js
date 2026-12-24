import { columns } from '../reports/report.js';

function csvCell(value) {
  let text;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new RangeError('Число вне диапазона выгрузки.');
    text = String(value).replace('.', ',');
  } else {
    text = String(value);
    // Введённое название не должно интерпретироваться как формула электронной таблицы.
    if (/^[\s\u0000-\u001f]*[=+@-]/u.test(text)) text = "'" + text;
  }
  return '"' + text.replaceAll('"', '""') + '"';
}

export function reportCsv(report) {
  const rows = [
    ['PipeFlow — предварительный подбор по скорости'],
    ['Сформировано', new Date().toLocaleString('ru')],
    ...[...report.identity, ...report.inputs, ...report.properties, ...report.selection, ...report.versions]
      .map(([label, value]) => [label, value]),
    ...report.warnings.map(message => ['Предупреждение', message]),
    ...report.comparison.map(message => ['Сравнение', message]),
    ...report.information.map(message => ['Сведения', message]),
    ...report.limitations.map(message => ['Источник', message]),
    ['Проверено типоразмеров', report.rows.length], [], [...columns, ...(report.extraColumns ?? [])],
    ...report.rows.map(row => [...row.cells, ...(row.extra ?? [])]),
  ];
  return rowsCsv(rows);
}

export function rowsCsv(rows) {
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(';')).join('\r\n') + '\r\n';
}
