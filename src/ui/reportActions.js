import { createReport, printSelection } from '../reports/report.js';
import { pressureHeading } from './schedule.js';
import { renderPrint } from '../reports/print.js';
import { reportCsv } from '../io/csv.js';
import { downloadText } from './download.js';
import { savedReports, PrintConfirmation } from './projectPrint.js';
import './styles/reports.css';

const byId = id => document.getElementById(id);

export function initReportActions(getContext, adapter) {
  const print = byId('print');
  const csv = byId('csv');
  const target = byId('printReport');
  const status = byId('exportStatus');
  const scope = byId('printScope');
  const printLimits = byId('printLimits');
  const printOverride = byId('printOverride');
  let current = null;
  let saved = null;
  let revision = 0;

  let lastProject;
  function setProject(project) {
    const previous = lastProject === project.id ? scope.value : 'current';
    lastProject = project.id;
    revision++;
    printLimits.hidden = true;
    printOverride.checked = false;
    saved = null;
    target.replaceChildren();
    status.hidden = true;
    print.disabled = !current;
    const all = new Option('Все трубопроводы проекта (' + project.pipelines.length + ')', 'project');
    all.disabled = !project.pipelines.length;
    scope.replaceChildren(new Option('Текущий трубопровод', 'current'), all);
    project.pipelines.forEach(({ id, calculation }, i) => {
      const { name, pipeSystem } = calculation.values;
      scope.add(new Option((i + 1) + '. ' + [name, pipeSystem].filter(Boolean).join(' · '), 'line:' + id));
    });
    async function prepareSaved() {
      const token = ++revision;
      saved = null;
      target.replaceChildren();
      status.hidden = true;
      if (scope.value === 'current') {
        print.disabled = !current;
        return;
      }
      print.disabled = true;
      notify('Подготовка сохранённых трубопроводов…');
      try {
        const reports = await savedReports(project, scope.value, adapter, printOverride.checked);
        if (token !== revision) return;
        saved = reports;
        print.disabled = false;
        notify('К печати — ' + saved.length + '. Использованы сохранённые данные без изменений черновика.');
      } catch (error) {
        if (token !== revision) return;
        if (error instanceof PrintConfirmation) {
          byId('printReasons').replaceChildren(...error.reasons.map(reason => {
            const item = document.createElement('li');
            item.textContent = reason;
            return item;
          }));
          printLimits.hidden = false;
          status.hidden = true;
        } else notify(error.message || 'Не удалось подготовить отчёт.');
      }
    }
    scope.onchange = () => {
      printLimits.hidden = true;
      printOverride.checked = false;
      return prepareSaved();
    };
    printOverride.onchange = prepareSaved;
    if (previous !== 'current') {
      if ([...scope.options].some(o => o.value === previous && !o.disabled)) {
        scope.value = previous;
        prepareSaved();
      } else notify('Выбранный трубопровод недоступен. Выбран текущий трубопровод.');
    }
  }

  function setResult(result, values) {
    current = result?.ok && !result.sto?.blocked && !result.modeBlocked ? { result, values } : null;
    csv.disabled = !current;
    if (scope.value === 'current') {
      print.disabled = !current;
      status.hidden = true;
    }
    target.replaceChildren();
  }

  function report() {
    return createReport(current.result, current.values, getContext());
  }

  let statusTimer;
  function notify(message, temporary = false) {
    clearTimeout(statusTimer);
    if (temporary) statusTimer = setTimeout(() => { status.hidden = true; }, 4000);
    status.textContent = message;
    status.hidden = false;
  }

  csv.onclick = () => {
    if (!current) return;
    try {
      downloadText(reportCsv(report()), 'text/csv', 'PipeFlow-results.csv');
      notify('CSV передан браузеру. Включено размеров — ' + current.result.rows.length + '.', true);
    } catch {
      notify('Не удалось подготовить CSV. Проверьте числовой диапазон и доступ к загрузкам.');
    }
  };

  function preparePrint() {
    const schedule = document.getElementById('scheduleDialog');
    if (schedule.open) {
      const table = schedule.querySelector('table').cloneNode(true);
      table.querySelector('th[hidden]')?.remove();
      table.querySelector('.schedule-pressure').replaceWith(pressureHeading(byId('schedulePressureUnit').value));
      for (const info of table.querySelectorAll('details')) info.open = true;
      for (const button of table.querySelectorAll('button')) button.replaceWith(button.textContent);
      for (const item of table.querySelectorAll('[id]')) item.removeAttribute('id');
      const heading = document.createElement('h2');
      heading.textContent = byId('scheduleTitle').textContent + ' · ' + byId('scheduleName').textContent;
      if (byId('scheduleTitle').title) heading.append(' · ' + byId('scheduleTitle').title);
      table.className = 'schedule-print';
      target.replaceChildren(heading, table);
      return true;
    }
    target.textContent = 'Для печати исправьте ошибки и дождитесь завершения расчёта.';
    if (print.disabled) {
      if (scope.value !== 'current') target.textContent = 'Отчёт по сохранённым трубопроводам не готов.';
      return false;
    }
    try {
      renderPrint(target, saved ?? [printSelection(report())]);
      return true;
    } catch {
      target.textContent = 'Не удалось подготовить печатное представление расчёта.';
      notify(target.textContent);
      return false;
    }
  }

  const picker = print.closest('details');
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && picker.open) {
      picker.open = false;
      picker.querySelector('summary').focus();
    }
  });
  document.addEventListener('click', event => {
    if (!picker.contains(event.target) && !printLimits.contains(event.target)) picker.open = false;
  });
  print.onclick = () => { if (preparePrint()) window.print(); };
  window.addEventListener('beforeprint', preparePrint);
  window.addEventListener('afterprint', () => target.replaceChildren());
  return { setReport: setResult, setProject };
}
