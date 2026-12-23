import { decodeFile, prepareImport } from '../io/files.js';
import { projectFile, readProjectText, writeProject } from '../io/projectFile.js';
import { downloadText } from './download.js';

const byId = id => document.getElementById(id);
const types = [{ description: 'Проект PipeFlow', accept: { 'application/json': ['.pipeflow'] } }];

export function initProjectFiles({ project, current, replace, remove, persist, notice, initial }) {
  // Доступ к файлам действует только в текущем сеансе.
  const links = new Map();
  const errors = new Map();
  const dialog = byId('closeDialog');
  let busy = false;

  function status(item) {
    const link = links.get(item.id);
    if (errors.has(item.id)) return ['!', errors.get(item.id), 'error'];
    if (!link) return ['○', 'Файл не подключён', 'local'];
    if (link.snapshot !== JSON.stringify(item)) return ['●', 'Есть изменения после сохранения · ' + link.name, 'changed'];
    return ['✓', 'Сохранено · ' + link.name, 'saved'];
  }

  function paint() {
    const items = new Map(current().projects.map(item => [item.id, item]));
    for (const button of document.querySelectorAll('#projectTree .project-node')) {
      const item = items.get(button.dataset.project);
      if (!item) continue;
      const [symbol, title, kind] = status(item);
      const mark = button.querySelector('i') ?? document.createElement('i');
      mark.textContent = symbol;
      mark.className = 'file-mark ' + kind;
      mark.title = title;
      mark.setAttribute('aria-label', title);
      button.append(mark);
    }
    byId('diskState').textContent = 'Файл проекта · ' + status(project())[1];
    byId('fileStatus').textContent = project().name + ' · ' + status(project())[1]
      + ' · Автосохранение в браузере не обновляет файл.';
  }

  function reset() {
    links.clear();
    errors.clear();
  }

  function close(item) {
    links.delete(item.id);
    errors.delete(item.id);
    dialog.close();
    remove();
  }

  function fallback(raw, name) {
    downloadText(raw, 'application/json', name);
    notice('Проект передан браузеру. Проверьте копию в загрузках перед закрытием.', true);
  }

  async function save(as, closing = false) {
    if (busy) return;
    busy = true;
    const item = project();
    const snapshot = JSON.stringify(item);
    const previous = links.get(item.id);
    const name = item.name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 100) + '.pipeflow';
    if (closing) dialog.close();
    try {
      const raw = projectFile(item);
      let handle = !as && previous?.handle;
      let expected = previous?.raw;
      if (!handle) {
        if (!window.showSaveFilePicker) return fallback(raw, name);
        handle = await window.showSaveFilePicker({ types, suggestedName: name });
        for (const [id, link] of links) {
          if (!link.handle || !await handle.isSameEntry(link.handle)) continue;
          if (id !== item.id) throw new Error('Файл уже открыт в другом проекте.');
          if (as) throw new Error('Для копии укажите другое имя.');
        }
        if (!previous?.handle || !await handle.isSameEntry(previous.handle)) {
          const file = await handle.getFile();
          expected = undefined;
          if (file.size) {
            expected = await readProjectText(file);
            const existing = decodeFile(expected, initial);
            if (existing.project?.id !== item.id || existing.project.revision !== item.revision || as) {
              throw new Error('Файл занят другой версией или проектом. Укажите новое имя.');
            }
            if (!confirm('Заменить содержимое «' + handle.name + '» текущим проектом?')) return;
          }
        }
      }
      await writeProject(handle, raw, expected);
      if (project() !== item) return;
      const unchanged = snapshot === JSON.stringify(item);
      const saved = JSON.parse(raw).project;
      item.revision = saved.revision;
      item.appVersion = saved.appVersion;
      links.set(item.id, { handle, name: handle.name, raw, snapshot: JSON.stringify(saved) });
      errors.delete(item.id);
      persist(true, false);
      if (closing && unchanged) close(item);
      notice(unchanged ? 'Проект сохранён · ' + handle.name : 'Файл записан. Остались новые изменения.');
    } catch (error) {
      if (error.name === 'AbortError') return;
      const message = 'Запись не выполнена. ' + (error instanceof DOMException
        ? 'Проверьте доступ к файлу и не открыт ли он для записи в другом приложении.' : error.message);
      errors.set(item.id, message);
      notice(message, true);
      if (confirm(message + '\nСкачать отдельную копию .pipeflow?')) {
        try { fallback(projectFile(item), name); } catch (e) { notice(e.message, true); }
      }
    } finally {
      busy = false;
      paint();
    }
  }

  const input = byId('projectInput');
  function choose() {
    input.value = '';
    input.click();
  }
  async function open(file) {
    if (busy) return;
    busy = true;
    try {
      let handle;
      if (!file) {
        if (!window.showOpenFilePicker) return choose();
        try {
          [handle] = await window.showOpenFilePicker({
            types: [{ description: 'Проект PipeFlow', accept: { 'application/json': ['.pipeflow', '.json'] } }],
          });
        } catch (error) {
          if (error.name === 'AbortError') return;
          return choose();
        }
        file = await handle.getFile();
      }
      const raw = await readProjectText(file);
      const incoming = decodeFile(raw, initial);
      if (incoming.application === 'pipeflow-node') throw new Error('Выберите «Обмен расчётами» → «Импорт узла».');
      if (incoming.application === 'pipeflow-workspace') {
        if (!confirm('Добавить проекты из копии (' + incoming.projects.length + ')? Открытые проекты сохранятся. При совпадении будет создана копия.')) return;
        replace(prepareImport(current(), incoming));
        notice('Проекты добавлены. Сверьте пересчёт и прежний выбор.');
        return;
      }
      if (!incoming.project) throw new Error('Для загрузки линий выберите «Обмен расчётами» → «Импорт трубопровода».');
      const duplicate = current().projects.some(p => p.id === incoming.project.id);
      if (duplicate && !confirm('Проект с этим идентификатором уже открыт. Добавить независимую копию?')) return;
      const next = prepareImport(current(), incoming);
      replace(next);
      if (!duplicate) {
        links.set(project().id, { handle: /\.pipeflow$/i.test(file.name) ? handle : null,
          name: file.name, raw, snapshot: JSON.stringify(project()) });
      }
      notice('Проект открыт. Сверьте пересчёт и прежний выбор.');
    } catch (error) {
      notice('Проект не открыт. ' + (error instanceof DOMException || error instanceof TypeError
        ? 'Проверьте доступ к файлу, его структуру и кодировку UTF-8.' : error.message), true);
    } finally {
      busy = false;
      paint();
    }
  }

  byId('fileOpen').onclick = () => open();
  input.onchange = () => { if (input.files.length) open(input.files[0]); };
  byId('fileNew').onclick = () => byId('newProject').click();
  byId('fileSave').onclick = () => save(false);
  byId('fileAs').onclick = () => save(true);
  byId('fileClose').onclick = byId('closeProject').onclick = () => {
    if (busy) return;
    const item = project();
    const saved = status(item)[2] === 'saved';
    byId('closeTitle').textContent = 'Закрыть «' + item.name + '»?';
    byId('closeInfo').textContent = 'Проект и черновик исчезнут из браузера. Файл на диске останется.'
      + (saved ? '' : ' Несохранённые данные будут потеряны.');
    byId('closeSave').hidden = saved;
    byId('closeDiscard').textContent = saved ? 'Закрыть проект' : 'Закрыть без сохранения';
    byId('closeDiscard').onclick = () => close(item);
    byId('closeSave').onclick = () => save(false, true);
    dialog.showModal();
  };
  byId('closeCancel').onclick = () => dialog.close();
  document.addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey) || event.code !== 'KeyS' || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    if (!event.repeat) save(event.shiftKey);
  });
  return { paint, reset };
}
