// One-page dashboard, HTML made on the server. No JS, no libraries.
import { labelOf, reportLabel } from './categories';
import * as db from './db';
import { esc, vnd } from './telegram';

const CSS = `
*{box-sizing:border-box}body{margin:0;background:#F6F7F5;color:#17201B;font:15px/1.45 Inter,system-ui,-apple-system,sans-serif}
.wrap{max-width:1100px;margin:0 auto;padding:16px}
h1{font-size:20px;margin:4px 0 16px}h2{font-size:15px;margin:0 0 12px}
.muted{color:#5B6660;font-size:13px}.num{font-variant-numeric:tabular-nums}
.grid{display:grid;gap:12px;grid-template-columns:repeat(2,minmax(0,1fr))}
.card{background:#fff;border:1px solid #E4E7E2;border-radius:14px;padding:16px}
.kpi b{display:block;font-size:22px;margin-top:4px}
.cols{display:grid;gap:12px;margin-top:12px}
.bar{height:8px;border-radius:4px;background:#EEF1EE;margin:6px 0 2px}.bar i{display:block;height:8px;border-radius:4px;background:#0E7C66}
.row{display:flex;justify-content:space-between;gap:8px}
.months{display:flex;align-items:flex-end;gap:6px;height:120px;border-bottom:1px solid #E4E7E2}
.months i{flex:1;background:#DCE3DE;border-radius:4px 4px 0 0;min-height:2px}.months i.now{background:#0E7C66}
.mlabels{display:flex;gap:6px;font-size:11px;color:#5B6660;text-align:center}.mlabels span{flex:1}
.warn{color:#B45309}.pill{font-size:12px;font-weight:600;color:#B45309;background:#FDF3E7;border-radius:99px;padding:2px 8px}
.tx{border-top:1px solid #EDF0EC;padding:10px 0}.tx:first-of-type{border-top:0}
.pos{color:#0E7C66}
@media(min-width:760px){.wrap{padding:28px 32px}.grid{grid-template-columns:repeat(4,minmax(0,1fr))}.cols{grid-template-columns:3fr 2fr}}`;

function monthLabel(ym: string) {
  return ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(ym.slice(5)) - 1];
}

function last12(ym: string): string[] {
  const [y, m] = ym.split('-').map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 12 + i, 1));
    return d.toISOString().slice(0, 7);
  });
}

export async function renderDashboard(d1: D1Database, userId: number | null, today: string): Promise<string> {
  const ym = today.slice(0, 7);
  const [from, to] = [`${ym}-01`, `${ym}-31`];
  const day = Number(today.slice(8));
  const months = last12(ym);

  const empty = { expense: 0, income: 0 };
  const t = userId ? await db.totals(d1, userId, from, to) : empty;
  const groups = userId ? await db.byGroup(d1, userId, from, to) : [];
  const monthRows = userId ? await db.byMonth(d1, userId, `${months[0]}-01`) : [];
  const rows = userId ? await db.recent(d1, userId, 30) : [];
  const sources = userId ? await db.incomeBySource(d1, userId, from, to) : [];
  const bal = userId ? await db.balance(d1, userId) : { balance: 0 };
  const sourceLine = sources.map((s) => `${esc(labelOf(s.category).split(' · ')[1] ?? s.category)} ${vnd(s.total)}`).join('<br>');

  const saving = t.income ? Math.round(((t.income - t.expense) / t.income) * 1000) / 10 : null;
  const perDay = Math.round(t.expense / day);

  const groupHtml = groups.length
    ? groups
        .map((g) => {
          const pct = t.expense ? (g.total / t.expense) * 100 : 0;
          return `<div><div class="row"><b>${esc(reportLabel(g.grp))}</b><b class="num">${vnd(g.total)}</b></div>
<div class="bar"><i style="width:${pct.toFixed(1)}%"></i></div><div class="muted">${pct.toFixed(1)}%</div></div>`;
        })
        .join('')
    : '<p class="muted">No spending this month yet.</p>';

  const totalsByMonth = new Map(monthRows.map((r) => [r.ym, r.total]));
  const max = Math.max(1, ...months.map((m) => totalsByMonth.get(m) ?? 0));
  const bars = months
    .map((m) => {
      const v = totalsByMonth.get(m) ?? 0;
      return `<i class="${m === ym ? 'now' : ''}" style="height:${((v / max) * 100).toFixed(1)}%" title="${monthLabel(m)}: ${vnd(v)}"></i>`;
    })
    .join('');

  const pending = rows.filter((r) => r.status === 'pending');
  const pendingHtml = pending.length
    ? pending
        .map(
          (r) => `<div class="tx"><div class="row"><b>${esc(r.description)}</b><b class="num">${vnd(r.amount)}</b></div>
<div class="muted">${r.category ? `Guess: ${labelOf(r.category)}` : '<span class="warn">No category</span>'}${
            r.confidence != null ? ` — ${Math.round(r.confidence * 100)}%` : ''
          }</div></div>`,
        )
        .join('')
    : '<p class="muted">Nothing waiting.</p>';

  const recentHtml = rows.length
    ? rows
        .filter((r) => r.status === 'confirmed')
        .map((r) => {
          const fixed = r.predicted && r.final_category && r.predicted !== r.final_category;
          const ai = fixed ? '<span class="pill">Changed</span>' : r.confidence != null ? `AI ${Math.round(r.confidence * 100)}%` : '';
          const sign = r.type === 'income' ? '+' : '';
          return `<div class="tx"><div class="row"><b>${esc(r.description)}</b><b class="num ${r.type === 'income' ? 'pos' : ''}">${sign}${vnd(r.amount)}</b></div>
<div class="row muted"><span>${r.occurred_on.slice(8)}/${r.occurred_on.slice(5, 7)} · ${labelOf(r.category)}</span><span>${ai}</span></div></div>`;
        })
        .join('')
    : '<p class="muted">No entries yet. Message the bot to start.</p>';

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Spending ${ym.slice(5)}/${ym.slice(0, 4)}</title><style>${CSS}</style></head>
<body><div class="wrap">
<h1>Spending ${ym.slice(5)}/${ym.slice(0, 4)}</h1>
<section class="grid" aria-label="Summary">
<div class="card kpi" style="grid-column:1/-1"><span class="muted">Balance now</span><b class="num" style="font-size:28px">${vnd(bal.balance)}</b></div>
<div class="card kpi"><span class="muted">Spent</span><b class="num">${vnd(t.expense)}</b></div>
<div class="card kpi"><span class="muted">Income</span><b class="num">${vnd(t.income)}</b>${sourceLine ? `<div class="muted num" style="margin-top:4px">${sourceLine}</div>` : ''}</div>
<div class="card kpi"><span class="muted">Saved</span><b class="num pos">${saving == null ? '—' : String(saving) + '%'}</b></div>
<div class="card kpi"><span class="muted">Per day</span><b class="num">${vnd(perDay)}</b></div>
</section>
<div class="cols">
<section class="card"><h2>Where it went</h2><div style="display:grid;gap:12px">${groupHtml}</div></section>
<section class="card"><h2>Waiting <span class="pill">${pending.length}</span></h2><p class="muted" style="margin:-6px 0 8px">Confirm them in Telegram. They are not in reports yet.</p>${pendingHtml}</section>
</div>
<section class="card" style="margin-top:12px"><h2>Last 12 months</h2><div class="months">${bars}</div>
<div class="mlabels">${months.map((m) => `<span>${monthLabel(m)}</span>`).join('')}</div></section>
<section class="card" style="margin-top:12px"><h2>Recent</h2>${recentHtml}</section>
<p class="muted" style="text-align:center;margin-top:16px">Updates each time you open the page.</p>
</div></body></html>`;
}
