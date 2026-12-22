import { calculateDiameterRange, calculateVelocity, NumericRangeError } from './flow.js';
import { pipeGeometry } from './geometry.js';

// Численный допуск сравнения из «Контура» 2.7.
const relativeTolerance = 1e-12;

function byOuterAndWall(a, b) {
  return a.outerDiameterM - b.outerDiameterM || a.wallThicknessM - b.wallThicknessM;
}

function evaluatePipe(pipe, volumeFlowM3S, { minMS, maxMS }) {
  const geometry = pipeGeometry(pipe);
  const velocityMS = calculateVelocity(volumeFlowM3S, geometry.areaM2);
  const velocityAccepted = velocityMS >= minMS * (1 - relativeTolerance)
    && velocityMS <= maxMS * (1 + relativeTolerance);
  const velocityMargin = (maxMS - velocityMS) / maxMS;
  if (!Number.isFinite(velocityMargin)) throw new NumericRangeError('Запас по скорости вне числового диапазона.');
  return {
    pipeId: pipe.outerDiameterMm + 'x' + pipe.wallThicknessMm,
    tableNumbers: [...pipe.tableNumbers],
    ...(pipe.variantId && { variantId: pipe.variantId, materialId: pipe.materialId, steel: pipe.steel, note: pipe.note }),
    ...geometry,
    velocityMS,
    velocityAccepted,
    velocityMargin,
  };
}

function findNearestPipes(rows, { minMS, maxMS }) {
  // При равном проходе используем тот же порядок D и s, что у исходной версии.
  const outside = rows.filter(row => !row.velocityAccepted)
    .sort((a, b) => a.innerDiameterM - b.innerDiameterM || byOuterAndWall(a, b));
  const smaller = outside.findLast(row => row.velocityMS > maxMS);
  const larger = outside.find(row => row.velocityMS < minMS);
  return [smaller, larger].filter(Boolean).map(row => row.pipeId);
}

export function selectPipe(pipes, volumeFlowM3S, velocityRange, manualPipeId = null) {
  const diameterRange = calculateDiameterRange(volumeFlowM3S, velocityRange);
  const rows = pipes.map(pipe => evaluatePipe(pipe, volumeFlowM3S, velocityRange)).sort(byOuterAndWall);
  const proposed = rows.find(row => row.velocityAccepted) ?? null;
  const manual = manualPipeId === null ? null : rows.find(row => row.pipeId === manualPipeId);
  return {
    diameterRange,
    rows,
    proposed,
    selected: manual ?? proposed,
    selectionMode: manual ? 'manual' : 'automatic',
    nearestPipeIds: findNearestPipes(rows, velocityRange),
  };
}
