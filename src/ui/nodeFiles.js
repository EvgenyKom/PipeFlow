import { decodeFile, encode } from '../io/files.js';
import { nodeDocument, planNodeImport, prepareNodeImport } from '../io/nodeFile.js';
import { readProjectText } from '../io/projectFile.js';
import { maxLines, projectAtmosphere, projectNodes } from '../projects/workspace.js';
import { differs } from './projectAtmosphere.js';
import { needsReview } from '../reports/noticeLevels.js';
import { downloadText } from './download.js';
import { scheduleRow } from './schedule.js';

const byId = id => document.getElementById(id);

export function initNodeFiles({ current, project, initial, adapter, accept, notice }) {
  const dialog = byId('nodeTransferDialog');
  const form = byId('nodeTransfer');
  const select = byId('exportNodeName');
  const mode = byId('nodeImportMode');
  const info = byId('nodeTransferInfo');
  const summary = byId('nodeTransferSummary');
  const review = byId('nodeReview');
  const error = byId('nodeTransferError');
  const apply = byId('applyNodeTransfer');
  const input = byId('nodeInput');

  let operation = 0;
  dialog.onclose = () => {
    if (dialog.open) return;
    form.onsubmit = mode.onchange = select.onchange = null;
    byId('nodeReviewList').replaceChildren();
    input.value = '';
  };

  function open(importing) {
    operation++;
    byId('nodeTransferTitle').textContent = importing ? 'Импорт узла' : 'Экспорт узла';
    byId('exportNodeLabel').hidden = importing;
    byId('nodeImportLabel').hidden = true;
    mode.value = 'copy';
    info.textContent = '';
    summary.textContent = '';
    review.hidden = error.hidden = true;
    review.open = false;
    apply.disabled = importing;
    apply.textContent = importing ? 'Добавить узел' : 'Скачать .pfnode';
    form.onsubmit = event => event.preventDefault();
    dialog.showModal();
  }

  function onApply(action) {
    form.onsubmit = event => {
      event.preventDefault();
      try {
        action();
        dialog.close();
      } catch (reason) {
        error.textContent = reason.message;
        error.hidden = false;
      }
    };
  }

  function exportNode(name) {
    const names = projectNodes(project());
    if (!names.length) return notice('В проекте нет технологических узлов. Создайте узел в левом меню.');
    select.replaceChildren(...names.map(item => new Option(item, item)));
    if (names.includes(name)) select.value = name;
    open(false);
    select.onchange = () => {
      error.hidden = true;
      const data = nodeDocument(project(), select.value);
      info.textContent = 'Сохранённых трубопроводов — ' + data.pipelines.length + '. Черновик в файл не входит.';
      onApply(() => {
        const title = data.name.replace(/[^а-яёa-z0-9 _-]/gi, '_').slice(0, 80);
        downloadText(encode(data), 'application/octet-stream', 'PipeFlow-' + title + '.pfnode');
        notice('Файл узла передан браузеру. Проверьте загрузки.');
      });
    };
    select.onchange();
  }

  function preview(data, rows) {
    const merge = mode.value === 'merge';
    const plan = planNodeImport(project(), data, merge);
    byId('nodeImportLabel').hidden = !plan.exists;
    const combining = merge && plan.exists;
    const empty = combining && !plan.added.length;
    const atmosphere = projectAtmosphere(project());
    const remarks = [];
    const conflicts = new Set(plan.conflicts);
    const skipped = new Set(plan.skipped);
    let warnings = 0;
    for (const { line, cells, level } of rows) {
      const values = line.calculation.values;
      const notes = [];
      if (skipped.has(line)) notes.push('Совпадает, будет пропущена.');
      if (conflicts.has(line)) notes.push('Имя совпадает. Оба трубопровода сохранятся.');
      if (differs(line.calculation, atmosphere)) notes.push('Атмосферное давление отличается от проекта — ' + values.atm + ' кПа.');
      if (level !== 'ok') notes.push(cells.at(-1));
      if (needsReview(level)) warnings++;
      if (notes.length) {
        const item = document.createElement('li');
        item.textContent = (values.name || 'Без названия') + ' — ' + notes.join(' ');
        remarks.push(item);
      }
    }
    byId('nodeReviewList').replaceChildren(...remarks);
    byId('nodeReviewTitle').textContent = 'Подробности по трубопроводам (' + remarks.length + ')';
    review.hidden = !remarks.length;
    review.open = Boolean(plan.conflicts.length || warnings);
    summary.textContent = (combining ? 'Добавится трубопроводов — ' + plan.added.length
      + '. Пропущено совпадений — ' + plan.skipped.length + '.'
      : 'Новый узел «' + plan.name + '».')
      + (plan.conflicts.length ? ' Одинаковых имён — ' + plan.conflicts.length + '. Обе версии сохранятся.' : '')
      + (warnings ? ' Проверить после пересчёта — ' + warnings + '.' : '');
    error.hidden = !plan.exceedsLimit;
    error.textContent = plan.exceedsLimit ? 'В проекте допускается до ' + maxLines + ' трубопроводов.' : '';
    apply.disabled = empty || plan.exceedsLimit;
    apply.textContent = combining ? 'Объединить' : plan.exists ? 'Создать копию' : 'Добавить узел';
    onApply(() => {
      const next = prepareNodeImport(current(), data, merge);
      accept(next, plan.name);
      notice('Узел «' + plan.name + '». Добавлено трубопроводов — ' + plan.added.length + '. Сохраните расчёт в файл.');
    });
  }

  byId('cancelNodeTransfer').onclick = () => dialog.close();
  byId('exportNode').onclick = () => exportNode(project().draft.values.pipeSystem.trim());
  byId('importNode').onclick = () => {
    input.value = '';
    input.click();
  };
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    open(true);
    const token = operation;
    const active = () => token === operation && dialog.open;
    info.textContent = 'Проверка файла и пересчёт трубопроводов…';
    try {
      const data = decodeFile(await readProjectText(file), initial);
      if (!active()) return;
      if (data.application !== 'pipeflow-node') throw new Error('Выберите файл технологического узла .pfnode.');
      const rows = [];
      for (const line of data.pipelines) {
        rows.push(await scheduleRow(line, adapter));
        if (rows.length % 20 === 0) await new Promise(resolve => setTimeout(resolve, 0));
        if (!active()) return;
      }
      info.textContent = 'Узел «' + data.name + '» → проект «' + project().name + '». Трубопроводов в файле — '
        + rows.length + '. Черновик проекта и исходные давления трубопроводов сохранятся.';
      mode.onchange = () => preview(data, rows);
      preview(data, rows);
    } catch (reason) {
      if (!active()) return;
      dialog.close();
      notice('Узел не импортирован. ' + (reason instanceof TypeError ? 'Проверьте структуру и кодировку файла.' : reason.message), true);
    }
  };
}
