import { encode, readCalculation } from '../io/files.js';
import { readProjectText, writeProject } from '../io/projectFile.js';
import { newProject, workspace } from '../projects/workspace.js';
import { downloadText } from './download.js';

const byId = id => document.getElementById(id);
const types = [{ description: 'Расчёт PipeFlow', accept: { 'application/json': ['.pipeflow'] } }];

export function initProjectFiles({ project, current, replace, remove, notice, initial }) {
  const dialog = byId('closeDialog');
  const input = byId('projectInput');
  byId('fileMenu').ontoggle = event => {
    if (!event.target.open) {
      for (const section of byId('transfers').querySelectorAll('details')) section.open = false;
    }
  };
  let link = null;
  let busy = false;
  let failed = false;

  function clean() {
    return link && !failed && link.snapshot === JSON.stringify(current());
  }

  function paint() {
    const disk = byId('diskState');
    const storage = byId('browserState').textContent;
    const name = link?.name ?? 'Новый расчёт';
    const changed = link && !clean();
    disk.setAttribute('aria-label', name + '. ' + (failed ? 'Ошибка записи' : changed ? 'Есть изменения' : link?.handle ? 'Файл сохранён' : 'Нет прямой записи') + '. ' + storage);
    disk.textContent = failed ? '⚠ Ошибка записи · ' + name
      : storage === 'Только в памяти' ? '⚠ ' + name + ' · Нет автосохранения'
      : !link ? '○ Новый расчёт · ' + (storage === 'Сохранено в браузере' ? 'Только в браузере' : storage)
      : changed ? '● ' + name : link.handle ? '✓ ' + name : '○ ' + name + ' · Без прямой записи';
    disk.parentElement.title = (changed ? 'Есть изменения в расчёте. ' : '') + storage
      + '. Автосохранение в браузере не обновляет файл. Для записи нажмите Ctrl+S.';
  }

  function download(raw, name) {
    downloadText(raw, 'application/json', name);
    notice('Проверьте файл в загрузках. Автоматически подтвердить запись нельзя.', true);
  }

  async function save(as, afterSave) {
    if (busy) return;
    busy = true;
    const name = link?.name ?? 'Расчёт.pipeflow';
    try {
      const raw = encode(current());
      let handle = !as && link?.handle;
      let expected = link?.raw;
      if (!handle) {
        if (!window.showSaveFilePicker) return download(raw, name);
        handle = await window.showSaveFilePicker({ types, suggestedName: name });
        // Без проверенной привязки не заменяем непустой файл, включая прежние форматы.
        if ((await handle.getFile()).size || (link?.handle && await handle.isSameEntry(link.handle))) {
          throw new Error('Для нового файла выберите свободное имя.');
        }
        expected = undefined;
      }
      await writeProject(handle, raw, expected);
      link = { handle, name: handle.name, raw, snapshot: raw };
      failed = false;
      if (!clean()) return notice('Файл записан. Остались новые изменения.', true);
      afterSave?.();
    } catch (error) {
      if (error.name === 'AbortError') return;
      failed = true;
      const message = 'Запись не выполнена. ' + (error instanceof DOMException
        ? 'Проверьте доступ к файлу.' : error.message);
      notice(message, true);
      if (confirm(message + '\nСкачать отдельную копию .pipeflow?')) {
        try { download(encode(current()), name); } catch (e) { notice(e.message, true); }
      }
    } finally {
      busy = false;
      paint();
    }
  }

  function switchTo(title, next, nextLink = null, converted = false) {
    const apply = () => {
      link = nextLink;
      failed = false;
      replace(next);
      if (converted) notice('Сохраните расчёт под новым именем. Исходный файл останется без изменений.');
    };
    if (clean()) return apply();
    byId('closeTitle').textContent = title;
    byId('closeInfo').textContent = 'Все текущие проекты и черновики будут заменены. Сохранить расчёт в файл перед продолжением?';
    byId('closeSave').textContent = 'Сохранить и продолжить';
    byId('closeDiscard').textContent = 'Продолжить без сохранения';
    byId('closeDiscard').onclick = () => { dialog.close(); apply(); };
    byId('closeSave').onclick = () => { dialog.close(); save(false, apply); };
    dialog.showModal();
  }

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
            types: [{ description: 'Расчёт PipeFlow', accept: { 'application/json': ['.pipeflow', '.pfbackup', '.json'] } }],
          });
        } catch (error) {
          if (error.name === 'AbortError') return;
          return choose();
        }
        if (link?.handle && await handle.isSameEntry(link.handle)) {
          return notice('Этот файл уже открыт. Чтобы перечитать его, сначала создайте новый расчёт.', true);
        }
        file = await handle.getFile();
      }
      const raw = await readProjectText(file);
      const { state, legacy } = readCalculation(raw, initial);
      const nextLink = !legacy && /\.pipeflow$/i.test(file.name)
        ? { handle, name: file.name, raw, snapshot: JSON.stringify(state) } : null;
      switchTo('Открыть «' + file.name + '»?', state, nextLink, !nextLink);
    } catch (error) {
      notice('Расчёт не открыт. ' + (error instanceof DOMException || error instanceof TypeError
        ? 'Проверьте доступ, структуру и кодировку UTF-8.' : error.message), true);
    } finally {
      busy = false;
      paint();
    }
  }

  byId('fileOpen').onclick = () => open();
  input.onchange = () => { if (input.files.length) open(input.files[0]); };
  byId('fileSave').onclick = () => save(false);
  byId('fileAs').onclick = () => save(true);
  byId('fileNew').onclick = () => {
    if (!busy) switchTo('Создать новый расчёт?', workspace(newProject('Первый проект', initial)));
  };
  function removeProject() {
    if (!busy && confirm('Удалить проект «' + project().name + '» со всеми трубопроводами и черновиком из расчёта?')) remove();
  }
  byId('closeCancel').onclick = () => dialog.close();
  document.addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey) || event.code !== 'KeyS' || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    if (!event.repeat) save(event.shiftKey);
  });
  return { paint, removeProject };
}
