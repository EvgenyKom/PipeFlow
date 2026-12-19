import { expect, test } from 'vitest';
import { topics } from '../../src/ui/guide/topics.js';

test('у каждого пояснения есть выделение внутри видимого фрагмента инструкции', () => {
  expect(topics).toHaveLength(6);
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
