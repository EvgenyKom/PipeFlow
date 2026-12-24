import { createReport, printSelection } from '../reports/report.js';
import { priorValues } from '../projects/comparison.js';
import { calculateModes } from './operatingModes.js';
import { compareSaved } from './library.js';
import { stoMessage } from '../reports/sto.js';

export class PrintConfirmation extends Error {
  constructor(reasons) {
    super('Подтвердите выход за ограничения СТО для печати.');
    this.reasons = reasons;
  }
}

export async function savedReports(project, scope, adapter, allowOutside = false) {
  const lines = scope === 'project' ? project.pipelines
    : project.pipelines.filter(line => 'line:' + line.id === scope);
  if (!lines.length) throw new Error('В проекте нет выбранных трубопроводов.');
  const reports = [];
  const reasons = [];
  for (const line of lines) {
    const { values } = line.calculation;
    const prefix = 'Трубопровод «' + values.name + '». ';
    let result = await calculateModes(adapter, line.calculation);
    if (!result?.ok) throw new Error(prefix + 'Проверьте исходные данные перед печатью.');
    const saved = priorValues(line.summary);
    if (result.ckti && (result.modeBlocked || result.sto.blocked || saved.ckti?.regimeId !== result.ckti.regimeId
        || saved.ckti?.variantId !== (result.selected?.variantId ?? null) || saved.ckti?.steel !== (result.selected?.steel ?? null))) {
      throw new Error(prefix + 'Проверьте режим и исполнение ЦКТИ перед печатью.');
    }
    // Предыдущая отметка в сводке не является разрешением на новую печать.
    const limited = result.modes?.filter((mode, i) => mode.sto.blocked || mode.sto.excludedIds.includes(saved.pipeId)
      || (mode.sto.excludedIds.length && saved.modes[i].warnings.includes('STO_OVERRIDE')));
    if (limited?.length || result.sto.blocked || result.sto.excludedIds.includes(saved.pipeId)
        || (result.sto.excludedIds.length && saved.warnings.includes('STO_OVERRIDE'))) {
      if (allowOutside !== true) {
        reasons.push(prefix + (limited?.length ? limited.map(m => m.label + ' — ' + stoMessage(m.sto)).join(' ') : stoMessage(result.sto)));
        continue;
      }
      result = await calculateModes(adapter, line.calculation, true);
      if (!result.ok || result.modeBlocked || !(result.sto?.override || result.modes?.some(m => m.sto.override))) throw new Error(prefix + 'Не удалось подтвердить подбор.');
    }
    const comparison = compareSaved({ pipelines: [line], activePipeId: line.id, draft: line.calculation }, result);
    if (comparison.missing || saved.pipeId !== (result.selected?.pipeId ?? null)) {
      throw new Error(prefix + 'Размер при пересчёте отличается от сохранённого. Проверьте выбор перед печатью.');
    }
    const report = createReport(result, values, {
      projectName: project.name, object: project.object, comparison: comparison.messages,
    });
    reports.push(printSelection(report));
  }
  if (reasons.length) throw new PrintConfirmation(reasons);
  return reports;
}
