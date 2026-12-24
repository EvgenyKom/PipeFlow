import { modeEditor } from './modeEditor.js';
import example from '../data/exampleProject.json' with { type: 'json' };
import { isCkti } from '../data/ckti.js';
import { editTreeName, showTreeMenu } from './treeMenu.js';
import { arrangeTree, copyName, renamePipeline } from '../projects/tree.js';
import { initTreeDrag } from './treeDrag.js';
import { changeNode } from '../projects/nodes.js';
import { initSchedule } from './schedule.js';
import { displayGauge } from '../reports/pressures.js';
import './styles/projects.css';
import { restrictDecimalInput, parseNumber, convertPressureInput } from './form.js';
import { prepareAtmosphere, differs } from './projectAtmosphere.js';
import {
  activeProject, activeLine, projectAtmosphere, projectTemplate, projectNodes, newProject, workspace, openLine, duplicateLine, deleteLine, saveLine, sameCalculation, sameInput, dirtyDraft, maxProjects,
} from '../projects/workspace.js';
import { localWorkspace } from '../storage/localWorkspace.js';
import { maxFieldLength, oversizedFields } from '../projects/fields.js';
import { encode } from '../io/files.js';
import { compareSaved, renderLibrary } from './library.js';
import { initProjectFiles } from './projectFiles.js';
import { createExampleProject } from './exampleProject.js';
import { initNodeFiles } from './nodeFiles.js';
import { initTransfers } from './transfers.js';

const byId = id => document.getElementById(id);

function message(id, text) {
  byId(id).textContent = text;
  byId(id).hidden = !text;
}

let noticeTimer;
function notice(text, persistent = false) {
  clearTimeout(noticeTimer);
  if (text && !persistent) noticeTimer = setTimeout(() => message('projectNotice', ''), 6500);
  message('projectNotice', text);
}

export function initProjects({ adapter, form, read, sync, calculate, setProject }) {
  const editor = modeEditor(form, read, sync, recalculate);
  const initial = { values: read(), manualPipeId: null, atmLocked: true };
  const blank = structuredClone(initial);
  blank.values.name = '';
  blank.values.flow = '';
  const unit = byId('defaultUnit');
  unit.replaceChildren(...Array.from(byId('unit').options, option => option.cloneNode(true)));
  function applyDefaults() {
    byId('projectTree').classList.toggle('compact-tree', byId('treeView').value === 'compact');
    blank.values.pressure = convertPressureInput(initial.values.pressure, initial.values.unit, unit.value);
    blank.values.unit = unit.value;
  }
  for (const select of [unit, byId('defaultView'), byId('treeView')]) {
    const key = 'pipeflow-' + select.id;
    try {
      const value = localStorage.getItem(key);
      if (Array.from(select.options).some(option => option.value === value)) select.value = value;
    } catch { /* Настройки доступны в пределах сеанса. */ }
    select.onchange = () => {
      applyDefaults();
      try { localStorage.setItem(key, select.value); }
      catch { notice('Настройка действует до закрытия страницы.'); }
    };
  }
  applyDefaults();
  const store = localWorkspace(() => window.localStorage);
  const loaded = store.load();
  let state = loaded.state ?? workspace(newProject('Первый проект', initial));
  const project = () => activeProject(state);
  let result = null;
  let comparison = {};
  let timer;
  let pending = false;
  let storageError = loaded.error ?? '';
  function storageStatus(error, advice = 'Сохраните расчёт в файл до закрытия страницы.') {
    storageError = error;
    byId('browserState').textContent = error ? 'Только в памяти' : 'Сохранено в браузере';
    byId('backupNow').hidden = !error;
    projectFiles.paint();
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
    byId('browserState').textContent = 'Сохранение в браузере…';
    projectFiles.paint();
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
    const versions = [];
    comparison = compareSaved(project(), result, versions);
    const copy = line && (line.summary.legacy || comparison.mismatch);
    const save = byId('savePipe');
    save.disabled = !result;
    save.hidden = Boolean(line && !isDirty && !copy && !comparison.missing);
    save.textContent = copy ? 'Сохранить копию' : line ? 'Сохранить изменения' : 'Добавить в проект';
    byId('draftState').classList.toggle('dirty', Boolean(line && isDirty));
    byId('draftState').textContent = !line ? 'Новый' : isDirty ? 'Изменено' : '';
    byId('draftState').title = !line ? 'Трубопровод ещё не добавлен в проект' : 'В дереве и ведомости отображаются сохранённые параметры.';
    byId('discard').hidden = !line || !isDirty;
    if (differs(project().draft, projectAtmosphere(project()))) {
      comparison.messages.push('Использовано атмосферное давление трубопровода ' + project().draft.values.atm
        + ' кПа. В проекте задано ' + projectAtmosphere(project()).value + ' кПа.');
    }
    const { messages } = comparison;
    message('comparison', messages.filter(item => !versions.includes(item)).join(' '));
    if (versions.length) {
      const details = document.createElement('details');
      const heading = document.createElement('summary');
      heading.textContent = 'Сравнить версии расчёта';
      details.append(heading);
      versions.forEach((value, i) => {
        const p = document.createElement('p');
        p.textContent = (i ? 'Пересчёт · ' : 'Сохранено · ') + value;
        details.append(p);
      });
      byId('comparison').append(details);
    }
  }

  function recalculate(choice = project().draft.manualVariantId ?? project().draft.manualPipeId) {
    const draft = project().draft;
    const values = read();
    byId('name').setCustomValidity('');
    const next = { ...draft, values };
    editor.write(next);
    // Открытие старого трубопровода не должно создавать правку только из-за единицы на экране.
    if (!next.operatingModes && draft.values.unit === 'kpa' && values.unit === 'mpa'
        && values.pressure === displayGauge(draft.values).pressure) {
      values.unit = 'kpa';
      values.pressure = draft.values.pressure;
    }
    const high = isCkti(values.catalog);
    if (draft.values.catalog !== values.catalog && (high || isCkti(draft.values.catalog))) choice = null;
    next.manualPipeId = high ? null : choice;
    if (high && choice) next.manualVariantId = choice;
    else delete next.manualVariantId;
    if (!sameInput(draft, next)) {
      if (!sameCalculation(draft, next)) delete next.referenceSummary;
      project().draft = next;
      notice('');
      persist();
    }
    showDraft(null);
    return calculate(next.values, choice, byId('stoOverride').checked, next);
  }

  function complete(response) {
    const draft = project().draft;
    if (response.selectionMode === 'automatic' && draft.manualPipeId && !draft.original
        && activeLine(project())?.calculation.manualPipeId !== draft.manualPipeId) {
      draft.manualPipeId = null;
      response = { ...response, warnings: response.warnings.filter(item => item.code !== 'MANUAL_PIPE_NOT_FOUND') };
      persist();
    }
    showDraft(response);
  }

  function choose(id) {
    if (comparison.missing && !confirm('Подтвердить замену прежнего размера в черновике? Исходный расчёт сохранится.')) return;
    return recalculate(id);
  }

  function allowDiscard() {
    return !dirty() || confirm('Заменить текущий черновик? Изменения, не внесённые в проект, будут потеряны.');
  }

  function list() {
    const current = project();
    renderLibrary(current, selectLine, line => {
      if (!confirm('Удалить из проекта трубопровод «' + line.calculation.values.name + '»?')) return;
      deleteLine(current, line.id);
      persist(true);
      refresh();
      showDraft(result);
    }, async line => {
      let source = line;
      if (dirty() && current.activePipeId === line.id) {
        const dialog = byId('copyDialog');
        byId('copyDraft').disabled = !result || comparison.missing;
        dialog.returnValue = 'cancel';
        dialog.showModal();
        await new Promise(resolve => {
          dialog.oncancel = resolve;
          dialog.querySelector('form').onsubmit = event => {
            event.preventDefault();
            dialog.close(event.submitter.value);
            resolve();
          };
        });
        if (dialog.returnValue === 'draft') {
          if (!result.selected?.velocityAccepted && !confirm('Создать копию без подтверждения по скорости?')) return;
          const temp = structuredClone(current);
          if (!temp.draft.values.name.trim()) temp.draft.values.name = line.calculation.values.name;
          saveLine(temp, result);
          source = activeLine(temp);
        } else if (dialog.returnValue !== 'saved' || !allowDiscard()) return;
      } else if (!allowDiscard()) return;
      const updated = structuredClone(current);
      try {
        duplicateLine(updated, source);
        const next = { ...state, projects: state.projects.map(item => item === current ? updated : item) };
        encode(next);
        state = next;
      } catch (error) {
        notice(error.message, true);
        return;
      }
      activate();
    }, startLine, manageNode, manageLine);
    byId('showActive').hidden = !current.activePipeId || !!byId('libraryList').querySelector('.active');
  }

  byId('showActive').onclick = () => {
    byId('librarySearch').value = '';
    list();
    const row = byId('libraryList').querySelector('.active');
    row.closest('details').open = true;
    row.querySelector('button').focus();
  };
  function selectLine(line) {
    if (line.id === project().activePipeId) {
      byId('name').focus();
      return true;
    }
    if (!allowDiscard()) return false;
    openLine(project(), line);
    activate();
    return true;
  }
  initSchedule(project, selectLine, adapter, dirty, unit => {
    project().schedulePressureUnit = unit;
    persist(true);
  });
  byId('backupNow').onclick = () => byId('fileAs').click();

  const actions = byId('projectActions');

  function refresh() {
    setProject(project());
    byId('currentProject').textContent = project().name;
    const node = project().draft.values.pipeSystem;
    byId('pipeSystem').value = node;
    byId('currentNode').textContent = node.trim() || 'Без узла';
    const tree = byId('projectTree');
    const branch = byId('branch');
    tree.replaceChildren();
    for (const item of state.projects) {
      const current = item.id === state.activeProjectId;
      const button = document.createElement('button');
      button.className = 'project-node';
      button.dataset.kind = 'project';
      button.dataset.project = item.id;
      button.textContent = item.name;
      button.prepend(document.querySelector('.line-path > .icon').cloneNode(true));
      const count = document.createElement('span');
      count.textContent = item.pipelines.length;
      count.title = 'Сохранено трубопроводов — ' + item.pipelines.length;
      button.title = [item.object, item.comment, 'Перетащите для перемещения · Ctrl для копии'].filter(Boolean).join(' · ');
      button.append(count);
      if (current) {
        button.setAttribute('aria-current', 'true');
        button.setAttribute('aria-expanded', 'true');
        button.setAttribute('aria-controls', 'branch');
        branch.hidden = false;
      }
      button.onclick = () => {
        if (current) {
          branch.hidden = !branch.hidden;
          button.setAttribute('aria-expanded', String(!branch.hidden));
        } else {
          state.activeProjectId = item.id;
          activate(true, false);
        }
      };
      if (current) {
        const heading = document.createElement('div');
        heading.className = 'project-heading';
        heading.append(button, actions);
        tree.append(heading, branch);
      } else {
        const heading = document.createElement('div');
        heading.className = 'project-heading inactive';
        const controls = document.createElement('div');
        controls.className = 'project-actions';
        for (const id of ['manageProject', 'newNode']) {
          const control = actions.querySelector('#' + id).cloneNode(true);
          control.removeAttribute('id');
          control.removeAttribute('aria-expanded');
          control.onclick = () => {
            button.click();
            byId(id).click();
          };
          controls.append(control);
        }
        heading.append(button, controls);
        tree.append(heading);
      }
    }
    projectFiles.paint();
    const description = byId('projectDescription');
    description.hidden = project().comment !== example.comment;
    description.textContent = description.hidden ? '' : 'Учебный проект';
    list();
  }

  function activate(write = true, touch = true) {
    byId('stoOverride').checked = false;
    const draft = project().draft;
    for (const [id, value] of Object.entries(displayGauge(draft.values))) form.elements.namedItem(id).value = value;
    project().atmosphere ??= projectAtmosphere(project());
    byId('diameterFilter').value = '';
    byId('steelFilter').value = '';
    byId(byId('defaultView').value).checked = true;
    byId('withNearest').checked = false;
    byId('librarySearch').value = '';
    notice('');
    sync();
    editor.load(draft);
    refresh();
    recalculate();
    if (write) persist(true, touch);
  }

  byId('librarySearch').oninput = list;

  byId('discard').onclick = () => {
    if (!allowDiscard()) return;
    openLine(project(), activeLine(project()));
    activate();
  };
  function newDraft(template) {
    project().draft = structuredClone(projectTemplate(project(), template));
    project().activePipeId = null;
    activate();
  }
  function startLine(node) {
    if (!allowDiscard()) return;
    newDraft({ ...blank, values: { ...blank.values, pipeSystem: node } });
    byId('name').select();
  }
  byId('newPipe').onclick = () => startLine('');

  function applyTreeChange(next) {
    encode(next);
    state = next;
    byId('librarySearch').value = '';
    byId('name').value = project().draft.values.name;
    persist(true);
    refresh();
    recalculate();
  }

  function renameNode(name) {
    const group = [...byId('libraryList').querySelectorAll('[data-system]')]
      .find(item => item.dataset.system === name);
    editTreeName(group.parentElement, name, value => {
      if (projectNodes(project()).includes(value)) throw new Error('В проекте уже есть такой узел.');
      applyTreeChange(changeNode(state, name, value, 'rename', project().id));
    });
  }

  function manageNode(name, anchor) {
    const current = project();
    showTreeMenu(anchor, {
      moveLabel: 'Переместить в проект',
      destinations: state.projects.filter(item => item !== current),
      move: dest => transfer({ kind: 'node', project: current.id, node: name }, { kind: 'project', project: dest.id }, false),
      rename: () => renameNode(name),
      copy() {
        const value = copyName(name, projectNodes(current));
        try {
          applyTreeChange(changeNode(state, name, value, 'copy', current.id));
          renameNode(value);
        } catch (error) { notice(error.message, true); }
      },
      remove() {
        const count = current.pipelines.filter(line => line.calculation.values.pipeSystem.trim() === name).length;
        if (!confirm('Удалить узел «' + name + '»? Будет удалено трубопроводов — ' + count + '.')) return;
        try {
          applyTreeChange(changeNode(state, name, '', 'delete', current.id));
        } catch (error) { notice(error.message, true); }
      },
    });
  }

  function manageLine(line, anchor, copy, remove) {
    showTreeMenu(anchor, {
      moveLabel: 'Переместить в узел',
      destinations: projectNodes(project()).filter(name => name !== line.calculation.values.pipeSystem.trim())
        .map(name => ({ name })),
      move: dest => transfer({ kind: 'line', project: project().id, line: line.id },
        { kind: 'node', project: project().id, node: dest.name }, false),
      copy, remove,
      rename() {
        editTreeName(anchor.closest('article'), line.calculation.values.name, name => {
          const next = renamePipeline(state, line.id, name);
          applyTreeChange(next);
        });
      },
    });
  }

  function renameProject() {
    editTreeName(actions.parentElement, project().name, name => {
      if (state.projects.some(item => item.name === name)) throw new Error('Такой проект уже есть.');
      const next = structuredClone(state);
      activeProject(next).name = name;
      applyTreeChange(next);
    });
  }

  byId('manageProject').onclick = event => {
    const source = { kind: 'project', project: project().id };
    showTreeMenu(event.currentTarget, {
      rename: renameProject,
      properties: () => edit(false),
      copy() {
        const index = state.projects.indexOf(project());
        if (!transfer(source, { ...source, after: true }, true)) return;
        state.activeProjectId = state.projects[index + 1].id;
        activate(true, false);
        renameProject();
      },
      remove: () => projectFiles.removeProject(),
    });
  };

  const nodeDialog = byId('nodeDialog');
  const nodeName = byId('nodeName');
  byId('newNode').onclick = () => {
    nodeName.value = '';
    nodeName.setCustomValidity('');
    nodeDialog.showModal();
  };
  byId('cancelNode').onclick = () => nodeDialog.close();
  nodeName.oninput = () => nodeName.setCustomValidity('');
  byId('nodeEditor').onsubmit = event => {
    event.preventDefault();
    const name = nodeName.value.trim();
    const current = project();
    if (!name || projectNodes(current).includes(name)) {
      nodeName.setCustomValidity(name ? 'В проекте уже есть такой узел.' : 'Введите название узла.');
      nodeName.reportValidity();
      return;
    }
    const updated = { ...current, nodeNames: [...(current.nodeNames ?? []), name] };
    const next = { ...state, projects: state.projects.map(item => item === current ? updated : item) };
    try {
      encode(next);
    } catch (error) {
      nodeName.setCustomValidity(error.message);
      nodeName.reportValidity();
      return;
    }
    state = next;
    nodeDialog.close();
    byId('librarySearch').value = '';
    persist(true);
    refresh();
    const added = [...byId('libraryList').querySelectorAll('[data-system]')]
      .find(group => group.dataset.system === name);
    added?.parentElement.querySelector('.add-line')?.focus();
  };

  byId('savePipe').onclick = () => {
    if (!result) return;
    if (!project().draft.values.name.trim()) {
      byId('name').setCustomValidity('Введите название трубопровода.');
      byId('name').reportValidity();
      byId('name').focus();
      return;
    }
    const current = project();
    const line = activeLine(current);
    const copy = Boolean(line && (line.summary.legacy || comparison.mismatch));
    const questions = [];
    if (current.pipelines.some(p => p.id !== current.activePipeId && p.calculation.values.name.trim() === current.draft.values.name.trim()
        && p.calculation.values.pipeSystem.trim() === current.draft.values.pipeSystem.trim())) {
      questions.push('В этом узле уже есть трубопровод с таким названием. Продолжить?');
    }
    if (!line && comparison.mismatch) questions.push('Результат отличается от файла. Сохранить текущий пересчёт?');
    if (copy) questions.push('Исходная сводка останется в проекте. Создать отдельный трубопровод с пересчётом?');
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
      if (copy) notice('Пересчёт добавлен отдельным трубопроводом. Исходная запись сохранена.');
    } catch (error) {
      notice(error.message, true);
    }
  };

  const dialog = byId('projectDialog');
  const atm = byId('projectAtm');
  const standard = byId('atmLocked');
  const applyAll = byId('applyAtmosphere');
  const rememberAtm = restrictDecimalInput(atm);
  let customAtm;
  standard.onchange = () => {
    if (standard.checked) customAtm = atm.value;
    atm.disabled = standard.checked;
    atm.value = standard.checked ? atm.defaultValue : customAtm;
    rememberAtm();
    if (!atm.disabled) atm.select();
  };
  let creating = false;
  function edit(create) {
    creating = create;
    if (creating && state.projects.length >= maxProjects) return notice('В рабочей области уже 100 проектов.');
    byId('dialogTitle').textContent = create ? 'Новый проект' : 'Изменить проект';
    byId('projectName').value = create ? '' : project().name;
    byId('projectObject').value = create ? '' : project().object;
    byId('projectAuthor').value = create ? '' : project().author ?? '';
    byId('projectComment').value = create ? '' : project().comment;
    const setting = create ? { value: initial.values.atm, locked: true } : projectAtmosphere(project());
    customAtm = atm.value = convertPressureInput(setting.value, 'kpa', 'mpa');
    standard.checked = atm.disabled = setting.locked;
    rememberAtm();
    const mixed = !create && ((!activeLine(project())?.summary.legacy && differs(project().draft, setting))
      || project().pipelines.some(line => !line.summary.legacy && differs(line.calculation, setting)));
    applyAll.checked = false;
    applyAll.parentElement.hidden = !mixed;
    byId('atmAdvice').textContent = create ? '' : (mixed ? 'Есть значения, отличные от давления проекта. ' : '')
      + 'При смене давления трубопроводы будут пересчитаны после подтверждения. Архивные записи сохранят исходное давление.';
    message('projectError', '');
    dialog.showModal();
  }
  byId('newProject').onclick = () => edit(true);
  byId('cancelProject').onclick = () => dialog.close();
  byId('projectEditor').onsubmit = async event => {
    event.preventDefault();
    const name = byId('projectName').value.trim();
    if (!name) return;
    const pressure = parseNumber(atm.value);
    if (!(pressure > 0) || !Number.isFinite(pressure * 1e6)) {
      message('projectError', 'Введите положительное атмосферное давление в МПа.');
      return;
    }
    const current = project();
    const previous = projectAtmosphere(current);
    const unchanged = !creating && atm.value === convertPressureInput(previous.value, 'kpa', 'mpa');
    const value = unchanged ? previous.value : convertPressureInput(atm.value, 'mpa', 'kpa');
    const setting = { value, locked: standard.checked };
    const changed = !creating && (parseNumber(previous.value) !== parseNumber(value) || applyAll.checked);
    const submit = byId('applyProject');
    submit.disabled = true;
    try {
      let item;
      if (creating) {
        item = newProject(name, blank);
        item.atmosphere = setting;
        item.draft = projectTemplate(item, blank);
      } else if (changed) {
        const { updated, count, archives, changes } = await prepareAtmosphere(current, setting, adapter);
        if (!dialog.open) return;
        const lines = [
          'Применить атмосферное давление ' + atm.value + ' МПа к проекту?',
          'Избыточное давление останется прежним. Могут измениться плотность, скорость и типоразмер.',
          'Сохранённых трубопроводов к пересчёту — ' + count + '. Черновик сохранит остальные параметры.',
        ];
        if (archives) lines.push('Архивных трубопроводов без изменений — ' + archives + '.');
        if (count && count <= 8) {
          lines.push('Трубопроводы — ' + current.pipelines.filter(line => !line.summary.legacy && differs(line.calculation, setting))
            .map(line => line.calculation.values.name).join(', ') + '.');
        }
        if (changes.length) lines.push(...changes);
        if (!confirm(lines.join('\n'))) return;
        item = updated;
      } else {
        item = { ...current, atmosphere: setting };
      }
      Object.assign(item, { name, author: byId('projectAuthor').value.trim(), object: byId('projectObject').value, comment: byId('projectComment').value });
      const projects = creating ? [...state.projects, item] : state.projects.map(p => p === current ? item : p);
      const next = { ...state, projects, activeProjectId: item.id };
      encode(next);
      state = next;
      dialog.close();
      if (creating || changed) activate();
      else {
        refresh();
        persist(true);
      }
    } catch (error) {
      message('projectError', 'Изменения проекта не сохранены. ' + error.message);
    } finally {
      submit.disabled = false;
    }
  };
  function removeCurrent() {
    state.projects = state.projects.filter(item => item.id !== state.activeProjectId);
    if (!state.projects.length) state.projects.push(newProject('Первый проект', blank));
    state.activeProjectId = state.projects[0].id;
    activate(true, false);
  }

  initTreeDrag(byId('projectTree'), () => state, transfer);
  function transfer(source, target, copy) {
    try {
      const { next, questions } = arrangeTree(state, source, target, copy);
      encode(next);
      if (questions.length && !confirm(questions.join('\n'))) return;
      const collapsed = byId('branch').hidden;
      state = next;
      refresh();
      if (collapsed) {
        byId('branch').hidden = true;
        byId('projectTree').querySelector('[aria-current]').setAttribute('aria-expanded', 'false');
      }
      recalculate();
      persist(true, false);
      return true;
    } catch (error) {
      notice(error.message, true);
    }
  }

  function replace(next) {
    state = next;
    activate(true, false);
  }
  const options = { current: () => state, initial: blank, notice, replace };
  const projectFiles = initProjectFiles({ ...options, project, remove: removeCurrent });
  initTransfers({ ...options, getResult: () => result });
  initNodeFiles({ ...options, project, adapter, accept(next, name) {
    state = next;
    byId('librarySearch').value = '';
    refresh();
    persist(true, false);
    const group = [...document.querySelectorAll('details[data-system]')].find(item => item.dataset.system === name);
    if (group) {
      group.open = true;
      group.scrollIntoView({ block: 'nearest' });
    }
  } });
  async function start() {
    storageStatus(storageError);
    const hint = document.querySelector('.tree-hint');
    try {
      hint.hidden = localStorage.getItem('pipeflow-tree-hint') === 'seen';
      localStorage.setItem('pipeflow-tree-hint', 'seen');
    } catch { hint.hidden = false; }
    // Только отсутствующая запись означает первый запуск. Ошибка чтения — отдельный случай.
    if (loaded.state !== null) return activate(false);
    try {
      state = workspace(await createExampleProject(adapter));
    } catch (error) {
      activate(false);
      notice('Учебный проект не загружен. ' + error.message, true);
      return;
    }
    activate(true, false);
  }

  function reportContext() {
    const { name, object } = project();
    return { projectName: name, object, comparison: comparison.messages };
  }
  return { start, purposeChanged: editor.purposeChanged, recalculate, choose, complete, reportContext };
}
