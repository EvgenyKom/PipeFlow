import { referenceTables } from '../data/stoReference.js';

function append(parent, tag, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

function header(table, number) {
  const head = table.createTHead();
  const top = head.insertRow();
  const lower = head.insertRow();
  const large = number >= 6;
  append(top, 'th', number === 2 ? 'Условный проход DN' : 'DN').rowSpan = 2;
  if (number === 6) append(top, 'th', 'PN').rowSpan = 2;
  if (large) append(top, 'th', 'Размеры труб').colSpan = 2;
  const sizes = large ? lower : top;
  append(sizes, 'th', 'Наружный диаметр и толщина стенки Dн × S, мм').rowSpan = large ? 1 : 2;
  append(sizes, 'th', 'Номинальный внутренний диаметр, мм').rowSpan = large ? 1 : 2;
  append(top, 'th', 'Масса погонного метра труб' + (number === 2 ? '' : '*') + ', кг').rowSpan = 2;
  append(top, 'th', 'Материал').colSpan = 2;
  append(lower, 'th', 'Марка стали');
  append(lower, 'th', 'Условия поставки');
}

function material(body, groups) {
  let index = 0;
  for (const [span, text] of groups) {
    append(body.rows[index], 'td', text).rowSpan = span;
    index += span;
  }
}

export function attachReference(details, number) {
  const data = referenceTables[number];
  for (const text of data.before) append(details, 'p', text);
  const view = append(details, 'div');
  view.className = 'sto-view';
  view.tabIndex = 0;
  const table = append(view, 'table');
  append(table, 'caption', 'Таблица ' + number);
  header(table, number);
  const body = table.createTBody();
  data.rows.forEach(([dn, diameter, wall, inner, mass, pn], i) => {
    const row = body.insertRow();
    const merged = (column, value) => {
      if (value !== data.rows[i - 1]?.[column]) {
        append(row, 'td', value).rowSpan = value === data.rows[i + 1]?.[column] ? 2 : 1;
      }
    };
    merged(0, dn);
    if (pn) merged(5, pn);
    const size = row.insertCell();
    const bore = row.insertCell();
    const weight = row.insertCell();
    function variant(s, d, m, extra = false) {
      const thickness = s.toFixed(number >= 6 ? 0 : 1).replace('.', ',');
      const texts = [diameter + ' × ' + thickness, d, m];
      [size, bore, weight].forEach((cell, j) => {
        if (extra) cell.append(' ');
        const span = append(cell, 'span', extra ? '(' + texts[j] + '**)' : texts[j]);
        if (j === 0) span.dataset.size = diameter + 'x' + s;
      });
    }
    variant(wall, inner, mass);
    const alt = data.alternatives?.[diameter];
    if (alt) variant(...alt, true);
  });
  material(body, data.steel);
  material(body, data.supply);
  append(table.createTFoot().insertRow(), 'td', data.notes.join('\n')).colSpan = number === 6 ? 7 : 6;
  for (const text of data.after) append(details, 'p', text);
}

export function highlightSize(container, pipeId) {
  for (const details of container.querySelectorAll('details')) {
    for (const row of details.querySelectorAll('tbody tr')) {
      const spans = [...row.querySelectorAll('[data-size]')];
      const index = spans.findIndex(span => span.dataset.size === pipeId);
      row.classList.toggle('match', index >= 0);
      for (const cell of row.cells) {
        [...cell.children].forEach((item, i) => item.classList.toggle('exact', i === index));
      }
    }
    const summary = details.querySelector('summary');
    summary.querySelector('.size-match')?.remove();
    const match = details.querySelector('.exact[data-size]');
    if (match) append(summary, 'span', 'Совпадение · ' + pipeId.replace('x', ' × ').replace('.', ',') + ' мм').className = 'size-match';
  }
}
