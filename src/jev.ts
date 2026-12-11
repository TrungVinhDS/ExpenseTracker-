// Calls Jev directly on the TypeSafe API (Cloudflare's route needs prepaid credits).
// Only classifies; the parser splits entries.
import { CATEGORIES, isCategory } from './categories';
import type { Item } from './parser';

export type Verdict = { choice: string | null; confidence: number; probabilities: unknown; model: string };
export type Decision = 'auto' | 'confirm' | 'pick';

export const HIGH = 0.85;
export const LOW = 0.6;

const MEAL_HINT =
  ' If it is a meal and the meal is not named, use local_time: before 10:30 is breakfast, 10:30 to 15:00 is lunch, after 17:00 is dinner.';

const CRITERIA = Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, v.criteria]));

/** Ngưỡng confidence → hành động. Danh mục lạ = chọn tay. */
export function decide(v: Verdict | null): Decision {
  if (!v || !isCategory(v.choice)) return 'pick';
  if (v.confidence >= HIGH) return 'auto';
  if (v.confidence >= LOW) return 'confirm';
  return 'pick';
}

/** One call per message. Error or over 8 s → null (every item is picked by hand). */
export async function classify(apiKey: string, message: string, items: Item[], localTime: string | null): Promise<(Verdict | null)[] | null> {
  const questions = Object.fromEntries(
    items.map((_, i) => [
      `item_${i}`,
      { type: 'choice', instructions: `Pick the spending or income category for item_${i}.${MEAL_HINT}`, criteria: CRITERIA },
    ]),
  );
  const state = {
    message,
    locale: 'vi-VN',
    ...(localTime ? { local_time: localTime } : {}),
    items: items.map((it, i) => ({ id: `item_${i}`, description: it.description, amount_vnd: it.amount })),
  };
  try {
    const r = await fetch('https://api.typesafe.ai/v1/systemone', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      // Pinned version: an alias could move and shift the confidence thresholds.
      body: JSON.stringify({ model: 'jev-1.14.0', state, questions }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error(`jev ${r.status}: ${await r.text()}`);
    const res: any = await r.json();
    return items.map((_, i) => {
      const a = res?.answers?.[`item_${i}`];
      if (!a) return null;
      return {
        choice: typeof a.choice === 'string' ? a.choice : null,
        confidence: Number(a.confidence) || 0,
        probabilities: a.probabilities ?? {},
        model: String(res.model ?? 'jev-1.14.0'),
      };
    });
  } catch (e) {
    console.error('jev failed', e);
    return null;
  }
}
