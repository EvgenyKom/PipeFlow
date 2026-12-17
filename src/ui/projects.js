import './styles/projects.css';
import {
  activeProject, activeLine, newProject, workspace, openLine, deleteLine, saveLine, sameCalculation, sameInput, dirtyDraft, maxProjects,
} from '../projects/workspace.js';
import { localWorkspace } from '../storage/localWorkspace.js';
import { maxFieldLength, oversizedFields } from '../projects/fields.js';
import { encode } from '../io/files.js';
import { compareSaved, renderLibrary } from './library.js';
import { initTransfers } from './transfers.js';

const byId = id => document.getElementById(id);

function message(id, text) {
  byId(id).textContent = text;
  byId(id).hidden = !text;
}

function notice(text) {
  message('projectNotice', text);
}

export function initProjects({ form, read, sync, calculate, setProject }) {
  const initial = { values: read(), manualPipeId: null, atmLocked: true };
  const blank = structuredClone(initial);
  blank.values.name = 'Новый трубопровод';
  const store = localWorkspace(() => window.localStorage);
  const loaded = store.load();
  let state = loaded.state ?? workspace(newProject('Первый проект', initial));
  const project = () => activeProject(state);
  let result = null;
  let comparison = {};
  let timer;
  let pending = false;
  let storageError = loaded.error ?? '';

  function storageStatus(error, advice = 'Скачайте JSON до закрытия страницы.') {
    storageError = error;
    message('storageWarning', error && error + ' Изменения только в памяти. ' + advice);
  }
  function flush() {
    clearTimeout(timer);
    if (!pending) return;
    pending = false;
    const invalid = state.projects.find(item => oversizedFields(item.draft.values).length);
    if (invalid) {
      storageStatus('Запись приостановлена.', 'В проекте «' + invalid.name
        + '» сократите поля черновика до ' + maxFieldLength + ' символов для записи и выгрузки копии.');
      return;
    }
    storageStatus(store.save(state));
  }
  function persist(immediate = false, touch = true) {
    if (touch) project().updatedAt = new Date().toISOString();
    pending = true;
    clearTimeout(timer);
    if (immediate) flush();
    else {
      timer = setTimeout(flush, 350);
    }
  }
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  window.addEventListener('storage', event => {
    const error = store.changed(event);
    if (error) storageStatus(error);
  });
  window.addEventListener('beforeunload', event => {
    flush();
    if (storageError) {
      event.preventDefault();
      event.returnValue = true;
    }
  });

  function dirty() {
    return dirtyDraft(project(), initial, blank);
  }

  function showDraft(response) {
    result = response;
    const line = activeLine(project());
    const isDirty = dirty();
    byId('savePipe').disabled = !result;
    byId('savePipe').textContent = line?.summary.legacy ? 'Сохранить копию' : line ? 'Обновить линию' : 'Сохранить линию';
    byId('draftState').textContent = line && isDirty ? 'Есть несохранённые изменения' : '';
    byId('discard').hidden = !line || !isDirty;
    comparison = compareSaved(project(), result);
    if (line && comparison.mismatch) byId('savePipe').textContent = 'Сохранить копию';
    message('comparison', comparison.messages.join(' '));
  }

  function recalculate(choice = project().draft.manualPipeId) {
    const draft = project().draft;
    const next = { ...draft, values: read(), atmLocked: byId('atmLocked').checked, manualPipeId: choice };
    if (!sameInput(draft, next)) {
      if (!sameCalculation(draft, next)) delete next.referenceSummary;
      project().draft = next;
      notice('');
      persist();
    }
    showDraft(null);
    return calculate(next.values, next.manualPipeId, byId('stoOverride').checked);
  }

  function complete(response) {
    const draft = project().draft;
    if (response.selectionMode === 'automatic' && draft.manualPipeId && !draft.original
        && activeLine(project())?.calculation.manualPipeId !== draft.manualPipeId) {
      draft.manualPipeId = null;
      persist();
    }
    showDraft(response);
  }

  function choose(id) {
    if (comparison.missing && !confirm('Подтвердить замену прежнего размера в черновике? Исходный расчёт сохранится.')) return;
    return recalculate(id);
  }

  function allowDiscard() {
    return !dirty() || confirm('Заменить текущий черновик? Изменения, не внесённые в реестр, будут потеряны.');
  }

  function list() {
    const current = project();
    renderLibrary(current, line => {
      if (!allowDiscard()) return;
      openLine(current, line);
      activate();
    }, line => {
      if (!confirm('Удалить из реестра линию «' + line.calculation.values.name + '»?')) return;
      deleteLine(current, line.id);
      persist(true);
      refresh();
      showDraft(result);
    });
  }

  function refresh() {
    setProject(project());
    byId('projectSelect').replaceChildren(...state.projects.map(item =>
      new Option(item.name + ' · ' + item.pipelines.length, item.id, false, item.id === state.activeProjectId)));
    byId('projectDescription').textContent = [project().object, project().comment].filter(Boolean).join(' · ');
    list();
  }

  function activate(write = true, touch = true) {
    byId('stoOverride').checked = false;
    const draft = project().draft;
    for (const [id, value] of Object.entries(draft.values)) form.elements.namedItem(id).value = value;
    byId('atmLocked').checked = draft.atmLocked;
    byId('atmDetails').open = !draft.atmLocked;
    byId('diameterFilter').value = '';
    byId('onlyPass').checked = true;
    byId('librarySearch').value = '';
    notice('');
    sync();
    refresh();
    recalculate();
    if (write) persist(true, touch);
  }

  byId('librarySearch').oninput = list;
  byId('projectSelect').onchange = event => {
    state.activeProjectId = event.target.value;
    activate(true, false);
  };
  byId('discard').onclick = () => {
    if (!allowDiscard()) return;
    openLine(project(), activeLine(project()));
    activate();
  };
  function newDraft(template) {
    project().draft = structuredClone(template);
    project().activePipeId = null;
    activate();
  }
  byId('newPipe').onclick = () => { if (allowDiscard()) newDraft(blank); };
  byId('reset').onclick = () => {
    if (confirm('Заменить текущий черновик исходным примером?')) newDraft(initial);
  };

  byId('savePipe').onclick = () => {
    if (!result) return;
    const current = project();
    const line = activeLine(current);
    const copy = Boolean(line && (line.summary.legacy || comparison.mismatch));
    const questions = [];
    if (!line && comparison.mismatch) questions.push('Результат отличается от файла. Сохранить текущий пересчёт?');
    if (copy) questions.push('Исходная сводка останется в реестре. Создать отдельную линию с пересчётом?');
    if (comparison.missing) questions.push('Заменить отсутствующий размер результатом автоподбора?');
    if (!result.selected?.velocityAccepted) questions.push('Нет подходящего выбора по скорости. Сохранить с предупреждением?');
    if (questions.length && !confirm(questions.join('\n'))) return;
    try {
      const updated = structuredClone(current);
      if (copy) updated.activePipeId = null;
      if (comparison.missing) updated.draft.manualPipeId = null;
      const saved = comparison.missing
        ? { ...result, warnings: result.warnings.filter(item => item.code !== 'MANUAL_PIPE_NOT_FOUND') }
        : result;
      saveLine(updated, saved);
      const next = { ...state, projects: state.projects.map(item => item === current ? updated : item) };
      encode(next);
      state = next;
      persist(true);
      refresh();
      if (comparison.missing) recalculate(null);
      else showDraft(result);
      notice(copy ? 'Пересчёт добавлен отдельной линией. Исходная запись сохранена.' : 'Линия записана в реестр проекта.');
    } catch (error) {
      notice(error.message);
    }
  };

  const dialog = byId('projectDialog');
  let creating = false;
  function edit(create) {
    creating = create;
    if (creating && state.projects.length >= maxProjects) return notice('В рабочей области уже 100 проектов.');
    byId('dialogTitle').textContent = create ? 'Новый проект' : 'Изменить проект';
    byId('projectName').value = create ? '' : project().name;
    byId('projectObject').value = create ? '' : project().object;
    byId('projectComment').value = create ? '' : project().comment;
    dialog.showModal();
  }
  byId('newProject').onclick = () => edit(true);
  byId('editProject').onclick = () => edit(false);
  byId('cancelProject').onclick = () => dialog.close();
  byId('projectEditor').onsubmit = event => {
    event.preventDefault();
    const name = byId('projectName').value.trim();
    if (!name) return;
    if (creating) {
      const item = newProject(name, blank);
      state.projects.push(item);
      state.activeProjectId = item.id;
    }
    Object.assign(project(), { name, object: byId('projectObject').value, comment: byId('projectComment').value });
    dialog.close();
    if (creating) activate();
    else {
      refresh();
      persist(true);
    }
  };
  byId('deleteProject').onclick = () => {
    if (!confirm('Удалить проект «' + project().name + '» вместе со всеми линиями и черновиком?')) return;
    state.projects = state.projects.filter(item => item.id !== state.activeProjectId);
    if (!state.projects.length) state.projects.push(newProject('Первый проект', blank));
    state.activeProjectId = state.projects[0].id;
    activate();
  };

  for (const id of ['manage', 'files']) {
    const toggle = byId(id);
    toggle.onclick = () => {
      const target = byId(toggle.getAttribute('aria-controls'));
      target.hidden = !target.hidden;
      toggle.setAttribute('aria-expanded', String(!target.hidden));
    };
  }
  initTransfers({
    current: () => state, getResult: () => result, initial: blank, notice,
    replace(next) {
      state = next;
      activate(true, false);
    },
  });
  storageStatus(storageError);
  activate(false);
  function reportContext() {
    const { name, object } = project();
    return { projectName: name, object, comparison: comparison.messages };
  }
  return { recalculate, choose, complete, reportContext };
}
