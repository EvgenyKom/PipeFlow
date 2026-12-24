import { modeFields, maxFieldLength } from '../projects/fields.js';
import { displayGauge } from '../reports/pressures.js';
import { convertPressureInput, restrictDecimalInput } from './form.js';
import './styles/modes.css';

const byId = id => document.getElementById(id);
const titles = ['Состояние среды', 'T, °C', 'Расход, т/ч', 'P изб.', 'Мин., м/с', 'Макс., м/с'];

function button(text, action) {
  const node = document.createElement('button');
  node.type = 'button';
  node.textContent = text;
  node.onclick = action;
  return node;
}

export function modeEditor(form, read, sync, recalculate) {
  const single = form.querySelector('.mode-fields');
  const panel = document.createElement('div');
  panel.className = 'mode-editor';
  single.after(panel);
  const add = button('+ Добавить режим', () => copy(primary));
  add.id = 'addMode';
  const restore = button('Вернуть прежние диапазоны', () => {
    modes.forEach((mode, i) => Object.assign(mode, previousRanges[i]));
    restore.hidden = true;
    apply();
  });
  let previousRanges;
  restore.hidden = true;
  form.append(add, restore);
  const narrow = matchMedia('(max-width: 1100px)');
  narrow.onchange = () => { if (modes.length > 1) render(); };
  let modes = [], primary = 0, sources = [];

  function resetSources() {
    sources = modes.map(mode => ({ text: mode.pressure, unit: byId('unit').value }));
  }

  function apply(redraw = true) {
    for (const key of modeFields) byId(key).value = modes[primary][key];
    sync();
    byId('stoOverride').checked = false;
    if (redraw) render();
    recalculate();
  }

  function copy(index) {
    if (modes.length >= 3) return;
    if (!modes.length) {
      const values = read();
      modes.push({ label: 'Режим 1', ...Object.fromEntries(modeFields.map(key => [key, values[key]])) });
    }
    let n = modes.length + 1;
    if (modes.some(m => m.label.toLowerCase() === 'режим ' + n)) n = 1;
    while (modes.some(m => m.label.toLowerCase() === 'режим ' + n)) n++;
    restore.hidden = true;
    modes.push({ ...modes[index], label: 'Режим ' + n });
    resetSources();
    apply();
  }

  function remove(index) {
    if (modes.length < 2 || !confirm('Удалить режим «' + modes[index].label + '»?')) return;
    restore.hidden = true;
    modes.splice(index, 1);
    if (index === primary) primary = 0;
    else if (index < primary) primary--;
    resetSources();
    apply();
    if (modes.length === 1) modes = [];
  }

  function rename(mode) {
    const input = document.createElement('input');
    input.maxLength = 60;
    input.value = mode.label;
    input.setAttribute('aria-label', 'Название режима');
    input.onkeydown = event => {
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault();
        if (event.key === 'Escape') input.value = mode.label;
        input.blur();
      }
    };
    input.onblur = () => {
      const next = input.value.trim();
      if (!next || modes.some(m => m !== mode && m.label.toLowerCase() === next.toLowerCase())) {
        alert('Введите неповторяющееся название режима.');
      } else if (next !== mode.label) {
        mode.label = next;
        recalculate();
      }
      input.value = mode.label;
    };
    return input;
  }

  function render() {
    const multi = modes.length > 1;
    single.hidden = multi;
    form.classList.toggle('multi', multi);
    panel.hidden = !multi;
    add.disabled = modes.length === 3;
    add.title = add.disabled ? 'До трёх режимов на трубопровод' : 'Скопировать параметры основного режима';
    // Подсказка при отклонённой вставке могла остаться в удаляемой строке.
    document.body.append(byId('inputWarning'));
    panel.replaceChildren();
    if (!multi) return;
    const table = document.createElement('table');
    const head = table.createTHead().insertRow();
    for (const text of ['Основной', 'Режим', ...titles, '']) {
      const th = document.createElement('th');
      th.textContent = text;
      head.append(th);
    }
    const unit = byId('unit').cloneNode(true);
    unit.id = 'modeUnit';
    unit.value = byId('unit').value;
    unit.onchange = () => {
      try {
        const converted = sources.map(s => convertPressureInput(s.text, s.unit, unit.value));
        modes.forEach((mode, i) => { mode.pressure = converted[i]; });
        byId('unit').value = unit.value;
        apply();
      } catch {
        unit.value = byId('unit').value;
        alert('Не удалось перевести давление. Проверьте значения во всех режимах.');
      }
    };
    const pressureUnit = document.createElement('label');
    pressureUnit.append('P изб.', unit);
    pressureUnit.title = 'Единица избыточного давления для всех режимов';
    if (narrow.matches) panel.prepend(pressureUnit);
    else head.cells[5].replaceChildren(pressureUnit);
    const body = table.createTBody();
    modes.forEach((mode, index) => {
      const row = body.insertRow();
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'primary';
      radio.checked = primary === index;
      radio.setAttribute('aria-label', 'Основной режим ' + (index + 1));
      radio.onchange = () => { primary = index; apply(); };
      row.insertCell().append(radio);
      row.insertCell().append(rename(mode));
      modeFields.forEach((key, col) => {
        const input = byId(key).cloneNode(true);
        input.id = 'mode-' + index + '-' + key;
        input.dataset.field = key;
        input.value = mode[key];
        input.setAttribute('aria-label', titles[col] + ', строка ' + (index + 1));
        input.disabled = key === 'temp' && mode.mode !== 'pt';
        if (input.disabled) input.value = '';
        if (key !== 'mode') {
          input.maxLength = maxFieldLength;
          restrictDecimalInput(input);
        }
        input.addEventListener(key === 'mode' ? 'change' : 'input', () => {
          if (key === 'vmin' || key === 'vmax') restore.hidden = true;
          mode[key] = input.value;
          if (key === 'pressure') sources[index] = { text: input.value, unit: unit.value };
          apply(key === 'mode');
        });
        row.insertCell().append(input);
      });
      const menu = document.createElement('details');
      menu.className = 'tool-menu';
      const toggle = document.createElement('summary');
      toggle.textContent = '⋯';
      toggle.title = 'Действия с режимом';
      const duplicate = button('Копировать', () => copy(index));
      duplicate.disabled = modes.length >= 3;
      const actions = document.createElement('div');
      actions.append(duplicate, button('Удалить', () => remove(index)));
      menu.append(toggle, actions);
      row.insertCell().append(menu);
      Array.from(row.cells).forEach((cell, i) => { cell.dataset.label = i === 5 ? 'P изб.' : head.cells[i].textContent; });
    });
    panel.append(table);
  }

  panel.oninput = panel.onchange = event => event.stopPropagation();
  return {
    purposeChanged() {
      restore.hidden = true;
      if (modes.length < 2 || byId('purpose').value === 'custom') return;
      previousRanges = modes.map(({ vmin, vmax }) => ({ vmin, vmax }));
      restore.hidden = !modes.some(m => m.vmin !== byId('vmin').value || m.vmax !== byId('vmax').value);
      for (const mode of modes) {
        mode.vmin = byId('vmin').value;
        mode.vmax = byId('vmax').value;
      }
      render();
    },
    load(draft) {
      restore.hidden = true;
      primary = draft.primaryIndex ?? 0;
      modes = (draft.operatingModes ?? []).map(mode => ({
        ...mode, pressure: displayGauge({ ...mode, unit: draft.values.unit }).pressure,
      }));
      resetSources();
      render();
    },
    write(next) {
      if (modes.length > 1) {
        next.primaryIndex = primary;
        next.operatingModes = structuredClone(modes);
        for (const key of modeFields) next.values[key] = modes[primary][key];
      } else {
        delete next.primaryIndex;
        delete next.operatingModes;
      }
    },
  };
}
