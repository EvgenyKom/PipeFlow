import data from './catalogs/sto-ckti-10003-2007.json' with { type: 'json' };

export const ckti = data;
export const cktiAuto = 'ckti-auto';
export const cktiRevision = 'Таблицы по изм. № 4.';
export const cktiRegimes = data.groups.flatMap(group => group.points.map(point => ({
  ...point,
  id: 'ckti-' + group.id + '-' + point.temperatureC,
  group: group.id,
  table: group.table,
  appendix: group.table[0],
})));
const byId = new Map(cktiRegimes.map(item => [item.id, item]));
export const isCkti = id => id === cktiAuto || byId.has(id);
export const regimeById = id => byId.get(id);

const variants = new Map();
const sets = new Map();
for (const regime of cktiRegimes) {
  const group = data.groups.find(g => g.id === regime.group);
  const items = [];
  for (const [outerDiameterMm, wallThicknessMm, materialId, , , note] of group.rows) {
    // Дополнительные исполнения Б.4 и Б.5 заданы явно. Звёздочка не добавляет замену.
    for (const material of note === 'also15h' ? [materialId, '15h'] : [materialId]) {
      const pipeId = outerDiameterMm + 'x' + wallThicknessMm;
      const variantId = [regime.id, pipeId, material].join(':');
      const variant = {
        variantId, regimeId: regime.id, pipeId, materialId: material,
        steel: data.materials[material].join(' / '),
        note: material !== materialId ? 'also15h' : note === 'star' ? note : null,
        outerDiameterMm, wallThicknessMm, tableNumbers: [group.table],
      };
      variants.set(variantId, variant);
      items.push(variant);
    }
  }
  sets.set(regime.id, items);
}
export const cktiPipes = regimeId => sets.get(regimeId) ?? [];
export const variantById = id => variants.get(id);
export function validVariant(catalogId, variantId) {
  const item = variants.get(variantId);
  return Boolean(item && (catalogId === cktiAuto || catalogId === item.regimeId));
}
