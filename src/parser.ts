// Tách tin nhắn tiếng Việt thành các giao dịch. Code thuần, không AI.

export type Item = { description: string; amount: number };
export type Parsed = { date: string; items: Item[]; ambiguous: string[] };

const UNIT = '(triệu|tr|nghìn|ngàn|k|m|n|vnđ|vnd|đồng|đ)';
const AMOUNT_RE = new RegExp(`(\\d[\\d.,]*)\\s*${UNIT}?(\\d{0,3})`, 'giu');
const LETTER = /\p{L}/u;
const MAX_AMOUNT = 10_000_000_000;

function addDays(iso: string, n: number): string {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Ngày hôm nay theo giờ VN (UTC+7), dạng YYYY-MM-DD. */
export function todayVN(now = Date.now()): string {
  return new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
}

/** Tìm từ chỉ ngày, trả về ngày và phần text đã bỏ từ đó. */
export function parseDate(text: string, today: string): { date: string; rest: string } {
  const rel: [RegExp, number][] = [
    [/hôm\s+nay|\btoday\b/iu, 0], [/hôm\s+qua|\byesterday\b/iu, -1], [/hôm\s+kia/iu, -2],
  ];
  for (const [re, n] of rel) {
    if (re.test(text)) return { date: addDays(today, n), rest: text.replace(re, ' ') };
  }
  const m = text.match(/(?<!\d)(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?(?!\d)/);
  if (m) {
    const [d, mo] = [Number(m[1]), Number(m[2])];
    let y = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
    let iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (!m[3] && iso > today) iso = `${y - 1}${iso.slice(4)}`;
    const check = new Date(iso + 'T00:00:00Z');
    if (!isNaN(check.getTime()) && check.toISOString().slice(0, 10) === iso) {
      return { date: iso, rest: text.replace(m[0], ' ') };
    }
  }
  return { date: today, rest: text };
}

type Hit = { index: number; end: number; amount: number | null; raw: string };

function toAmount(raw: string, unit: string | undefined, tail: string): number | null {
  raw = raw.replace(/[.,]+$/, '');
  const u = unit?.toLowerCase();
  const mult = u === 'triệu' || u === 'tr' || u === 'm' ? 1e6 : u === 'nghìn' || u === 'ngàn' || u === 'k' || u === 'n' ? 1e3 : 1;
  if (mult > 1) {
    let v = Number(raw.replace(',', '.'));
    if (isNaN(v)) return null;
    if (tail) v += Number('0.' + tail); // 1tr5 = 1.5tr, 2k5 = 2.5k
    return Math.round(v * mult);
  }
  if (/^\d{1,3}([.,]\d{3})+$/.test(raw)) return Number(raw.replace(/[.,]/g, ''));
  if (/^\d+$/.test(raw)) {
    const v = Number(raw);
    return v >= 1000 ? v : null; // "cafe 30": không đoán
  }
  return null;
}

function findAmounts(seg: string): Hit[] {
  const hits: Hit[] = [];
  for (const m of seg.matchAll(AMOUNT_RE)) {
    const start = m.index!;
    if (start > 0 && LETTER.test(seg[start - 1])) continue; // "abc123"
    let full = m[0];
    const raw = m[1];
    let unit: string | undefined = m[2];
    let tail = m[3] ?? '';
    // Đơn vị dính vào chữ phía sau ("45 mua") thì không phải đơn vị.
    if (unit && LETTER.test(seg[start + full.length] ?? '')) {
      full = full.slice(0, full.indexOf(unit)).trimEnd();
      unit = undefined;
      tail = '';
    }
    const amount = toAmount(raw, unit, tail);
    hits.push({ index: start, end: start + full.length, amount, raw: full.trim() });
  }
  return hits;
}

function clean(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/^[\s,.;:+\-]+|[\s,.;:+\-]+$/g, '').trim();
}

export function parseMessage(text: string, today: string): Parsed {
  const { date, rest } = parseDate(text, today);
  // Dấu phẩy giữa 2 chữ số ("1,5tr", "45,000") là một phần của số, không tách.
  const segments = rest.split(/[;\n]|(?<!\d),|,(?!\d)|\s+(?:và|and)\s+|\s+\+\s+/iu);
  const items: Item[] = [];
  const ambiguous: string[] = [];
  let carry = '';

  for (const seg of segments) {
    let hits = findAmounts(seg);
    // "ăn với 3 người 300k": số nhỏ không đơn vị là một phần mô tả nếu đoạn có số tiền thật.
    if (hits.some((h) => h.amount !== null)) hits = hits.filter((h) => h.amount !== null);
    if (hits.length === 0) {
      carry = clean(`${carry} ${seg}`);
      continue;
    }
    let prev = 0;
    hits.forEach((h, i) => {
      let desc = seg.slice(prev, h.index);
      if (i === hits.length - 1) desc += ' ' + seg.slice(h.end); // chữ sau số tiền cuối
      if (i === 0 && carry) desc = `${carry} ${desc}`;
      prev = h.end;
      if (h.amount === null) {
        ambiguous.push(h.raw);
      } else if (h.amount > 0 && h.amount <= MAX_AMOUNT) {
        items.push({ description: clean(desc) || 'No description', amount: h.amount });
      } else {
        ambiguous.push(h.raw);
      }
    });
    carry = '';
  }
  return { date, items, ambiguous };
}
