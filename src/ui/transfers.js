import { decodeFile, encode, exportDocument, maxBytes, prepareImport } from '../io/files.js';
import { activeProject } from '../projects/workspace.js';
import { downloadText } from './download.js';

const byId = id => document.getElementById(id);

export function initTransfers({ current, getResult, initial, replace, notice }) {
  for (const [id, kind] of [['save', 'calculation'], ['saveProject', 'project'], ['exportLibrary', 'workspace']]) {
    byId(id).onclick = () => {
      try {
        const date = new Date();
        const title = kind === 'workspace' ? 'Все проекты' : activeProject(current()).name;
        const file = 'PipeFlow-' + title.replace(/[^а-яёa-z0-9 _-]/gi, '_').slice(0, 80) + '-' + kind + '-' + date.toISOString().slice(0, 10);
        downloadText(encode(exportDocument(current(), kind, getResult())), 'application/json', file + '.json');
        if (kind === 'workspace') {
          byId(id).dispatchEvent(new Event('exported'));
          const stamp = date.toLocaleString('ru');
          byId('lastBackup').textContent = 'Последняя выгрузка всех проектов · ' + stamp;
          try { localStorage.setItem('pipeflow-export-date', stamp); } catch { /* Хранилище недоступно. */ }
        }
        notice('Файл передан браузеру. Проверьте сохранённую копию в загрузках.');
      } catch (error) {
        notice('Выгрузка не выполнена. ' + error.message, true);
      }
    };
  }

  try {
    const stamp = localStorage.getItem('pipeflow-export-date');
    if (stamp) byId('lastBackup').textContent = 'Последняя выгрузка всех проектов · ' + stamp;
  } catch { /* Хранилище недоступно. */ }
  const input = byId('load');
  let restore = false;
  function choose(replaceAll) {
    restore = replaceAll;
    input.value = '';
    input.click();
  }
  byId('importFile').onclick = () => choose(false);
  byId('restoreFile').onclick = () => choose(true);
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    const replaceAll = restore;
    try {
      if (file.size > maxBytes) throw new Error('Файл превышает 10 000 000 байт.');
      const raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      const incoming = decodeFile(raw, initial);
      const next = prepareImport(current(), incoming, replaceAll);
      const count = incoming.projects?.length ?? 1;
      let question = 'Добавить проектов — ' + count + '? При совпадении идентификатора будет создана копия.';
      if (replaceAll) {
        question = 'Заменить ВСЕ текущие проекты и черновики резервной копией? Проектов в файле — ' + count
          + '. Убедитесь, что скачали прежнюю копию.';
      } else if (incoming.application === 'pipeflow-library') {
        const countLines = state => state.projects.find(p => p.id === state.activeProjectId).pipelines.length;
        const added = countLines(next) - countLines(current());
        if (!added) return notice('В реестре нет новых линий.');
        question = 'Добавить в текущий проект линий — ' + added + '? Черновик сохранится.';
      } else if (incoming.application === 'pipeflow-calculation') {
        question = 'Заменить текущий черновик расчётом из файла? Сохранённые линии останутся в проекте.';
      }
      if (!confirm(question)) return;
      replace(next, replaceAll);
      notice('Файл открыт. Сверьте пересчёт и прежний выбор перед сохранением.');
    } catch (error) {
      notice('Файл не открыт. ' + (error instanceof TypeError ? 'Проверьте структуру и кодировку UTF-8.' : error.message), true);
    }
  };
}
