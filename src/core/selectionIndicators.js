// Показатели поясняют выполненный подбор. Допуск скорости уже применён в selectPipe.
function deviation(row, range) {
  if (!row || row.velocityAccepted) return null;
  const limitMS = row.velocityMS > range.maxMS ? range.maxMS : range.minMS;
  const deltaMS = row.velocityMS - limitMS;
  const percent = deltaMS / limitMS * 100;
  return { limitMS, deltaMS, percent: Number.isFinite(percent) ? percent : null };
}

function noFit({ rows, proposed, selectionMode }, { minMS, maxMS }) {
  if (selectionMode === 'blocked' || proposed || !rows.length) return null;
  if (rows.every(row => row.velocityMS > maxMS)) return 'largerBore';
  if (rows.every(row => row.velocityMS < minMS)) return 'smallerBore';
  return 'betweenSizes';
}

function thermalDifference({ phase, temperatureK, saturationTemperatureK }) {
  if (!Number.isFinite(saturationTemperatureK)) return null;
  if (phase === 'liquid') return { kind: 'subcooling', deltaK: saturationTemperatureK - temperatureK };
  if (phase === 'vapor') return { kind: 'superheat', deltaK: temperatureK - saturationTemperatureK };
  return null;
}

export function selectionIndicators(selection, range, state) {
  return {
    deviation: deviation(selection.selected, range),
    noFit: noFit(selection, range),
    thermal: thermalDifference(state),
  };
}
