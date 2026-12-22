import { describe, expect, test } from 'vitest';
import { calculatePipeline } from '../../src/api/index.js';
import { ckti, cktiPipes, cktiRegimes } from '../../src/data/ckti.js';
import { pressureFromPa } from '../../src/units/pressure.js';
import { prepareRequest } from '../../src/ui/form.js';

const values = {
  name: 'Острый пар', pipeSystem: 'Котёл', catalog: 'ckti-auto', purpose: 'freshHigh', mode: 'pt',
  pressure: '12,8', unit: 'mpa', atm: '101,325', temp: '540', flow: '154', vmin: '40', vmax: '60',
};
const request = (changes, choice) => prepareRequest({ ...values, ...changes }, choice).request;
const calc = (changes, choice) => calculatePipeline(request(changes, choice));
const codes = result => [...result.errors, ...result.warnings].map(w => w.code);

describe('Перенос приложений А и Б по изменению № 4', () => {
  test('сохраняются группы, заполненные позиции, общие исполнения и сноски', () => {
    const rows = ckti.groups.flatMap(g => g.rows);
    expect(ckti.groups.map(g => g.rows.length)).toEqual([16, 15, 15, 17, 22, 28, 30, 32, 20, 10]);
    expect(cktiRegimes).toHaveLength(13);
    expect(rows).toHaveLength(205);
    expect(new Set(rows.map(([d, s]) => d + 'x' + s)).size).toBe(159);
    expect(rows.every(([d, s, m, dn, kg]) => d > 2 * s && s > 0 && dn > 0 && kg > 0 && ckti.materials[m])).toBe(true);
    expect(rows.filter(r => r[5] === 'star')).toHaveLength(17);
    expect(rows.filter(r => r[5] === 'star').every(([d, , m]) => d < 133 && m === '15h')).toBe(true);
    expect(rows.filter(r => r[5] === 'also15h').map(r => r[0])).toEqual([530, 630, 720, 920, 426]);
    const ids = cktiRegimes.flatMap(r => cktiPipes(r.id).map(p => p.variantId));
    expect(new Set(ids).size).toBe(ids.length);
    expect(cktiPipes('ckti-b1-545').filter(p => p.materialId === '12h')).toHaveLength(12);
    expect(cktiPipes('ckti-b2-560').find(p => p.pipeId === '108x16' && p.materialId === '15h').note).toBeNull();
    expect(cktiPipes('ckti-b3-545').filter(p => p.pipeId.startsWith('219x')).map(p => p.steel))
      .toEqual(['15Х1М1Ф', '12Х1МФ']);
  });

  test.each(cktiRegimes)('$id — обе границы включены, превышения на 1 Па или 0,001 К исключаются', point => {
    for (const unit of ['mpa', 'bar', 'kgf', 'kpa']) {
      const run = (pa, t) => calc({
        catalog: point.id, unit, temp: String(point.temperatureC + t),
        pressure: String(pressureFromPa(point.pressureAbsPa + pa - 101325, unit)),
      });
      expect(run(0, 0).ckti).toMatchObject({ regimeId: point.id, reason: null });
      expect(run(-1, -0.001).ckti.regimeId).toBe(point.id);
      expect(run(1, 0).ckti).toMatchObject({ reason: 'CKTI_INVALID_REGIME', reasons: ['pressure'] });
      expect(run(0, 0.001).ckti).toMatchObject({ reason: 'CKTI_INVALID_REGIME', reasons: ['temperature'] });
    }
  });
});

describe('Примеры раздела 6 и ограничения области применения', () => {
  test.each([
    ['R01', 35, 270, 'a1-1-280'], ['R02', 22, 240, 'a1-2-250'], ['R03', 22, 215, 'a1-2-215'],
    ['R04', 17, 210, 'a1-3-215'], ['R05', 3.5, 420, 'a2-1-450'], ['R08', 3.8, 540, 'b4-545'],
    ['R09а', 12.8, 510, 'b5-515'], ['R09б', 12.8, 540, 'b3-545'], ['R09в', 12.8, 555, 'b2-560'],
    ['R17', 5, 200, 'a1-3-215'],
  ])('%s — при %s МПа абс. и %s °C', (_, abs, t, id) => {
    const result = calc({ pressure: String(abs - 0.101325), temp: String(t) });
    expect(result.ckti.regimeId).toBe('ckti-' + id);
    expect(result.sto.blocked).toBe(false);
  });

  test.each([
    ['R06', '3,898675', '430'], ['R07', '3,698675', '500'], ['R18', '3,9', '420'],
    ['R16', '2,898675', '130'],
  ])('%s — требуется решение инженера', (id, pressure, temp) => {
    const result = calc({ pressure, temp });
    const options = id === 'R16' ? ['ckti-a2-1-145', 'ckti-a2-2-200'] : ['ckti-b4-545', 'ckti-b5-515'];
    expect(result.ckti).toMatchObject({ regimeId: null, reason: 'CKTI_CHOICE', options });
    expect(result).toMatchObject({ selected: null, proposed: null, rows: [], sto: { blocked: true } });
    for (const catalog of options) {
      expect(calc({ pressure, temp, catalog }).ckti).toMatchObject({ manual: true, regimeId: catalog });
    }
  });

  test('R10, R15 — сверхкритическая область 2 и отказ в области 3', () => {
    const result = calc({ pressure: '23,898675', purpose: 'custom' });
    expect(result.ckti.regimeId).toBe('ckti-b1-545');
    expect(codes(result)).toContain('SUPERCRITICAL_STEAM_PURPOSE');
    expect(codes(calc({ pressure: '23,898675', temp: '560' }))).toContain('CKTI_NO_REGIME');
    expect(calc({ pressure: '23,898675', temp: '560' }).ckti.reasons).toEqual(['temperature']);
    expect(calc({ pressure: '15', temp: '555' }).ckti.reasons).toEqual(['pair']);
    expect(codes(calc({ pressure: '24,898675', temp: '380' }))).toEqual(['UNSUPPORTED_IF97_REGION']);
  });

  test('R11–R14 — перевод избыточного давления и независимые границы Б.3', () => {
    const limit = { pressure: '13,628675', temp: '545' };
    expect(calc(limit).state.pressureAbsPa).toBe(13730000);
    expect(calc(limit).ckti.regimeId).toBe('ckti-b3-545');
    expect(calc({ ...limit, pressure: '13,628676' }).ckti.regimeId).toBe('ckti-b1-545');
    expect(calc({ ...limit, temp: '545,001' }).ckti.regimeId).toBe('ckti-b2-560');
    expect(calc({ pressure: '13,63', atm: '95' }).ckti.regimeId).toBe('ckti-b3-545');
    expect(calc({ pressure: '13,63' }).ckti.regimeId).toBe('ckti-b1-545');
  });

  test.each([
    ['2,199999', '400', true], ['2,2', '400', false], ['2,200001', '105', false],
    ['2', '400,001', false], ['1,6', '90', true], ['6', '105', false],
  ])('подсказка 747 при %s МПа изб. и %s °C', (pressure, temp, available) => {
    const result = calc({ pressure, temp });
    expect(codes(result).includes('CKTI_747_AVAILABLE')).toBe(available);
    expect(result.catalogId).toBe('ckti-auto');
    expect(result.ckti.reason).toBe(temp === '90' || pressure === '2,200001' ? 'CKTI_CHOICE' : null);
  });

  test('низкие параметры не препятствуют ручному выбору водяного режима', () => {
    const result = calc({ pressure: '1,6', temp: '90', catalog: 'ckti-a2-2-200' });
    expect(result.sto.blocked).toBe(false);
    expect(codes(result)).toEqual(expect.arrayContaining(['CKTI_747_AVAILABLE', 'CKTI_WATER_LIMIT']));
    expect(calc({ pressure: '6', temp: '90', catalog: 'ckti-a2-2-200' }).ckti.reason).toBe('CKTI_INVALID_REGIME');
  });

  test('порог 70 кПа для пара относится к избыточному давлению, для воды проверяется температура', () => {
    expect(codes(calc({ pressure: '0,07' }))).toContain('CKTI_STEAM_LIMIT');
    expect(calc({ pressure: '0,070001' }).sto.blocked).toBe(false);
    expect(calc({ temp: '115' })).toMatchObject({ sto: { blocked: false }, ckti: { waterOutsideScope: true } });
    expect(codes(calc({ temp: '115,001' }))).not.toContain('CKTI_WATER_LIMIT');
    expect(calc({ temp: '115,001' }).sto.blocked).toBe(false);
    expect(calc({ temp: '215', catalog: 'ckti-b3-545' }).ckti.reasons).toEqual(['medium']);
    expect(calc({ mode: 'satLiquid', pressure: '1' }).ckti.regimeId).toBe('ckti-a2-2-200');
    expect(calc({ mode: 'satSteam', pressure: '1', purpose: 'saturated' }).ckti.options)
      .toEqual(['ckti-a2-1-450', 'ckti-a2-2-340']);
  });
});

describe('Выбор исполнения', () => {
  test.each([
    ['154', '219x28', '12Х1МФ', 54.585], ['175', '219x26', '15Х1М1Ф', 59.093],
    ['180', '245x32', '12Х1МФ', 51.742],
  ])('Б.3 при %s т/ч — диаметр важнее марки', (flow, pipeId, steel, speed) => {
    const result = calc({ flow });
    expect(result.rows).toHaveLength(32);
    expect(result.selected).toMatchObject({ pipeId, steel, velocityAccepted: true });
    expect(result.selected.velocityMS).toBeCloseTo(speed, 3);
    expect(result.selected).not.toHaveProperty('massKgM');
    expect(result.selected).not.toHaveProperty('dn');
  });

  test('А.2 — при двух допустимых стенках одной марки выбирается меньшая', () => {
    const result = calc({ catalog: 'ckti-a2-2-200', pressure: '3', temp: '200', vmin: '0,1', vmax: '0,2' });
    expect(result.selected).toMatchObject({ pipeId: '630x17', steel: '16ГС' });
    expect(result.rows.find(r => r.pipeId === '630x25').velocityAccepted).toBe(true);
    expect(result.rows.filter(r => r.pipeId.startsWith('720x'))).toHaveLength(2);
  });

  test('нет размера по скорости — режим сохраняется, ручной выбор сопровождается предупреждением', () => {
    const limits = { vmin: '1', vmax: '1' };
    expect(calc(limits)).toMatchObject({ ckti: { regimeId: 'ckti-b3-545' }, selected: null, sto: { blocked: false } });
    const result = calc(limits, 'ckti-b3-545:219x26:15h');
    expect(codes(result)).toContain('MANUAL_VELOCITY_OUT_OF_RANGE');
    expect(result.selectionMode).toBe('manual');
  });

  test('сноски не заменяют марку. Вариант из примечания выбирается явно', () => {
    const star = calc({ temp: '555' }, 'ckti-b2-560:76x13:15h');
    expect(star.selected.steel).toBe('15Х1М1Ф');
    expect(codes(star)).toContain('CKTI_STAR');
    const extra = calc({ temp: '510' }, 'ckti-b5-515:426x38:15h');
    expect(codes(extra)).toContain('CKTI_ALT');
    expect(extra.rows.filter(row => row.pipeId === '426x38')).toHaveLength(2);
  });

  test('устаревшее исполнение блокирует выдачу до повторного выбора', () => {
    const result = calc({ temp: '555' }, 'ckti-b3-545:219x26:15h');
    expect(codes(result)).toContain('CKTI_STALE_VARIANT');
    expect(result).toMatchObject({ selected: null, selectionMode: 'blocked', sto: { blocked: true } });
  });

  test('схема API отвергает смешение стандартов, неизвестные комбинации и обход ограничений', () => {
    const { stoCheck, ...base } = request();
    expect(codes(calculatePipeline(base))).toContain('REQUIRED_FIELD');
    expect(codes(calculatePipeline({ ...base, stoCheck: { ...stoCheck, allowOutside: true } }))).toContain('CKTI_OVERRIDE');
    for (const change of [
      { manualPipeId: '219x26' }, { manualVariantId: 'ckti-b3-545:219x26:12h' },
      { catalogId: 'ckti-b2-560', manualVariantId: 'ckti-b3-545:219x26:15h' },
      { catalogId: 'sto-747-all', manualVariantId: 'ckti-b3-545:219x26:15h' },
    ]) expect(codes(calculatePipeline({ ...request(), ...change }))).toContain('CKTI_BAD_VARIANT');
  });
});
