import { encode, decodeWorkspace } from '../io/files.js';

export const storageKey = 'pipeflow-workspace-v1';

// При ошибке чтения или чужой записи не затираем существующую копию.
export function localWorkspace(getStorage) {
  let previous;
  let blocked = 'Хранилище ещё не прочитано.';

  function load() {
    try {
      previous = getStorage().getItem(storageKey);
    } catch {
      blocked = 'Нет доступа к хранилищу браузера.';
      return { error: blocked };
    }
    try {
      const state = previous === null ? null : decodeWorkspace(previous);
      blocked = '';
      return { state };
    } catch {
      blocked = 'Хранилище повреждено или имеет другую версию. Исходная запись защищена.';
      return { error: blocked };
    }
  }

  function conflict() {
    blocked = 'Проекты изменились в другой вкладке. Скачайте копию и обновите страницу.';
    return blocked;
  }

  function save(state) {
    if (blocked) return blocked;
    let text;
    try {
      text = encode(state);
    } catch (error) {
      return error.message;
    }
    try {
      const storage = getStorage();
      if (storage.getItem(storageKey) !== previous) return conflict();
      storage.setItem(storageKey, text);
      previous = text;
      return '';
    } catch {
      return 'Запись в браузер не выполнена. Проверьте доступ и свободное место.';
    }
  }

  function changed(event) {
    if (event.key !== storageKey && event.key !== null) return '';
    if (event.newValue === previous) return '';
    return conflict();
  }

  return { load, save, changed };
}
