import { expect, test } from 'vitest';
import { searchTopics, topics } from '../../src/ui/guide/topics.js';

test('у каждого пояснения есть выделение внутри видимого фрагмента инструкции', () => {
  expect(topics).toHaveLength(12);
  for (const { crop, notes } of topics) {
    const [x, y, width, height] = crop;
    expect(notes.length).toBeGreaterThan(0);
    for (const { boxes } of notes) {
      expect(boxes.length).toBeGreaterThan(0);
      for (const [left, top, w, h] of boxes) {
        expect(left).toBeGreaterThanOrEqual(x);
        expect(top).toBeGreaterThanOrEqual(y);
        expect(w).toBeGreaterThan(0);
        expect(h).toBeGreaterThan(0);
        expect(left + w).toBeLessThanOrEqual(x + width);
        expect(top + h).toBeLessThanOrEqual(y + height);
      }
    }
  }
});

test('поиск по пояснениям и раскрываемым сообщениям не зависит от регистра, порядка слов и ё', () => {
  expect(searchTopics('  ')).toEqual(topics);
  expect(searchTopics('ПЕРЕГРЕВ 209,74')).toEqual([topics[5]]);
  expect(searchTopics('самотек заполнение')).toEqual([topics[7]]);
  expect(searchTopics('Б.5')).toContain(topics[4]);
  expect(searchTopics('загрузка проекта')).toEqual([topics[10]]);
  expect(searchTopics('сохранение проекта папку')).toEqual([topics[10]]);
  expect(searchTopics('импорт узла .pfnode')).toEqual([topics[10]]);
  expect(searchTopics('экспорт узла передать')).toEqual([topics[10]]);
  expect(searchTopics('Примерная ТЭЦ')).toEqual([topics[0]]);
  expect(searchTopics('абракадабра')).toEqual([]);
});
