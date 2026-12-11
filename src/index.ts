// Worker: POST /tg (Telegram webhook), GET /d?key=… (dashboard). Other routes: 404.
import { CATEGORIES, GROUPS, groupOf, isCategory, labelOf, reportLabel, typeOf } from './categories';
import * as db from './db';
import { renderDashboard } from './dashboard';
import { classify, decide } from './jev';
import { parseMessage, todayVN } from './parser';
import { answer, edit, esc, send, vnd, type Keyboard } from './telegram';

export interface Env {
  DB: D1Database;
  JEV_API_KEY: string;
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
      // Reply 200 now, work later: Telegram resends slow updates.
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

  // Cron (wrangler.jsonc "triggers"): daily reminder to log spending.
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(remind(env).catch((e) => console.error('remind failed', e)));
  },
};

async function remind(env: Env) {
  if (!env.OWNER_TELEGRAM_ID) return;
  const chat = Number(env.OWNER_TELEGRAM_ID); // private chat id = user id
  const userId = await db.ensureUser(env.DB, chat);
  const rows = await db.txOn(env.DB, userId, todayVN());
  const pending = await db.pendingCount(env.DB, userId);
  let text: string;
  if (!rows.length) {
    text = 'Did you spend anything today? Send it here, like:\n<code>phở 45k, cafe 30k</code>';
  } else {
    const spent = rows.filter((r) => r.type === 'expense').reduce((s, r) => s + r.amount, 0);
    text = `Today: ${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}, spent <b>${vnd(spent)}</b>.\nAnything else? Send it here.`;
  }
  if (pending) text += `\n\n${pending} ${pending === 1 ? 'entry is' : 'entries are'} waiting for a category. Tap the buttons above to finish.`;
  await send(env.TELEGRAM_BOT_TOKEN, chat, text);
}

const HELP = `Send what you spent, in Vietnamese or English. Examples:
• <code>Ăn phở 45k, cafe 30k</code>
• <code>Yesterday shirt 500k</code>
• <code>Salary 15tr</code>

Commands:
/today — today's spending
/month — this month's report
/undo — delete the last entry
/balance — money you have now
/balance 50tr — set the money you had at the start
/dashboard — open the dashboard`;

async function handle(update: any, env: Env, origin: string) {
  const from = update.message?.from ?? update.callback_query?.from;
  if (!from) return;
  const token = env.TELEGRAM_BOT_TOKEN;

  // No owner set: only tell the sender their ID. Owner set: ignore everyone else.
  if (!env.OWNER_TELEGRAM_ID) {
    if (update.message) await send(token, update.message.chat.id, `Your ID: <code>${from.id}</code>\nPut this ID in OWNER_TELEGRAM_ID in wrangler.jsonc, then deploy again.`);
    return;
  }
  if (String(from.id) !== env.OWNER_TELEGRAM_ID) return;

  const userId = await db.ensureUser(env.DB, from.id);
  if (update.callback_query) return onCallback(update.callback_query, userId, env);

  const msg = update.message;
  const text: string | undefined = msg?.text;
  if (!text) return;
  const chat = msg.chat.id;

  if (text.startsWith('/')) {
    const [cmd, ...rest] = text.split(/\s+/);
    return onCommand(cmd.split('@')[0], rest.join(' '), chat, userId, env, origin);
  }

  const today = todayVN();
  const { date, items, ambiguous } = parseMessage(text, today);
  if (ambiguous.length) {
    return send(token, chat, `Not sure about this amount: <b>${esc(ambiguous.join(', '))}</b>\nAdd a unit, like 30k or 30.000, and send again.`);
  }
  if (!items.length) return send(token, chat, `I can't find an amount.\n\n${HELP}`);

  // Time of day helps Jev pick the meal. Only for today's entries.
  const hhmm = new Date((msg.date * 1000) + 7 * 3600_000).toISOString().slice(11, 16);
  const verdicts = (await classify(env.JEV_API_KEY, text, items, date === today ? hhmm : null)) ?? items.map(() => null);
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
      kb.push([{ text: `Edit: ${short}`, callback_data: `ed:${id}` }]);
    } else if (d === 'confirm') {
      pending++;
      lines.push(`? ${head}\n    Guess: ${labelOf(category)} (${Math.round(v!.confidence * 100)}%)`);
      kb.push([{ text: `Yes: ${short}`, callback_data: `ok:${id}` }, { text: 'Change', callback_data: `ed:${id}` }]);
    } else {
      pending++;
      lines.push(`! ${head}\n    No category`);
      kb.push([{ text: `Pick category: ${short}`, callback_data: `ed:${id}` }]);
    }
  }

  const total = items.reduce((s, it) => s + it.amount, 0);
  const dateNote = date === today ? '' : ` (date ${date.slice(8)}/${date.slice(5, 7)})`;
  let out = `Got ${items.length} ${items.length === 1 ? 'entry' : 'entries'}${dateNote}:\n\n${lines.join('\n')}\n\nTotal: <b>${vnd(total)}</b>`;
  if (pending) out += `\n${pending} waiting for you. They are not in reports yet.`;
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
  rows.push([{ text: '‹ Back', callback_data: `b:${id}` }]);
  return rows;
}

async function onCallback(cq: any, userId: number, env: Env) {
  const token = env.TELEGRAM_BOT_TOKEN;
  const [action, idStr, arg] = String(cq.data ?? '').split(':');
  const id = Number(idStr);
  const chat = cq.message?.chat.id;
  const mid = cq.message?.message_id;
  const tx = await db.getTx(env.DB, userId, id);
  if (!tx) return answer(token, cq.id, 'Entry not found');
  const title = `<b>${esc(tx.description)}</b> — ${vnd(tx.amount)}`;

  switch (action) {
    case 'ok':
      if (!tx.category) return answer(token, cq.id, 'No category yet');
      await db.confirmTx(env.DB, id, tx.category, typeOf(tx.category));
      return answer(token, cq.id, `Saved: ${labelOf(tx.category)}`);
    case 'ed':
      await answer(token, cq.id);
      return send(token, chat, `Pick a group for ${title}`, groupKeyboard(id));
    case 'b':
      await answer(token, cq.id);
      return edit(token, chat, mid, `Pick a group for ${title}`, groupKeyboard(id));
    case 'g':
      if (!(arg in GROUPS)) return answer(token, cq.id);
      await answer(token, cq.id);
      return edit(token, chat, mid, `Pick a category for ${title}`, subKeyboard(id, arg));
    case 'c':
      if (!isCategory(arg)) return answer(token, cq.id, 'Unknown category');
      await db.confirmTx(env.DB, id, arg, typeOf(arg));
      await answer(token, cq.id, 'Saved');
      return edit(token, chat, mid, `✓ ${title}\n    ${labelOf(arg)}`);
    case 'x':
      await db.deleteTx(env.DB, userId, id);
      await answer(token, cq.id, 'Deleted');
      return edit(token, chat, mid, `Deleted: ${title}`);
    default:
      return answer(token, cq.id);
  }
}

async function onCommand(cmd: string, arg: string, chat: number, userId: number, env: Env, origin: string) {
  const token = env.TELEGRAM_BOT_TOKEN;
  const today = todayVN();
  const ym = today.slice(0, 7);

  switch (cmd) {
    case '/start':
    case '/help':
      return send(token, chat, HELP);

    case '/today': {
      const rows = await db.txOn(env.DB, userId, today);
      if (!rows.length) return send(token, chat, 'Nothing yet today.');
      const spent = rows.filter((r) => r.type === 'expense').reduce((s, r) => s + r.amount, 0);
      const lines = rows.map((r) => `• ${esc(r.description)} — ${r.type === 'income' ? '+' : ''}${vnd(r.amount)}`);
      return send(token, chat, `<b>Today</b>\n${lines.join('\n')}\n\nSpent: <b>${vnd(spent)}</b>`);
    }

    case '/month': {
      const [from, to] = [`${ym}-01`, `${ym}-31`];
      const t = await db.totals(env.DB, userId, from, to);
      const groups = await db.byGroup(env.DB, userId, from, to);
      const sources = await db.incomeBySource(env.DB, userId, from, to);
      const bal = await db.balance(env.DB, userId);
      const inLines = sources.map((s) => `    ${esc(labelOf(s.category).split(' · ')[1] ?? s.category)}: ${vnd(s.total)}`);
      const lines = groups.map((g) => {
        const pct = t.expense ? Math.round((g.total / t.expense) * 100) : 0;
        return `• ${esc(reportLabel(g.grp))}: ${vnd(g.total)} (${pct}%)`;
      });
      return send(
        token, chat,
        `<b>${ym.slice(5)}/${ym.slice(0, 4)}</b>\nIn: ${vnd(t.income)}${inLines.length ? '\n' + inLines.join('\n') : ''}\nOut: ${vnd(t.expense)}\nLeft this month: <b>${vnd(t.income - t.expense)}</b>\nBalance now: <b>${vnd(bal.balance)}</b>` +
          (lines.length ? `\n\n<b>Where it went</b>\n${lines.join('\n')}` : ''),
      );
    }

    case '/undo': {
      const tx = await db.lastTx(env.DB, userId);
      if (!tx) return send(token, chat, 'No entries yet.');
      return send(token, chat, `Delete the last entry?\n<b>${esc(tx.description)}</b> — ${vnd(tx.amount)}`, [
        [{ text: 'Delete', callback_data: `x:${tx.id}` }],
      ]);
    }

    case '/balance': {
      if (arg) {
        const { items, ambiguous } = parseMessage(arg, today);
        if (ambiguous.length || items.length !== 1) {
          return send(token, chat, 'Send one amount, like <code>/balance 50tr</code> or <code>/balance 50.000.000</code>.');
        }
        await db.setOpening(env.DB, userId, items[0].amount);
      }
      const b = await db.balance(env.DB, userId);
      return send(
        token, chat,
        `${arg ? 'Saved.\n\n' : ''}Balance now: <b>${vnd(b.balance)}</b>\n\nStart: ${vnd(b.opening)}\nAll income: +${vnd(b.income)}\nAll spending: −${vnd(b.expense)}` +
          (b.opening === 0 && !arg ? '\n\nSet your start money with <code>/balance 50tr</code>.' : ''),
      );
    }

    case '/dashboard':
      if (!env.DASHBOARD_KEY) return send(token, chat, 'DASHBOARD_KEY is not set.');
      return send(token, chat, 'Your dashboard. Do not share this link.', [[{ text: 'Open dashboard', url: `${origin}/d?key=${env.DASHBOARD_KEY}` }]]);

    default:
      return send(token, chat, HELP);
  }
}
