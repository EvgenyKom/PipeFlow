import './ui/hints.js';
import './ui/styles/main.css';
import './ui/styles/workspace.css';
import './ui/styles/ckti.css';
import { resetCkti, renderCkti } from './ui/ckti.js';
import { localApiAdapter } from './adapters/localApiAdapter.js';
import { createCalculation } from './ui/calculation.js';
import { initForm } from './ui/form.js';
import './ui/styles/notices.css';
import { renderNotices } from './ui/notices.js';
import { clearFieldErrors, diagnostics } from './ui/diagnostics.js';
import { clearResult, renderResult } from './ui/results.js';
import { autoNearest, renderTable } from './ui/table.js';
import { initProjects } from './ui/projects.js';
import { initReportActions } from './ui/reportActions.js';
import { initGuide } from './ui/guide/index.js';
import { initReference } from './ui/reference.js';

const byId = id => document.getElementById(id);
const form = byId('parameters');
const { sync, read } = initForm(form);
let result = null;
const { setReport, setProject } = initReportActions(() => projects.reportContext(), localApiAdapter);
initGuide();
initReference(() => result?.ckti ? null : result?.selected?.pipeId);

function clear() {
  result = null;
  setReport(null);
  clearResult();
  resetCkti();
  renderTable(null);
  renderNotices(null);
}

let progressTimer;
const calculate = createCalculation(localApiAdapter, {
  pending() {
    clear();
    diagnostics(byId('error'), []);
    clearFieldErrors(form);
    clearTimeout(progressTimer);
    progressTimer = setTimeout(() => { byId('status').textContent = 'Выполняется расчёт…'; }, 350);
  },
  failure(errors) {
    clearTimeout(progressTimer);
    clear();
    byId('stoOverride').checked = false;
    byId('status').textContent = '';
    diagnostics(byId('error'), errors, form);
  },
  success(response, values) {
    clearTimeout(progressTimer);
    renderResult(response, values);
    renderCkti(response);
    const nearest = byId('withNearest');
    if (nearest.dataset.auto) {
      nearest.checked = false;
      delete nearest.dataset.auto;
    }
    if (byId('onlyPass').checked && autoNearest(response)) {
      nearest.checked = true;
      nearest.dataset.auto = 'true';
    }
    renderTable(response);
    renderNotices(response);
    byId('status').textContent = '';
    if (!response.sto?.blocked && !response.modeBlocked) {
      projects.complete(response);
      setReport(response, values);
    }
    result = response;
  },
});

const theme = byId('theme');
const themeKey = 'pipeflow-theme';
function applyTheme(dark) {
  document.documentElement.classList.toggle('dark', dark);
  theme.value = dark ? 'dark' : 'light';
}
try { applyTheme(localStorage.getItem(themeKey) === 'dark'); }
catch { applyTheme(false); }
theme.onchange = () => {
  const dark = theme.value === 'dark';
  applyTheme(dark);
  try { localStorage.setItem(themeKey, dark ? 'dark' : 'light'); }
  catch { /* В ограниченном режиме тема действует до закрытия страницы. */ }
};

sync();
const projects = initProjects({ adapter: localApiAdapter, form, read, sync, calculate, setProject });
await projects.start();

function update(event) {
  if (['pressure', 'unit', 'temp', 'mode', 'catalog', 'standard'].includes(event.target.id)) {
    byId('stoOverride').checked = false;
  }
  sync(event.target.id);
  if (event.target.id === 'purpose') projects.purposeChanged();
  projects.recalculate();
}
byId('stoOverride').onchange = () => projects.recalculate();
byId('name').addEventListener('input', update);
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
  if (document.activeElement === document.body) document.querySelector('input[name=show]:checked').focus();
});
document.querySelector('.switch').addEventListener('change', () => {
  byId('withNearest').checked = false;
  delete byId('withNearest').dataset.auto;
  renderTable(result);
});
byId('withNearest').onchange = () => {
  delete byId('withNearest').dataset.auto;
  renderTable(result);
};
byId('steelFilter').onchange = () => renderTable(result);
byId('diameterFilter').addEventListener('input', () => renderTable(result));

function closeMenus(except) {
  for (const menu of document.querySelectorAll('.tool-menu[open]')) {
    if (menu !== except) menu.open = false;
  }
}
document.addEventListener('click', event => {
  closeMenus(event.target.closest('button') ? null : event.target.closest('.tool-menu'));
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  document.querySelector('.tool-menu[open] summary')?.focus();
  closeMenus();
});
