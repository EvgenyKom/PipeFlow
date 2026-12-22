import { ckti, cktiAuto, cktiRegimes, cktiRevision, regimeById } from '../data/ckti.js';
import { regimeLabel, steelLabel } from '../reports/ckti.js';

const byId = id => document.getElementById(id);
const decimal = value => String(value).replace('.', ',');
const reasonNames = { medium: 'среда', pressure: 'давление', temperature: 'температура' };

function chooseRegime(id) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = id === cktiAuto ? 'Вернуться к автоматическому подбору' : regimeLabel(id);
  button.onclick = () => {
    byId('catalog').value = id;
    byId('catalog').dispatchEvent(new Event('change', { bubbles: true }));
  };
  return button;
}

export function resetCkti() {
  for (const id of ['cktiResult', 'cktiChoices', 'steelFilter']) byId(id).hidden = true;
  byId('cktiGroups').querySelector('.match')?.classList.remove('match');
  const high = byId('standard').value === 'ckti';
  byId('geometrySource').textContent = high ? ckti.standard + '. ' + cktiRevision
    + ' Прочность и применимость материала не проверены.' : 'Геометрия по СТО 79814898 747-2014.';
  byId('catalog').querySelector('[value="ckti-auto"]').textContent = 'Автоматический подбор';
}

export function renderCkti(result) {
  const info = result.ckti;
  if (!info) return;
  const { regimeId, manual, reason, options } = info;
  const point = regimeById(regimeId);
  const title = regimeLabel(regimeId);
  if (!manual && point) byId('catalog').querySelector('[value="ckti-auto"]').textContent = 'Авто · ' + title;
  const choices = byId('cktiChoices');
  choices.replaceChildren();
  choices.classList.toggle('blocked', reason === 'CKTI_NO_REGIME' || reason === 'CKTI_INVALID_REGIME');
  if (reason === 'CKTI_NO_REGIME') {
    choices.textContent = info.reasons.includes('pair')
      ? 'Ни одна пара ЦКТИ для этой среды не покрывает давление и температуру одновременно.'
      : 'За пределами всех режимов ЦКТИ для этой среды — ' + info.reasons.map(r => reasonNames[r]).join(', ') + '.';
    choices.hidden = false;
  }
  if (reason === 'CKTI_CHOICE' || reason === 'CKTI_INVALID_REGIME') {
    const label = document.createElement('strong');
    label.textContent = manual ? 'Режим ЦКТИ не подходит. Проверьте параметры — ' + info.reasons.map(r => reasonNames[r]).join(', ') : 'Выберите режим ЦКТИ';
    choices.append(label, ...options.map(chooseRegime));
    if (manual) choices.append(chooseRegime(cktiAuto));
    choices.hidden = false;
  }
  if (!point) return;
  byId('cktiResult').hidden = false;
  byId('cktiSteel').textContent = steelLabel(result.selected);
  byId('cktiSource').textContent = 'ЦКТИ · ' + title + ' ↗';
  byId('cktiSource').dataset.group = point.group;
  if (result.selected) {
    const { pipeId, materialId, note } = result.selected;
    const sourceMaterial = note === 'also15h' ? '12h' : materialId;
    const rows = byId('ref-' + point.group).querySelectorAll('tbody tr');
    for (const row of rows) {
      if (row.dataset.key === pipeId + ':' + sourceMaterial) row.classList.add('match');
    }
  }
  const filter = byId('steelFilter');
  const grades = new Set(result.rows.flatMap(row => ckti.materials[row.materialId]));
  if (filter.dataset.regime !== regimeId) {
    filter.replaceChildren(new Option('Все марки стали', ''), ...[...grades].map(s => new Option(s, s)));
    filter.dataset.regime = regimeId;
  }
  filter.hidden = grades.size < 2;
}

export function initCktiReference(open) {
  const groups = byId('cktiGroups');
  for (const group of ckti.groups) {
    const details = document.createElement('details');
    details.id = 'ref-' + group.id;
    const heading = document.createElement('summary');
    heading.textContent = cktiRegimes.filter(r => r.group === group.id).map(r => regimeLabel(r.id)).join('  /  ');
    const container = document.createElement('div');
    container.className = 'sto-view';
    const table = document.createElement('table');
    const header = table.createTHead().insertRow();
    for (const name of ['Dн, мм', 's, мм', 'Сталь', 'DN', 'Масса, кг/м']) {
      const th = document.createElement('th');
      th.textContent = name;
      header.append(th);
    }
    const body = table.createTBody();
    for (const [d, wall, id, dn, mass, note] of group.rows) {
      const line = body.insertRow();
      line.dataset.key = d + 'x' + wall + ':' + id;
      const steel = ckti.materials[id].join(' / ') + (note === 'star' ? ' *' : note === 'also15h' ? ' †' : '');
      for (const value of [d, wall, steel, dn, mass]) line.insertCell().textContent = decimal(value);
    }
    container.append(table);
    const note = document.createElement('p');
    note.textContent = 'Лист ' + group.sheet + '. ';
    if (group.rows.some(row => row[5] === 'star')) {
      note.textContent += '* Для отмеченных труб Dн < 133 мм замена на 12Х1МФ зависит от освоения производства 15Х1М1Ф. Уточните условия поставки. Автоматической замены нет.';
    } else if (group.rows.some(row => row[5] === 'also15h')) {
      note.textContent += '† Для отмеченных размеров допускается также 15Х1М1Ф. Масса приведена для основной марки.';
    }
    details.append(heading, note, container);
    groups.append(details);
  }
  byId('cktiSource').onclick = () => {
    open();
    document.querySelector('[data-topic="cktiReference"]').click();
    const group = byId('ref-' + byId('cktiSource').dataset.group);
    group.open = true;
    const view = group.querySelector('.sto-view');
    const match = group.querySelector('.match');
    view.scrollTop = match ? view.scrollTop + match.getBoundingClientRect().top
      - view.getBoundingClientRect().top - view.clientHeight / 2 : 0;
    group.scrollIntoView({ block: 'start' });
  };
}
