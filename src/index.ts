// Worker: POST /tg (Telegram webhook), GET /d?key=… (dashboard). Route khác: 404.
import { CATEGORIES, GROUPS, groupOf, isCategory, labelOf, typeOf } from './categories';
import * as db from './db';
import { renderDashboard } from './dashboard';
import { classify, decide } from './jev';
import { parseMessage, todayVN } from './parser';
import { answer, edit, esc, send, vnd, type Keyboard } from './telegram';

export interface Env {
  DB: D1Database;
  AI: Ai;
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  DASHBOARD_KEY: string;
  OWNER_TELEGRAM_ID: string;
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);

    if (req.method === 'POST' && url.pathname === '/tg') {
      if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TELEGRAM_WEBHOOK_SECRET) {
        return new Response('unauthorized', { status: 401 });
      }
      const update: any = await req.json();
      if (!(await db.markUpdate(env.DB, update.update_id))) return new Response('dup');
      // Trả 200 ngay, xử lý sau: Telegram gửi lại update nếu chờ lâu.
      ctx.waitUntil(handle(update, env, url.origin).catch((e) => console.error('handle failed', e)));
      return new Response('ok');
    }

    if (req.method === 'GET' && url.pathname === '/d') {
      const key = url.searchParams.get('key');
      if (!env.DASHBOARD_KEY || key !== env.DASHBOARD_KEY || !env.OWNER_TELEGRAM_ID) {
        return new Response('not found', { status: 404 });
      }
      const userId = await db.ownerUserId(env.DB, Number(env.OWNER_TELEGRAM_ID));
      const html = await renderDashboard(env.DB, userId, todayVN());
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    }

    return new Response('not found', { status: 404 });
  },
};

const HELP = `Nhập chi tiêu bằng tiếng Việt, ví dụ:
• <code>Ăn phở 45k, cafe 30k</code>
• <code>Hôm qua mua áo 500k</code>
• <code>Được trả lương 15 triệu</code>

Lệnh:
/today — chi tiêu hôm nay
/month — báo cáo tháng này
/undo — xóa giao dịch mới nhất
/dashboard — link xem dashboard`;

async function handle(update: any, env: Env, origin: string) {
  const from = update.message?.from ?? update.callback_query?.from;
  if (!from) return;
  const token = env.TELEGRAM_BOT_TOKEN;

  // Chưa đặt chủ bot: chỉ báo ID để cấu hình. Đã đặt: người khác bị bỏ qua.
  if (!env.OWNER_TELEGRAM_ID) {
    if (update.message) await send(token, update.message.chat.id, `ID của bạn: <code>${from.id}</code>\nĐặt OWNER_TELEGRAM_ID = ID này trong wrangler.jsonc, rồi deploy lại.`);
    return;
  }
  if (String(from.id) !== env.OWNER_TELEGRAM_ID) return;

  const userId = await db.ensureUser(env.DB, from.id);
  if (update.callback_query) return onCallback(update.callback_query, userId, env);

  const msg = update.message;
  const text: string | undefined = msg?.text;
  if (!text) return;
  const chat = msg.chat.id;

  if (text.startsWith('/')) return onCommand(text.split(/[\s@]/)[0], chat, userId, env, origin);

  const today = todayVN();
  const { date, items, ambiguous } = parseMessage(text, today);
  if (ambiguous.length) {
    return send(token, chat, `Số tiền chưa rõ: <b>${esc(ambiguous.join(', '))}</b>\nViết rõ đơn vị, ví dụ 30k hoặc 30.000đ, rồi gửi lại.`);
  }
  if (!items.length) return send(token, chat, `Tôi không thấy số tiền.\n\n${HELP}`);

  const verdicts = (await classify(env.AI, text, items)) ?? items.map(() => null);
  const lines: string[] = [];
  const kb: Keyboard = [];
  let pending = 0;

  for (const [i, it] of items.entries()) {
    const v = verdicts[i];
    const d = decide(v);
    const category = d === 'pick' ? null : v!.choice;
    const id = await db.insertTx(env.DB, {
      userId, type: typeOf(category), amount: it.amount, description: it.description,
      category, date, status: d === 'auto' ? 'confirmed' : 'pending', msgId: msg.message_id,
    });
    if (v) await db.insertClassification(env.DB, id, v, d === 'auto' ? category : null);

    const head = `<b>${esc(it.description)}</b> — ${vnd(it.amount)}`;
    const short = it.description.slice(0, 18);
    if (d === 'auto') {
      lines.push(`✓ ${head}\n    ${labelOf(category)}`);
      kb.push([{ text: `Sửa: ${short}`, callback_data: `ed:${id}` }]);
    } else if (d === 'confirm') {
      pending++;
      lines.push(`? ${head}\n    Đoán: ${labelOf(category)} (${Math.round(v!.confidence * 100)}%)`);
      kb.push([{ text: `Đúng: ${short}`, callback_data: `ok:${id}` }, { text: 'Đổi', callback_data: `ed:${id}` }]);
    } else {
      pending++;
      lines.push(`! ${head}\n    Chưa có danh mục`);
      kb.push([{ text: `Chọn danh mục: ${short}`, callback_data: `ed:${id}` }]);
    }
  }

  const total = items.reduce((s, it) => s + it.amount, 0);
  const dateNote = date === today ? '' : ` (ngày ${date.slice(8)}/${date.slice(5, 7)})`;
  let out = `Đã nhận ${items.length} giao dịch${dateNote}:\n\n${lines.join('\n')}\n\nTổng: <b>${vnd(total)}</b>`;
  if (pending) out += `\n${pending} giao dịch chờ xác nhận, chưa tính vào báo cáo.`;
  await send(token, chat, out, kb);
}

function groupKeyboard(id: number): Keyboard {
  const keys = Object.keys(GROUPS);
  const rows: Keyboard = [];
  for (let i = 0; i < keys.length; i += 3) {
    rows.push(keys.slice(i, i + 3).map((g) => ({ text: GROUPS[g], callback_data: `g:${id}:${g}` })));
  }
  return rows;
}

function subKeyboard(id: number, group: string): Keyboard {
  const keys = Object.keys(CATEGORIES).filter((k) => groupOf(k) === group);
  const rows: Keyboard = [];
  for (let i = 0; i < keys.length; i += 2) {
    rows.push(keys.slice(i, i + 2).map((k) => ({ text: CATEGORIES[k].label, callback_data: `c:${id}:${k}` })));
  }
  rows.push([{ text: '‹ Quay lại', callback_data: `b:${id}` }]);
  return rows;
}

async function onCallback(cq: any, userId: number, env: Env) {
  const token = env.TELEGRAM_BOT_TOKEN;
  const [action, idStr, arg] = String(cq.data ?? '').split(':');
  const id = Number(idStr);
  const chat = cq.message?.chat.id;
  const mid = cq.message?.message_id;
  const tx = await db.getTx(env.DB, userId, id);
  if (!tx) return answer(token, cq.id, 'Không tìm thấy giao dịch');
  const title = `<b>${esc(tx.description)}</b> — ${vnd(tx.amount)}`;

  switch (action) {
    case 'ok':
      if (!tx.category) return answer(token, cq.id, 'Chưa có danh mục');
      await db.confirmTx(env.DB, id, tx.category, typeOf(tx.category));
      return answer(token, cq.id, `Đã lưu: ${labelOf(tx.category)}`);
    case 'ed':
      await answer(token, cq.id);
      return send(token, chat, `Chọn nhóm cho ${title}`, groupKeyboard(id));
    case 'b':
      await answer(token, cq.id);
      return edit(token, chat, mid, `Chọn nhóm cho ${title}`, groupKeyboard(id));
    case 'g':
      if (!(arg in GROUPS)) return answer(token, cq.id);
      await answer(token, cq.id);
      return edit(token, chat, mid, `Chọn danh mục cho ${title}`, subKeyboard(id, arg));
    case 'c':
      if (!isCategory(arg)) return answer(token, cq.id, 'Danh mục không hợp lệ');
      await db.confirmTx(env.DB, id, arg, typeOf(arg));
      await answer(token, cq.id, 'Đã lưu');
      return edit(token, chat, mid, `✓ ${title}\n    ${labelOf(arg)}`);
    case 'x':
      await db.deleteTx(env.DB, userId, id);
      await answer(token, cq.id, 'Đã xóa');
      return edit(token, chat, mid, `Đã xóa: ${title}`);
    default:
      return answer(token, cq.id);
  }
}

async function onCommand(cmd: string, chat: number, userId: number, env: Env, origin: string) {
  const token = env.TELEGRAM_BOT_TOKEN;
  const today = todayVN();
  const ym = today.slice(0, 7);

  switch (cmd) {
    case '/start':
    case '/help':
      return send(token, chat, HELP);

    case '/today': {
      const rows = await db.txOn(env.DB, userId, today);
      if (!rows.length) return send(token, chat, 'Hôm nay chưa có giao dịch.');
      const spent = rows.filter((r) => r.type === 'expense').reduce((s, r) => s + r.amount, 0);
      const lines = rows.map((r) => `• ${esc(r.description)} — ${r.type === 'income' ? '+' : ''}${vnd(r.amount)}`);
      return send(token, chat, `<b>Hôm nay</b>\n${lines.join('\n')}\n\nĐã chi: <b>${vnd(spent)}</b>`);
    }

    case '/month': {
      const [from, to] = [`${ym}-01`, `${ym}-31`];
      const t = await db.totals(env.DB, userId, from, to);
      const groups = await db.byGroup(env.DB, userId, from, to);
      const lines = groups.map((g) => {
        const pct = t.expense ? Math.round((g.total / t.expense) * 100) : 0;
        return `• ${GROUPS[g.grp] ?? g.grp}: ${vnd(g.total)} (${pct}%)`;
      });
      return send(
        token, chat,
        `<b>Tháng ${ym.slice(5)}/${ym.slice(0, 4)}</b>\nThu: ${vnd(t.income)}\nChi: ${vnd(t.expense)}\nCòn lại: <b>${vnd(t.income - t.expense)}</b>` +
          (lines.length ? `\n\n${lines.join('\n')}` : ''),
      );
    }

    case '/undo': {
      const tx = await db.lastTx(env.DB, userId);
      if (!tx) return send(token, chat, 'Chưa có giao dịch nào.');
      return send(token, chat, `Xóa giao dịch mới nhất?\n<b>${esc(tx.description)}</b> — ${vnd(tx.amount)}`, [
        [{ text: 'Xóa', callback_data: `x:${tx.id}` }],
      ]);
    }

    case '/dashboard':
      if (!env.DASHBOARD_KEY) return send(token, chat, 'Chưa đặt DASHBOARD_KEY.');
      return send(token, chat, 'Dashboard (đừng chia sẻ link này):', [[{ text: 'Mở dashboard', url: `${origin}/d?key=${env.DASHBOARD_KEY}` }]]);

    default:
      return send(token, chat, HELP);
  }
}
