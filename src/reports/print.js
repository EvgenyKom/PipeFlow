import { columns } from './report.js';
import { number } from '../ui/format.js';

function element(tag, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function format(value, digits) {
  if (typeof value !== 'number') return value;
  return digits === undefined ? String(value).replace('.', ',') : number(value, digits);
}

function fields(title, items) {
  const group = element('section');
  const list = element('dl');
  for (const [label, value, digits] of items) {
    list.append(element('dt', label), element('dd', format(value, digits)));
  }
  group.append(element('h3', title), list);
  return group;
}

function pipeTable(rows) {
  const table = element('table');
  const header = table.createTHead().insertRow();
  for (const label of columns) {
    const cell = element('th', label);
    cell.scope = 'col';
    header.append(cell);
  }
  const body = table.createTBody();
  const digits = [undefined, undefined, 1, 3];
  for (const row of rows) {
    const tr = body.insertRow();
    if (row.chosen) tr.className = 'print-choice';
    row.cells.forEach((value, i) => { tr.insertCell().textContent = format(value, digits[i]); });
  }
  return table;
}

function printPage(report) {
  const header = element('header');
  header.append(element('strong', 'PipeFlow'), element('h1', 'Предварительный подбор по скорости'));
  const groups = element('div');
  groups.className = 'print-fields';
  groups.append(fields('Линия', report.identity), fields('Выбор трубы', report.selection),
    fields('Исходные данные', report.inputs), fields('Расчётные величины', report.properties));
  const content = [header, element('p', 'Сформировано ' + new Date().toLocaleString('ru')), groups];
  for (const text of report.warnings) {
    const warning = element('p', 'Предупреждение. ' + text);
    warning.className = 'print-warning';
    content.push(warning);
  }
  for (const text of [...report.comparison, ...report.limitations]) content.push(element('p', text));
  content.push(element('p', report.versions.map(([key, value]) => key + ' ' + value).join(' · ')));
  if (report.rows.length) {
    content.push(element('h2', 'Выбранный типоразмер'), pipeTable(report.rows));
  } else {
    content.push(element('p', 'Типоразмер не выбран.'));
  }
  const page = element('article');
  page.append(...content);
  return page;
}

export function renderPrint(target, reports) {
  target.replaceChildren(...reports.map(printPage));
}
