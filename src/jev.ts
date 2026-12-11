// Gọi Jev (typesafe/jev) qua binding Workers AI. Chỉ phân loại, không tách giao dịch.
import { CATEGORIES, isCategory } from './categories';
import type { Item } from './parser';

export type Verdict = { choice: string | null; confidence: number; probabilities: unknown; model: string };
export type Decision = 'auto' | 'confirm' | 'pick';

export const HIGH = 0.85;
export const LOW = 0.6;

const CRITERIA = Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, v.criteria]));

/** Ngưỡng confidence → hành động. Danh mục lạ = chọn tay. */
export function decide(v: Verdict | null): Decision {
  if (!v || !isCategory(v.choice)) return 'pick';
  if (v.confidence >= HIGH) return 'auto';
  if (v.confidence >= LOW) return 'confirm';
  return 'pick';
}

/** 1 lần gọi cho cả tin nhắn. Lỗi hoặc quá 5 giây → null (mọi item chọn tay). */
export async function classify(ai: Ai, message: string, items: Item[]): Promise<(Verdict | null)[] | null> {
  const questions = Object.fromEntries(
    items.map((_, i) => [
      `item_${i}`,
      { type: 'choice', instructions: `Pick the spending or income category for item_${i}.`, criteria: CRITERIA },
    ]),
  );
  const state = {
    message,
    locale: 'vi-VN',
    items: items.map((it, i) => ({ id: `item_${i}`, description: it.description, amount_vnd: it.amount })),
  };
  try {
    const call = (ai as any).run('typesafe/jev', { state, questions });
    const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error('jev timeout')), 5000));
    const res: any = await Promise.race([call, timeout]);
    return items.map((_, i) => {
      const a = res?.answers?.[`item_${i}`];
      if (!a) return null;
      return {
        choice: typeof a.choice === 'string' ? a.choice : null,
        confidence: Number(a.confidence) || 0,
        probabilities: a.probabilities ?? {},
        model: String(res.model ?? 'typesafe/jev'),
      };
    });
  } catch (e) {
    console.error('jev failed', e);
    return null;
  }
}
