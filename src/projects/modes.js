export function modeTitle(mode) {
  return mode.label + (mode.primary ? ' (основной)' : '');
}

export function modeRow(mode, row) {
  return mode.rows.find(item => (item.variantId ?? item.pipeId) === (row.variantId ?? row.pipeId));
}
