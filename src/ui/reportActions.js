import { createReport } from '../reports/report.js';
import { renderPrint } from '../reports/print.js';
import { reportCsv } from '../io/csv.js';
import { downloadText } from './download.js';
import { visibleRows } from './table.js';
import './styles/reports.css';

const byId = id => document.getElementById(id);

function printScope(result) {
  if (byId('printScope').value === 'all') return { label: 'Все проверенные размеры' };
  const filter = document.querySelector('input[name=show]:checked');
  const diameter = byId('diameterFilter').value.trim();
  const ids = new Set(visibleRows(result, filter.id, diameter).map(row => row.pipeId));
  const label = 'Фильтр «' + filter.labels[0].textContent.trim() + '»'
    + (diameter ? ' · наружный диаметр ' + diameter + ' мм' : '');
  return { ids, label };
}

export function initReportActions(getContext) {
  const print = byId('print');
  const csv = byId('csv');
  const target = byId('printReport');
  const status = byId('exportStatus');
  let current = null;

  function setResult(result, values) {
    current = result?.ok ? { result, values } : null;
    print.disabled = csv.disabled = !current;
    status.hidden = true;
    target.replaceChildren();
  }

  function report() {
    return createReport(current.result, current.values, getContext());
  }

  function notify(message) {
    status.textContent = message;
    status.hidden = false;
  }

  csv.onclick = () => {
    if (!current) return;
    try {
      downloadText(reportCsv(report()), 'text/csv', 'PipeFlow-results.csv');
      notify('CSV передан браузеру. Включено размеров — ' + current.result.rows.length + '.');
    } catch {
      notify('Не удалось подготовить CSV. Проверьте числовой диапазон и доступ к загрузкам.');
    }
  };

  function preparePrint() {
    target.textContent = 'Для печати исправьте ошибки и дождитесь завершения расчёта.';
    if (!current) return false;
    try {
      renderPrint(target, report(), printScope(current.result));
      return true;
    } catch {
      target.textContent = 'Не удалось подготовить печатное представление расчёта.';
      notify(target.textContent);
      return false;
    }
  }

  print.onclick = () => { if (preparePrint()) window.print(); };
  window.addEventListener('beforeprint', preparePrint);
  window.addEventListener('afterprint', () => target.replaceChildren());
  return setResult;
}
