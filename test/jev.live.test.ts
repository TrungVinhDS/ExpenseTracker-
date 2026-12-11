// Real Jev calls. Runs only with JEV_API_KEY set: JEV_API_KEY=... npx vitest run test/jev.live.test.ts
import { describe, expect, it } from 'vitest';
import { classify } from '../src/jev';

const key = process.env.JEV_API_KEY;
const pick = async (text: string, amount: number, time: string | null) =>
  (await classify(key!, text, [{ description: text, amount }], time))?.[0]?.choice;

describe.skipIf(!key)('Jev live', () => {
  it('nhậu → party', async () => expect(await pick('nhậu với bạn', 300000, '20:30')).toBe('food.party'), 20000);
  it('bia → party', async () => expect(await pick('bia tiệc công ty', 200000, '19:00')).toBe('food.party'), 20000);
  it('phở at 7:30 → breakfast', async () => expect(await pick('phở', 45000, '07:30')).toBe('food.breakfast'), 20000);
  it('cơm at 12:15 → lunch', async () => expect(await pick('cơm gà', 55000, '12:15')).toBe('food.lunch'), 20000);
  it('cơm at 19:40 → dinner', async () => expect(await pick('cơm tấm', 50000, '19:40')).toBe('food.dinner'), 20000);
  it('ăn sáng named, late time → breakfast', async () => expect(await pick('ăn sáng bánh mì', 25000, '13:00')).toBe('food.breakfast'), 20000);
  it('trà sữa → coffee', async () => expect(await pick('trà sữa', 35000, '15:00')).toBe('food.coffee'), 20000);
});

describe.skipIf(!key)('Jev live — income sources', () => {
  it('lương → salary', async () => expect(await pick('nhận lương tháng 12', 15_000_000, '09:00')).toBe('income.salary'), 20000);
  it('task freelance → freelance', async () => expect(await pick('nhận tiền task freelance', 2_000_000, '21:00')).toBe('income.freelance'), 20000);
  it('khách trả → freelance', async () => expect(await pick('khách trả tiền dự án web', 5_000_000, '14:00')).toBe('income.freelance'), 20000);
  it('thưởng → other income', async () => expect(await pick('thưởng tết', 3_000_000, '10:00')).toBe('income.other'), 20000);
});
