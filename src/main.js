import './ui/styles/main.css';
import { localApiAdapter } from './adapters/localApiAdapter.js';
import { createCalculation } from './ui/calculation.js';
import { initForm } from './ui/form.js';
import { diagnostics } from './ui/diagnostics.js';
import { clearResult, renderResult } from './ui/results.js';
import { autoNearest, renderTable } from './ui/table.js';
import { initProjects } from './ui/projects.js';
import { initReportActions } from './ui/reportActions.js';
import { initReference } from './ui/reference.js';

const byId = id => document.getElementById(id);
const form = byId('parameters');
const { sync, read } = initForm(form);
let result = null;
const { setReport, setProject } = initReportActions(() => projects.reportContext(), localApiAdapter);
initReference(() => result?.selected?.pipeId);

byId('launch').textContent = location.protocol === 'file:' ? 'Автономный режим' : 'Веб-режим';

function clear() {
  result = null;
  setReport(null);
  clearResult();
  renderTable(null);
  diagnostics(byId('warnings'), []);
}

const calculate = createCalculation(localApiAdapter, {
  pending() {
    clear();
    diagnostics(byId('error'), []);
    form.querySelectorAll('[aria-invalid]').forEach(input => input.removeAttribute('aria-invalid'));
    byId('status').textContent = 'Выполняется расчёт…';
  },
  failure(errors) {
    clear();
    byId('stoOverride').checked = false;
    byId('status').textContent = '';
    diagnostics(byId('error'), errors, form);
  },
  success(response, values) {
    renderResult(response, values);
    const nearest = byId('withNearest');
    if (nearest.dataset.auto) {
      if (nearest.checked) byId('onlyPass').checked = true;
      delete nearest.dataset.auto;
    }
    if (byId('onlyPass').checked && autoNearest(response)) {
      nearest.checked = true;
      nearest.dataset.auto = 'true';
    }
    renderTable(response);
    diagnostics(byId('warnings'), response.warnings.filter(item => !['STO_BLOCKED', 'STO_OVERRIDE'].includes(item.code)));
    byId('status').textContent = '';
    if (!response.sto?.blocked) {
      projects.complete(response);
      setReport(response, values);
    }
    result = response;
  },
});

sync();
const projects = initProjects({ form, read, sync, calculate, setProject });

function update(event) {
  if (['pressure', 'unit', 'atm', 'atmLocked', 'temp', 'mode', 'catalog'].includes(event.target.id)) {
    byId('stoOverride').checked = false;
  }
  sync(event.target.id);
  projects.recalculate();
}
byId('stoOverride').onchange = () => projects.recalculate();
form.addEventListener('input', event => {
  if (event.target.type === 'text') update(event);
});
form.addEventListener('change', event => {
  if (event.target.type !== 'text') update(event);
});
form.addEventListener('submit', event => {
  event.preventDefault();
  sync();
  projects.recalculate();
});

byId('rows').addEventListener('click', async event => {
  const pipeId = event.target.closest('button')?.dataset.pipe;
  if (!pipeId) return;
  await projects.choose(pipeId);
  const chosen = byId('rows').querySelector('[aria-pressed=true]');
  if (chosen?.dataset.pipe === pipeId && document.activeElement === document.body) chosen.focus();
});
byId('autoSelect').addEventListener('click', async () => {
  await projects.choose(null);
  if (document.activeElement === document.body) byId('onlyPass').focus();
});
document.querySelector('.switch').addEventListener('change', () => {
  delete byId('withNearest').dataset.auto;
  renderTable(result);
});
byId('diameterFilter').addEventListener('input', () => renderTable(result));
