import { maxFieldLength } from '../projects/fields.js';

const icons = {
  rename: 'M4 16 16 4a2.83 2.83 0 0 1 4 4L8 20l-5 1zM14 6l4 4',
  copy: 'M9 9h12v12H9zM5 16H3V3h13v2',
  move: 'M3 12h17m-6-6 6 6-6 6',
  properties: 'M3 7h3m4 0h11M3 17h11m4 0h3M6 4h4v6H6zM14 14h4v6h-4z',
  remove: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
};

function button(label, action, icon) {
  const item = document.createElement('button');
  item.type = 'button';
  if (icon) item.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="' + icons[icon] + '"/></svg>';
  item.append(label);
  item.onclick = action;
  return item;
}

let closeMenu;
export function showTreeMenu(anchor, { rename, copy, destinations, moveLabel, move, remove, properties }) {
  const wasOpen = anchor.getAttribute('aria-expanded') === 'true';
  closeMenu?.();
  if (wasOpen) return;
  const menu = document.createElement('div');
  menu.className = 'tree-menu';
  menu.setAttribute('role', 'group');
  menu.setAttribute('aria-label', anchor.getAttribute('aria-label'));
  anchor.setAttribute('aria-expanded', 'true');
  const controller = new AbortController();
  const options = { signal: controller.signal };
  function close() {
    controller.abort();
    menu.remove();
    anchor.setAttribute('aria-expanded', 'false');
    closeMenu = null;
  }
  closeMenu = close;
  function run(action) {
    return () => {
      close();
      anchor.focus({ preventScroll: true });
      action();
    };
  }
  function position() {
    const rect = anchor.getBoundingClientRect();
    menu.style.left = Math.max(6, Math.min(rect.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 6)) + 'px';
    menu.style.top = Math.max(6, Math.min(rect.bottom, innerHeight - menu.offsetHeight - 6)) + 'px';
  }
  menu.append(button('Переименовать', run(rename), 'rename'), button('Копировать', run(copy), 'copy'));
  if (properties) menu.append(button('Свойства', run(properties), 'properties'));
  if (move) {
    const list = document.createElement('div');
    list.hidden = true;
    const toggle = button(moveLabel, () => {
      list.hidden = !list.hidden;
      toggle.setAttribute('aria-expanded', String(!list.hidden));
      position();
      if (!list.hidden) list.firstElementChild.focus();
    }, 'move');
    toggle.disabled = !destinations.length;
    toggle.setAttribute('aria-expanded', 'false');
    for (const dest of destinations) list.append(button(dest.name, run(() => move(dest))));
    menu.append(toggle, list);
  }
  const del = button('Удалить', run(remove), 'remove');
  del.className = 'delete-action';
  menu.append(del);
  document.body.append(menu);
  position();
  menu.firstElementChild.focus({ preventScroll: true });
  function outside(event) {
    if (!menu.contains(event.target) && !anchor.contains(event.target)) close();
  }
  document.addEventListener('pointerdown', outside, options);
  document.addEventListener('focusin', outside, options);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      close();
      anchor.focus();
    }
  }, options);
  window.addEventListener('resize', close, options);
  document.querySelector('.workspace').addEventListener('scroll', close, options);
  window.addEventListener('scroll', close, options);
}

export function editTreeName(element, value, apply) {
  const editor = document.createElement('div');
  editor.className = 'tree-editor';
  const input = document.createElement('input');
  input.value = value;
  input.maxLength = maxFieldLength;
  input.setAttribute('aria-label', 'Новое название');
  input.oninput = () => input.setCustomValidity('');
  function cancel() {
    editor.remove();
    element.hidden = false;
    element.querySelector('button, summary')?.focus();
  }
  function submit() {
    const name = input.value.trim();
    if (name === value) return cancel();
    try {
      if (!name) throw new Error('Введите название.');
      apply(name);
    } catch (error) {
      input.setCustomValidity(error.message);
      input.reportValidity();
    }
  }
  const ok = button('✓', submit);
  ok.setAttribute('aria-label', 'Подтвердить название');
  const back = button('×', cancel);
  back.setAttribute('aria-label', 'Отменить переименование');
  editor.append(input, ok, back);
  editor.onkeydown = event => {
    if (event.isComposing) return;
    if (event.key === 'Enter' && event.target === input) submit();
    if (event.key === 'Escape') cancel();
  };
  element.hidden = true;
  element.before(editor);
  input.focus();
  input.select();
}
