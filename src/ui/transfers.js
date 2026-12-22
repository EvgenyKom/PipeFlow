import { decodeFile, encode, exportDocument, prepareImport } from '../io/files.js';
import { readProjectText } from '../io/projectFile.js';
import { activeProject } from '../projects/workspace.js';
import { downloadText } from './download.js';

const byId = id => document.getElementById(id);

export function initTransfers({ current, getResult, initial, replace, notice }) {
  for (const [id, kind] of [['save', 'calculation'], ['exportLibrary', 'workspace']]) {
    byId(id).onclick = () => {
      try {
        const date = new Date();
        const state = current();
        const backup = kind === 'workspace';
        const title = backup ? 'Все проекты' : activeProject(state).draft.values.name.trim() || 'Трубопровод';
        const name = title.replace(/[^а-яёa-z0-9 _-]/gi, '_').slice(0, 80);
        const day = date.toLocaleDateString('sv-SE');
        const file = 'PipeFlow-' + name + '-' + day + (backup ? '.pfbackup' : '.pfline');
        downloadText(encode(exportDocument(state, kind, getResult())), 'application/octet-stream', file);
        if (backup) {
          byId(id).dispatchEvent(new Event('exported'));
          const stamp = date.toLocaleString('ru');
          byId('lastBackup').textContent = 'Последняя резервная копия · ' + stamp;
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
    if (stamp) byId('lastBackup').textContent = 'Последняя резервная копия · ' + stamp;
  } catch { /* Хранилище недоступно. */ }
  function bindInput(buttonId, inputId, replaceAll) {
    const input = byId(inputId);
    byId(buttonId).onclick = () => {
      input.value = '';
      input.click();
    };
    input.onchange = () => {
      if (input.files.length) importFile(input.files[0], replaceAll);
    };
  }
  bindInput('importFile', 'load', false);
  bindInput('restoreFile', 'backupInput', true);

  async function importFile(file, replaceAll) {
    try {
      const incoming = decodeFile(await readProjectText(file), initial);
      if (incoming.application === 'pipeflow-node') throw new Error('Выберите «Обмен расчётами» → «Импорт узла».');
      if (!replaceAll && !['pipeflow-calculation', 'pipeflow-library'].includes(incoming.application)) {
        throw new Error('Для добавления проектов выберите «Открыть проект», для полной замены — «Восстановить все проекты».');
      }
      const next = prepareImport(current(), incoming, replaceAll);
      let question;
      if (replaceAll) {
        question = 'Заменить ВСЕ текущие проекты и черновики резервной копией? Проектов в файле — ' + incoming.projects.length
          + '. Убедитесь, что скачали прежнюю копию.';
      } else if (incoming.application === 'pipeflow-library') {
        const countLines = state => state.projects.find(p => p.id === state.activeProjectId).pipelines.length;
        const added = countLines(next) - countLines(current());
        if (!added) return notice('В реестре нет новых линий.');
        question = 'Добавить в текущий проект линий — ' + added + '? Черновик сохранится.';
      } else {
        question = 'Заменить текущий черновик расчётом из файла? Сохранённые линии останутся в проекте.';
      }
      if (!confirm(question)) return;
      replace(next, replaceAll);
      notice(replaceAll ? 'Проекты и черновики восстановлены.' : 'Файл открыт. Сверьте пересчёт и прежний выбор перед сохранением.');
    } catch (error) {
      notice('Файл не открыт. ' + (error instanceof TypeError ? 'Проверьте структуру и кодировку UTF-8.' : error.message), true);
    }
  }
}
