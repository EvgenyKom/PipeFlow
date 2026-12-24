import { decodeFile, encode, exportDocument, prepareImport } from '../io/files.js';
import { projectFile, readProjectText } from '../io/projectFile.js';
import { activeProject } from '../projects/workspace.js';
import { downloadText } from './download.js';

const byId = id => document.getElementById(id);

export function initTransfers({ current, getResult, initial, replace, notice }) {
  function send(projectOnly) {
    try {
      const state = current();
      const project = activeProject(state);
      const title = projectOnly ? project.name : project.draft.values.name.trim() || 'Трубопровод';
      const name = title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 100);
      const raw = projectOnly ? projectFile(project) : encode(exportDocument(state, 'calculation', getResult()));
      downloadText(raw, 'application/octet-stream', name + (projectOnly ? '.pfproject' : '.pfline'));
      notice('Файл передан браузеру. Проверьте копию в загрузках.');
    } catch (error) {
      notice('Выгрузка не выполнена. ' + error.message, true);
    }
  }
  byId('exportProject').onclick = () => send(true);
  byId('save').onclick = () => send(false);

  function bindInput(buttonId, inputId, projects) {
    const input = byId(inputId);
    byId(buttonId).onclick = () => {
      input.value = '';
      input.click();
    };
    input.onchange = () => {
      if (input.files.length) importFile(input.files[0], projects);
    };
  }
  bindInput('importFile', 'load', false);
  bindInput('importProject', 'importProjectInput', true);

  async function importFile(file, projects) {
    try {
      const target = activeProject(current());
      const incoming = decodeFile(await readProjectText(file), initial);
      if (target !== activeProject(current())) throw new Error('Проект изменился. Повторите импорт.');
      const allowed = projects ? ['pipeflow-project', 'pipeflow-workspace'] : ['pipeflow-calculation', 'pipeflow-library'];
      if (!allowed.includes(incoming.application)) throw new Error('Тип файла не соответствует выбранной команде импорта.');
      const next = prepareImport(current(), incoming);
      let question;
      if (projects) {
        const items = incoming.projects ?? [incoming.project];
        const duplicate = items.some(item => current().projects.some(p => p.id === item.id));
        question = 'Добавить в расчёт ' + (items.length === 1 ? 'проект «' + items[0].name + '»' : 'проектов — ' + items.length)
          + '?' + (duplicate ? ' Для совпадающих идентификаторов будут созданы независимые копии.' : '');
      } else if (incoming.application === 'pipeflow-library') {
        const added = activeProject(next).pipelines.length - target.pipelines.length;
        if (!added) return notice('В файле нет новых трубопроводов.');
        question = 'Добавить в текущий проект трубопроводов — ' + added + '? Черновик сохранится.';
      } else {
        question = 'Заменить текущий черновик трубопроводом из файла? Сохранённые трубопроводы останутся в проекте.';
      }
      if (!confirm(question)) return;
      replace(next);
      notice('Импорт выполнен. Сверьте пересчёт и прежний выбор перед сохранением.');
    } catch (error) {
      notice('Импорт не выполнен. ' + (error instanceof TypeError ? 'Проверьте структуру и кодировку UTF-8.' : error.message), true);
    }
  }
}
