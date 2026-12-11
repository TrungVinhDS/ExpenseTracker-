import { describe, expect, it } from 'vitest';
import { decide } from '../src/jev';
import { parseMessage } from '../src/parser';

const TODAY = '2026-12-11';
const p = (s: string) => parseMessage(s, TODAY);

describe('parseMessage — test case spec 5.4', () => {
  it('1 item', () => {
    expect(p('Ăn phở sáng nay 45k')).toEqual({ date: TODAY, items: [{ description: 'Ăn phở sáng nay', amount: 45000 }], ambiguous: [] });
  });
  it('3 item, tổng 135k', () => {
    const r = p('Sáng ăn phở 45k, trưa cơm gà 55k, tối uống trà sữa 35k');
    expect(r.items.map((i) => i.amount)).toEqual([45000, 55000, 35000]);
    expect(r.items.map((i) => i.description)).toEqual(['Sáng ăn phở', 'trưa cơm gà', 'tối uống trà sữa']);
  });
  it('2 item', () => {
    expect(p('Ăn sáng bánh mì 25k, cafe 30k').items).toEqual([
      { description: 'Ăn sáng bánh mì', amount: 25000 },
      { description: 'cafe', amount: 30000 },
    ]);
  });
  it('triệu', () => expect(p('Được trả lương 15 triệu').items).toEqual([{ description: 'Được trả lương', amount: 15_000_000 }]));
  it('hôm qua', () => {
    const r = p('Hôm qua mua áo 500k');
    expect(r.date).toBe('2026-12-10');
    expect(r.items).toEqual([{ description: 'mua áo', amount: 500000 }]);
  });
  it('1tr2', () => expect(p('Đổ xăng 1tr2').items[0].amount).toBe(1_200_000));
  it('số không đơn vị < 1000 → hỏi lại', () => expect(p('cafe 30')).toMatchObject({ items: [], ambiguous: ['30'] }));
  it('không có số tiền', () => expect(p('ăn trưa')).toMatchObject({ items: [], ambiguous: [] }));
});

describe('amount formats — spec 5.2', () => {
  const amt = (s: string) => p(`x ${s}`).items[0]?.amount;
  it.each([
    ['45k', 45000], ['45 nghìn', 45000], ['45 ngàn', 45000], ['45n', 45000],
    ['15tr', 15e6], ['15m', 15e6], ['1tr5', 1.5e6], ['1.5tr', 1.5e6], ['1,5 triệu', 1.5e6],
    ['2k5', 2500], ['45.000', 45000], ['45,000', 45000], ['45000đ', 45000], ['45000 vnd', 45000],
  ])('%s', (s, v) => expect(amt(s)).toBe(v));
});

describe('edge cases', () => {
  it('số nhỏ trong mô tả không bị hỏi lại', () =>
    expect(p('ăn với 3 người 300k').items).toEqual([{ description: 'ăn với 3 người', amount: 300000 }]));
  it('đơn vị dính chữ', () => expect(p('mua 2 món 120k').items[0].amount).toBe(120000));
  it('dd/mm', () => expect(p('05/12 mua sách 120k').date).toBe('2026-12-05'));
  it('dd/mm ở tương lai → năm trước', () => expect(p('20/12 mua sách 120k').date).toBe('2025-12-20'));
  it('đoạn không có tiền nối vào đoạn sau', () =>
    expect(p('ăn sáng, bánh mì 25k').items).toEqual([{ description: 'ăn sáng bánh mì', amount: 25000 }]));
  it('dấu "và"', () => expect(p('phở 45k và cafe 30k').items).toHaveLength(2));
});

describe('decide — ngưỡng confidence', () => {
  const v = (choice: string, confidence: number) => ({ choice, confidence, probabilities: {}, model: 'm' });
  it('0.85 → auto', () => expect(decide(v('food.lunch', 0.85))).toBe('auto'));
  it('0.84 → confirm', () => expect(decide(v('food.lunch', 0.84))).toBe('confirm'));
  it('0.60 → confirm', () => expect(decide(v('food.lunch', 0.6))).toBe('confirm'));
  it('0.59 → pick', () => expect(decide(v('food.lunch', 0.59))).toBe('pick'));
  it('danh mục lạ → pick', () => expect(decide(v('food.pizza', 0.99))).toBe('pick'));
  it('Jev lỗi → pick', () => expect(decide(null)).toBe('pick'));
});

describe('English input', () => {
  it('yesterday', () => {
    const r = p('Yesterday shirt 500k');
    expect(r.date).toBe('2026-12-10');
    expect(r.items).toEqual([{ description: 'shirt', amount: 500000 }]);
  });
  it('"and" splits items', () =>
    expect(p('coffee 30k and lunch 55k').items).toEqual([
      { description: 'coffee', amount: 30000 },
      { description: 'lunch', amount: 55000 },
    ]));
});
