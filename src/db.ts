// Mọi câu SQL. Luôn dùng ? binding.
import type { Verdict } from './jev';

export type Tx = {
  id: number; user_id: number; type: string; amount: number; description: string;
  category: string | null; occurred_on: string; status: string;
};

export async function markUpdate(db: D1Database, updateId: number): Promise<boolean> {
  const r = await db.prepare('INSERT OR IGNORE INTO bot_updates (update_id) VALUES (?)').bind(updateId).run();
  return r.meta.changes > 0; // false = update trùng
}

export async function ensureUser(db: D1Database, telegramId: number): Promise<number> {
  await db.prepare('INSERT OR IGNORE INTO users (telegram_id) VALUES (?)').bind(telegramId).run();
  const row = await db.prepare('SELECT id FROM users WHERE telegram_id = ?').bind(telegramId).first<{ id: number }>();
  return row!.id;
}

export async function insertTx(
  db: D1Database,
  t: { userId: number; type: string; amount: number; description: string; category: string | null; date: string; status: string; msgId: number },
): Promise<number> {
  const r = await db
    .prepare(
      `INSERT INTO transactions (user_id, type, amount, description, category, occurred_on, status, source_msg)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    )
    .bind(t.userId, t.type, t.amount, t.description, t.category, t.date, t.status, t.msgId)
    .first<{ id: number }>();
  return r!.id;
}

export async function insertClassification(db: D1Database, txId: number, v: Verdict, final: string | null) {
  await db
    .prepare(
      `INSERT INTO ai_classifications (transaction_id, model, predicted, confidence, probabilities, final_category)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(txId, v.model, v.choice ?? '', v.confidence, JSON.stringify(v.probabilities), final)
    .run();
}

export async function getTx(db: D1Database, userId: number, id: number): Promise<Tx | null> {
  return db.prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?').bind(id, userId).first<Tx>();
}

/** Xác nhận giao dịch với danh mục cuối. Ghi final_category để đo độ chính xác của AI. */
export async function confirmTx(db: D1Database, id: number, category: string, type: string) {
  await db.batch([
    db.prepare("UPDATE transactions SET category = ?, type = ?, status = 'confirmed' WHERE id = ?").bind(category, type, id),
    db.prepare('UPDATE ai_classifications SET final_category = ? WHERE transaction_id = ?').bind(category, id),
  ]);
}

export async function deleteTx(db: D1Database, userId: number, id: number) {
  await db.prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?').bind(id, userId).run();
}

export async function lastTx(db: D1Database, userId: number): Promise<Tx | null> {
  return db.prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 1').bind(userId).first<Tx>();
}

export async function txOn(db: D1Database, userId: number, date: string): Promise<Tx[]> {
  const r = await db
    .prepare("SELECT * FROM transactions WHERE user_id = ? AND status = 'confirmed' AND occurred_on = ? ORDER BY id")
    .bind(userId, date)
    .all<Tx>();
  return r.results;
}

export async function totals(db: D1Database, userId: number, from: string, to: string) {
  const r = await db
    .prepare(
      `SELECT type, SUM(amount) AS total FROM transactions
       WHERE user_id = ? AND status = 'confirmed' AND occurred_on BETWEEN ? AND ? GROUP BY type`,
    )
    .bind(userId, from, to)
    .all<{ type: string; total: number }>();
  const get = (t: string) => r.results.find((x) => x.type === t)?.total ?? 0;
  return { expense: get('expense'), income: get('income') };
}

export async function byGroup(db: D1Database, userId: number, from: string, to: string) {
  const r = await db
    .prepare(
      `SELECT CASE WHEN category LIKE 'food.%' THEN category
              ELSE COALESCE(substr(category, 1, instr(category, '.') - 1), 'other') END AS grp,
              SUM(amount) AS total
       FROM transactions
       WHERE user_id = ? AND status = 'confirmed' AND type = 'expense' AND occurred_on BETWEEN ? AND ?
       GROUP BY grp ORDER BY total DESC`,
    )
    .bind(userId, from, to)
    .all<{ grp: string; total: number }>();
  return r.results;
}

export async function byMonth(db: D1Database, userId: number, from: string) {
  const r = await db
    .prepare(
      `SELECT substr(occurred_on, 1, 7) AS ym, SUM(amount) AS total FROM transactions
       WHERE user_id = ? AND status = 'confirmed' AND type = 'expense' AND occurred_on >= ?
       GROUP BY ym ORDER BY ym`,
    )
    .bind(userId, from)
    .all<{ ym: string; total: number }>();
  return r.results;
}

export async function recent(db: D1Database, userId: number, limit = 20) {
  const r = await db
    .prepare(
      `SELECT t.*, a.confidence, a.predicted, a.final_category FROM transactions t
       LEFT JOIN ai_classifications a ON a.transaction_id = t.id
       WHERE t.user_id = ? ORDER BY t.occurred_on DESC, t.id DESC LIMIT ?`,
    )
    .bind(userId, limit)
    .all<Tx & { confidence: number | null; predicted: string | null; final_category: string | null }>();
  return r.results;
}

export async function setOpening(db: D1Database, userId: number, amount: number) {
  await db.prepare('UPDATE users SET opening_balance = ? WHERE id = ?').bind(amount, userId).run();
}

/** All-time balance: opening + income - expense. Pending entries do not count. */
export async function balance(db: D1Database, userId: number) {
  const r = await db
    .prepare(
      `SELECT u.opening_balance AS opening,
              COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount END), 0) AS income,
              COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount END), 0) AS expense
       FROM users u LEFT JOIN transactions t ON t.user_id = u.id AND t.status = 'confirmed'
       WHERE u.id = ? GROUP BY u.id`,
    )
    .bind(userId)
    .first<{ opening: number; income: number; expense: number }>();
  const o = r ?? { opening: 0, income: 0, expense: 0 };
  return { ...o, balance: o.opening + o.income - o.expense };
}

export async function incomeBySource(db: D1Database, userId: number, from: string, to: string) {
  const r = await db
    .prepare(
      `SELECT category, SUM(amount) AS total FROM transactions
       WHERE user_id = ? AND status = 'confirmed' AND type = 'income' AND occurred_on BETWEEN ? AND ?
       GROUP BY category ORDER BY total DESC`,
    )
    .bind(userId, from, to)
    .all<{ category: string; total: number }>();
  return r.results;
}

export async function pendingCount(db: D1Database, userId: number): Promise<number> {
  const r = await db.prepare("SELECT COUNT(*) AS n FROM transactions WHERE user_id = ? AND status = 'pending'").bind(userId).first<{ n: number }>();
  return r?.n ?? 0;
}

export async function ownerUserId(db: D1Database, telegramId: number): Promise<number | null> {
  const r = await db.prepare('SELECT id FROM users WHERE telegram_id = ?').bind(telegramId).first<{ id: number }>();
  return r?.id ?? null;
}
