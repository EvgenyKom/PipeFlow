import { validLineTarget } from '../projects/tree.js';
import { groupLines } from './library.js';
import './styles/treeDrag.css';

// Временная ветка для выбора места вставки без переключения проекта и формы.
function preview(button, project) {
  const branch = document.createElement('div');
  branch.className = 'drop-preview';
  branch.dataset.project = project.id;
  const groups = groupLines(project.pipelines, '', project.nodeNames, project.manualOrder);
  if (!groups.some(([name]) => !name)) groups.unshift(['', []]);
  for (const [name, lines] of groups) {
    const group = document.createElement('details');
    const heading = document.createElement('summary');
    heading.dataset.kind = 'node';
    heading.dataset.node = name;
    heading.textContent = name || 'Без узла';
    group.append(heading);
    for (const line of lines) {
      const row = document.createElement('div');
      row.dataset.kind = 'line';
      row.dataset.node = name;
      row.dataset.line = line.id;
      row.textContent = line.calculation.values.name || 'Без названия';
      group.append(row);
    }
    branch.append(group);
  }
  button.after(branch);
}

export function initTreeDrag(tree, getState, commit) {
  const panel = tree.closest('.workspace');
  const branch = document.getElementById('branch');
  let drag;
  function describe(element) {
    const { kind, node, line } = element.dataset;
    const project = element.closest('[data-project]')?.dataset.project ?? getState().activeProjectId;
    return { kind, node, line, project };
  }

  function locate() {
    const { source, x, y } = drag;
    const hit = document.elementFromPoint(x, y);
    let element = hit?.closest('[data-kind]');
    if (!element || !tree.contains(element)) return null;
    if (source.kind === 'project' && element.dataset.kind !== 'project') return null;
    if (source.kind === 'node' && element.dataset.kind === 'line') {
      element = element.closest('details').querySelector('summary');
    }
    const target = describe(element);
    if (source.kind === 'line' && !validLineTarget(source, target, source.node)) return null;
    const sameLevel = source.kind === target.kind;
    if (sameLevel && target.kind === 'node' && !target.node) return null;
    if (!drag.copy && (element === drag.element ||
        source.kind === 'node' && target.kind === 'project' && source.project === target.project)) return null;
    const box = element.getBoundingClientRect();
    target.after = sameLevel && y >= box.top + box.height / 2;
    const marker = sameLevel ? (target.after ? 'after' : 'before') : 'inside';
    const mark = target.kind === 'node' && target.after ? element.closest('details')
      : target.kind === 'project' && target.after && element.hasAttribute('aria-current') && !branch.hidden
        ? branch : element;
    return { element, mark, marker, target };
  }

  function expand(element) {
    if (element.tagName === 'SUMMARY') {
      element.parentElement.open = true;
    } else if (element.hasAttribute('aria-current')) {
      branch.hidden = false;
      element.setAttribute('aria-expanded', 'true');
    } else if (element.dataset.kind === 'project' && !element.nextElementSibling?.classList.contains('drop-preview')) {
      const project = getState().projects.find(p => p.id === element.dataset.project);
      if (project) preview(element, project);
    }
  }

  function highlight() {
    const drop = locate();
    const previous = drag.drop;
    if (previous?.mark !== drop?.mark && previous) delete previous.mark.dataset.drop;
    if (drop) drop.mark.dataset.drop = drop.marker;
    if (previous?.element !== drop?.element) {
      clearTimeout(drag.timer);
      if (drop?.marker === 'inside') drag.timer = setTimeout(() => expand(drop.element), 550);
    }
    drag.drop = drop;
    drag.badge.textContent = (drag.copy ? '＋ Копировать' : 'Переместить') + ' · '
      + drag.label;
    drag.badge.style.left = Math.max(4, Math.min(drag.x + 14, innerWidth - drag.badge.offsetWidth - 8)) + 'px';
    drag.badge.style.top = Math.min(drag.y + 16, innerHeight - drag.badge.offsetHeight - 8) + 'px';
  }

  function scroll() {
    const box = panel.getBoundingClientRect();
    const { x, y } = drag;
    if (x >= box.left && x <= box.right) {
      const top = Math.max(0, box.top), bottom = Math.min(innerHeight, box.bottom);
      const step = y < top + 36 ? -9 : y > bottom - 36 ? 9 : 0;
      if (step) {
        const previous = panel.scrollTop;
        panel.scrollTop += step;
        if (previous === panel.scrollTop) window.scrollBy(0, step);
        highlight();
      }
    }
    drag.frame = requestAnimationFrame(scroll);
  }

  function finish(apply = false) {
    if (!drag) return;
    const { element, source, copy, drop, badge, pointerId, timer, frame } = drag;
    drag = null;
    if (!badge) return;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    if (tree.hasPointerCapture(pointerId)) tree.releasePointerCapture(pointerId);
    if (drop) delete drop.mark.dataset.drop;
    element.classList.remove('drag-source');
    tree.querySelectorAll('.drop-preview').forEach(item => item.remove());
    badge.remove();
    document.body.classList.remove('tree-dragging');
    if (apply && drop) commit(source, drop.target, copy);
  }

  tree.addEventListener('pointerdown', event => {
    if (drag || event.button !== 0 || !event.isPrimary || event.pointerType === 'touch') return;
    if (event.target.closest('.line-actions, .tree-editor, .add-line, .manage-node, #projectActions')) return;
    const element = event.target.closest('[data-kind]');
    if (!element) return;
    const source = describe(element);
    if (source.kind === 'node' && !source.node) return;
    const label = element.querySelector('.line-title')?.textContent ?? [...element.childNodes].find(n => n.nodeType === Node.TEXT_NODE)?.textContent;
    drag = { element, source, label: label || element.textContent, pointerId: event.pointerId,
      x: event.clientX, y: event.clientY };
  });
  document.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!(event.buttons & 1)) return finish();
    if (!drag.badge) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
      tree.setPointerCapture(event.pointerId);
      drag.element.classList.add('drag-source');
      drag.badge = document.createElement('div');
      drag.badge.className = 'tree-badge';
      document.body.append(drag.badge);
      document.body.classList.add('tree-dragging');
      drag.frame = requestAnimationFrame(scroll);
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.copy = event.ctrlKey;
    highlight();
  });
  document.addEventListener('pointerup', event => {
    if (drag?.pointerId !== event.pointerId) return;
    if (drag.badge) {
      drag.copy = event.ctrlKey;
      drag.x = event.clientX;
      drag.y = event.clientY;
      highlight();
    }
    finish(true);
  });
  function keyboard(event) {
    if (!drag?.badge) return;
    if (event.key === 'Escape') finish();
    else if (event.key === 'Control') {
      drag.copy = event.ctrlKey;
      highlight();
    }
  }
  document.addEventListener('keydown', keyboard);
  document.addEventListener('keyup', keyboard);
  tree.addEventListener('lostpointercapture', () => finish());
  document.addEventListener('pointercancel', () => finish());
  window.addEventListener('blur', () => finish());
}
