export const modeFields = ['mode', 'temp', 'flow', 'pressure', 'vmin', 'vmax'];
export const maxFieldLength = 150;
export const valueFields = [
  'name', 'pipeSystem', 'purpose', 'mode', 'temp', 'pressure', 'unit', 'atm', 'flow', 'vmin', 'vmax', 'catalog',
];

export function oversizedFields(values) {
  return valueFields.filter(key => values[key]?.length > maxFieldLength);
}

export function parseNumber(text) {
  const value = text.trim().replace(',', '.');
  if (!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(value)) return NaN;
  return Number(value);
}
