import { initCktiReference } from './ckti.js';
import catalog from '../data/catalogs/sto-747-2014.json' with { type: 'json' };
import velocities from '../data/velocities.json' with { type: 'json' };
import registry from '../data/sources.json' with { type: 'json' };
import { tableLimits } from '../reports/sto.js';
import { attachReference, highlightSize } from './catalogReference.js';

const byId = id => document.getElementById(id);
const decimal = value => String(value).replace('.', ',');

function element(tag, text) {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
}

function group(target, label) {
  const details = document.createElement('details');
  details.append(element('summary', label));
  byId(target).append(details);
  return details;
}

function populate() {
  const { sources } = registry;
  for (const id of ['speedHeating', 'speedStation']) {
    const source = sources[id];
    const details = group('speedGroups', source.title);
    const list = document.createElement('dl');
    for (const item of velocities.purposes.filter(item => item.sourceId === id)) {
      list.append(element('dt', item.label), element('dd', decimal(item.minMS) + '–' + decimal(item.maxMS) + ' м/с'));
    }
    details.append(list);
    if (source.reference) {
      details.append(element('p', source.reference + ', табл. ' + source.table + ', с. ' + source.page + '.'));
    }
    details.append(element('p', id === 'speedHeating'
      ? 'Диапазоны не сверены с первоисточником.'
      : 'Для свободного слива не учитываются самотёк и заполнение.'));
  }
  const source = sources[catalog.sourceId];
  byId('catalogSource').textContent = source.title + '. Отбор учитывает рабочее избыточное давление и температуру режима. Подсветка показывает только совпадение размеров. Расчётную температуру, материал, прочность и условия поставки проверьте отдельно.';
  for (const table of catalog.tables) {
    const details = group('catalogGroups', 'Таблица ' + table.number + ' · ' + table.label);
    const limits = element('p', 'Отбор PipeFlow · ' + tableLimits(table.number));
    details.append(limits);
    attachReference(details, table.number);
  }
}

export function initReference(selectedSize) {
  const dialog = byId('referenceDialog');
  const body = byId('referenceBody');
  populate();
  byId('reference').onclick = () => {
    highlightSize(byId('catalogGroups'), selectedSize());
    dialog.showModal();
  };
  initCktiReference(byId('reference').onclick);
  byId('closeReference').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    if (!byId('guideDialog').open) byId('reference').focus();
  });
  const buttons = dialog.querySelectorAll('[data-topic]');
  for (const button of buttons) {
    button.onclick = () => {
      for (const item of buttons) {
        const active = item === button;
        item.setAttribute('aria-pressed', String(active));
        byId(item.dataset.topic).hidden = !active;
      }
      body.scrollTop = 0;
    };
  }
}
