import Link from "next/link";
import { requireUser } from "@/lib/admin/auth";
import { can } from "@/lib/admin/team";
import { listLeads, estimatedValue, monthlyFor, type Lead } from "@/lib/admin/store";
import { projects, invoices, activity } from "@/lib/admin/work";
import { taskViews, myOpenTasks } from "@/lib/admin/views";
import { eur, ago, OPEN } from "@/lib/admin/format";
import { ScoreBadge, Panel, SampleTag } from "@/components/admin/Badges";
import { teamDbEnabled } from "@/lib/admin/db";
import { getUser } from "@/lib/admin/team";
import TaskList from "@/components/admin/TaskList";
import { Card, DotChart, Strip, Pill, RangeTabs, mono, type Bucket } from "@/components/admin/Overview";
import CountUp from "@/components/admin/CountUp";
import { env } from "@/lib/automation/env";

export const metadata = { title: "Today" };

type Action = { lead: Lead; action: string; why: string; urgent: boolean };

function leadActions(leads: Lead[]): Action[] {
  const now = Date.now(), day = 86_400_000, today = new Date().toISOString().slice(0, 10);
  const out: Action[] = [];
  for (const l of leads) {
    if (l.status === "New" && l.score !== "Cold" && l.source !== "Gemini Spark" && l.source !== "Import") out.push({ lead: l, action: "Reply now", why: `New enquiry ${ago(l.created)}`, urgent: l.score === "Hot" });
    else if (l.status === "Replied") out.push({ lead: l, action: "Respond", why: "They replied to us", urgent: true });
    else if (l.status === "Booked") out.push({ lead: l, action: "Prepare for call", why: l.nextAction ? `Call ${new Date(l.nextAction).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}` : "Call booked", urgent: !!l.nextAction && l.nextAction <= today });
    else if (l.status === "Proposal" && (!l.lastContacted || now - Date.parse(l.lastContacted) > 3 * day)) out.push({ lead: l, action: "Chase proposal", why: "Proposal sent 3+ days ago", urgent: false });
    else if (l.nextAction && l.nextAction <= today && OPEN.includes(l.status) && l.status !== "New") out.push({ lead: l, action: "Follow up", why: "Next action is due", urgent: false });
  }
  return out.sort((a, b) => Number(b.urgent) - Number(a.urgent));
}

export default async function Today({ searchParams }: { searchParams: Promise<{ denied?: string; range?: string }> }) {
  const me = await requireUser();
  const { denied, range: r } = await searchParams;
  const range = r === "7d" || r === "30d" ? r : "today";
  const sales = can(me, "sales"), outreach = can(me, "outreach"), delivery = can(me, "delivery"), finance = can(me, "finance"), admin = can(me, "admin");
  const [leads, myTasks, ps, invs, feed] = await Promise.all([
    sales || outreach || admin ? listLeads() : Promise.resolve([] as Lead[]),
    myOpenTasks(me).then((t) => taskViews(t, me)),
    delivery ? projects.all() : Promise.resolve([]),
    finance ? invoices.all() : Promise.resolve([]),
    activity.all(),
  ]);
  const mine = (l: Lead) => !l.assignedTo || l.assignedTo === me.email || admin;
  const actions = sales ? leadActions(leads.filter(mine)) : [];
  const queue = outreach ? leads.filter((l) => (l.status === "New" || (l.status === "Contacted" && l.nextAction && l.nextAction <= new Date().toISOString().slice(0, 10))) && (l.source === "Gemini Spark" || l.source === "Import" || l.source === "LinkedIn" || l.assignedTo === me.email) && (!l.assignedTo || l.assignedTo === me.email)) : [];
  const myProjects = ps.filter((p) => (p.owner_id === me.id || admin) && p.stage !== "Live" && p.stage !== "Paused");
  const today = new Date().toISOString().slice(0, 10);
  const overdue = invs.filter((i) => i.status === "Overdue" || (i.status === "Sent" && i.due_date && (i.due_date as string) < today));
  const open = leads.filter((l) => OPEN.includes(l.status));
  const won = leads.filter((l) => l.status === "Won");
  const hour = new Date().getHours();
  const profile = await getUser(me.id);

  // Chart: leads arriving over the chosen range, split by where they came from.
  const DAY = 86_400_000, now = new Date();
  const kind = (l: Lead) => (["Contact form", "Estimate tool"].includes(l.source) ? "web" : l.source === "Signal Hunter" ? "hunter" : "other");
  const series = [
    { key: "web", label: "Website", color: "#03030f" },
    { key: "hunter", label: "Signal hunter", color: "#26a0f8" },
    { key: "other", label: "Imported & sourced", color: "#b9bec6" },
  ];
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const span = range === "today" ? DAY : (range === "7d" ? 7 : 30) * DAY;
  const from = range === "today" ? startToday : startToday - span + DAY;
  const n = range === "today" ? 24 : range === "7d" ? 7 : 30;
  const size = span / n;
  const buckets: Bucket[] = Array.from({ length: n }, (_, k) => {
    const t = from + k * size;
    const d = new Date(t);
    return {
      label: range === "today" ? String(d.getHours()).padStart(2, "0") : `${d.getDate()}/${d.getMonth() + 1}`,
      counts: { web: 0, hunter: 0, other: 0 },
      future: t > now.getTime(),
      now: now.getTime() >= t && now.getTime() < t + size,
    };
  });
  const inRange = leads.filter((l) => { const t = Date.parse(l.created); return t >= from && t < from + span; });
  for (const l of inRange) { const k = Math.floor((Date.parse(l.created) - from) / size); if (buckets[k]) buckets[k].counts[kind(l)]++; }
  const prev = leads.filter((l) => { const t = Date.parse(l.created); return t >= from - span && t < from; }).length;
  const delta = inRange.length - prev;
  const contactedInRange = leads.filter((l) => l.lastContacted && Date.parse(l.lastContacted) >= from).length;
  const repliedInRange = leads.filter((l) => ["Replied", "Booked", "Proposal", "Won"].includes(l.status) && Date.parse(l.lastContacted || l.created) >= from).length;
  const urgent = actions.filter((a) => a.urgent);
  const hhmm = (t: string) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const nowLabel = `NOW ${hhmm(now.toISOString())}`;
  const periodWord = range === "today" ? "today" : range === "7d" ? "this week" : "last 30 days";

  // Automations: one row each, with the last 24 hours of activity as a strip.
  const last24 = (pick: (l: Lead) => string | undefined) => {
    const v = Array(24).fill(0);
    for (const l of leads) { const t = pick(l); if (!t) continue; const h = Math.floor((now.getTime() - Date.parse(t)) / 3_600_000); if (h >= 0 && h < 24) v[23 - h]++; }
    return v;
  };
  const autos = [
    { name: "Website enquiries", sub: "Enquiry → AI reply in seconds", values: last24((l) => (kind(l) === "web" ? l.created : undefined)), on: !!env.resendKey },
    { name: "Signal hunter", sub: "Daily web search for buying signals", values: last24((l) => (l.source === "Signal Hunter" ? l.created : undefined)), on: !!env.anthropicKey },
    { name: "Lead sourcing", sub: "Google Maps & Apollo", values: last24((l) => (["Google Maps", "Apollo"].includes(l.source) ? l.created : undefined)), on: !!(env.placesKey || env.apolloKey) },
    { name: "Auto-outreach", sub: "First email + 3 follow-ups", values: last24((l) => (kind(l) !== "web" ? l.lastContacted || undefined : undefined)), on: env.outreachEnabled && !!env.mailPassword },
    { name: "Team alerts", sub: "Telegram", values: Array(24).fill(0), on: !!env.telegramToken },
  ];

  return (
    <div className="space-y-5">
      {profile && !profile.personal_email && <Link href="/admin/account" className="block rounded-xl bg-[#fff2d6] p-3 text-sm text-[#7a4b00]">Add your <b>personal email</b> under My account so you get approvals, tasks and alerts →</Link>}
      {denied && <p className="rounded-xl bg-[#fff2d6] p-3 text-sm text-[#7a4b00]">You don&apos;t have access to that page. Ask an admin if you need it.</p>}

      <div className="soft-in flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={mono}>Oonava / Today</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight md:text-4xl">Overview</h1>
          <p className="text-sm text-muted">Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, {me.name.split(" ")[0]} · {now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(sales || admin) && <RangeTabs range={range} />}
          {(sales || outreach) && <Link href="/admin/leads/new" className="inline-flex items-center gap-2 rounded-full bg-fg px-4 py-2 text-sm font-semibold text-bg">+ Add lead</Link>}
        </div>
      </div>

      {(admin || sales) && (
        <Card key={range} delay={0.08}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <p className="font-semibold">Leads {periodWord}</p>
              <div className="flex flex-wrap gap-3">{series.map((x) => <span key={x.key} className={`${mono} inline-flex items-center gap-1.5`}><span className="h-2 w-2 rounded-full" style={{ background: x.color }} />{x.label}</span>)}</div>
            </div>
            <Link href="/admin/leads" className="rounded-full border border-dashed border-line px-3 py-1.5 text-sm font-medium hover:border-fg">Open pipeline →</Link>
          </div>
          <div className="mt-4 grid gap-6 md:grid-cols-[200px_1fr]">
            <div className="space-y-4">
              <div>
                <p className="text-6xl font-light tracking-tight tabular-nums"><CountUp key={range} value={inRange.length} /></p>
                <p className="mt-2 text-sm text-muted"><span className={`mr-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${delta >= 0 ? "bg-[#dff0ff] text-[#0b5a9c]" : "bg-surface text-muted"}`}>{delta >= 0 ? "+" : ""}{delta}</span>vs previous period</p>
              </div>
              <dl className="space-y-2 text-sm">
                {[["Hot", String(inRange.filter((l) => l.score === "Hot").length)], ["Contacted", String(contactedInRange)], ["Replied", String(repliedInRange)], ["Open pipeline", eur(open.reduce((s, l) => s + estimatedValue(l), 0))], ...(admin || finance ? [["Monthly recurring", eur(won.reduce((s, l) => s + monthlyFor(l), 0))]] : [])].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3 border-b border-dashed border-line pb-1.5"><dt className="text-muted">{k}</dt><dd className="font-mono tabular-nums">{v}</dd></div>
                ))}
              </dl>
            </div>
            <div className="-mx-1 min-w-0 overflow-x-auto px-1"><div className="min-w-[560px]"><DotChart buckets={buckets} series={series} nowLabel={nowLabel} /></div></div>
          </div>
          {urgent.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3">
              <p className="text-sm"><span className="mr-2 inline-grid h-5 w-5 place-items-center rounded-md bg-fg text-[10px] font-bold text-bg">!</span><b>{urgent.length} lead{urgent.length > 1 ? "s" : ""} need{urgent.length > 1 ? "" : "s"} you now.</b> <span className="text-muted">Hot enquiries and replies are answered fastest when someone steps in within the hour.</span></p>
              <Link href={`/admin/leads/${urgent[0].lead.id}`} className="rounded-full bg-fg px-4 py-2 text-sm font-semibold text-bg">Open first →</Link>
            </div>
          )}
        </Card>
      )}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[1.45fr_1fr] [&>*]:min-w-0">
        {admin ? (
          <Card delay={0.18}>
            <div className="mb-4 flex items-center justify-between gap-3"><p className="font-semibold">Automations</p><Link href="/admin/automation" className="rounded-full border border-dashed border-line px-3 py-1.5 text-sm font-medium hover:border-fg">All {autos.length} →</Link></div>
            <div className={`${mono} hidden grid-cols-[1fr_180px_120px] gap-4 border-b border-line pb-2 sm:grid`}><span>Automation</span><span>Last 24 hours</span><span className="text-right">Status</span></div>
            <ul className="divide-y divide-line">
              {autos.map((a) => (
                <li key={a.name} className="grid grid-cols-[1fr_auto] items-center gap-3 py-3 sm:grid-cols-[1fr_180px_120px] sm:gap-4">
                  <div className="min-w-0"><p className="truncate font-medium">{a.name}</p><p className="truncate font-mono text-[11px] text-muted">{a.sub}</p></div>
                  <div className="hidden sm:block"><Strip values={a.values} color="#03030f" /></div>
                  <div className="text-right">{a.on ? (a.values.some(Boolean) ? <Pill tone="ok">Healthy</Pill> : <Pill tone="ok">Idle</Pill>) : <Link href="/admin/automation"><Pill tone="you">Set up</Pill></Link>}</div>
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <Card>
            <div className="mb-3 flex items-center justify-between"><p className="font-semibold">My tasks <span className="ml-1 rounded-full bg-[#dff0ff] px-2 py-0.5 text-xs text-[#0b5a9c]">{myTasks.length}</span></p><Link href="/admin/tasks" className="rounded-full border border-dashed border-line px-3 py-1.5 text-sm font-medium hover:border-fg">All tasks →</Link></div>
            <TaskList tasks={myTasks.slice(0, 8)} empty="No open tasks. Nice." />
          </Card>
        )}

        {sales ? (
          <Card delay={0.26}>
            <div className="mb-4 flex items-center justify-between gap-3"><p className="font-semibold">Needs you <span className="ml-1 rounded-full bg-[#dff0ff] px-2 py-0.5 text-xs text-[#0b5a9c]">{actions.length}</span></p><Link href="/admin/leads" className="rounded-full border border-dashed border-line px-3 py-1.5 text-sm font-medium hover:border-fg">Open queue →</Link></div>
            {actions.length === 0 ? <p className="text-sm text-muted">All caught up.</p> : (
              <ul className="space-y-3">
                {actions.slice(0, 5).map((t, i) => (
                  <li key={t.lead.id} style={{ ["--d" as string]: `${0.35 + i * 0.07}s` }} className={`soft-in lift rounded-2xl border p-3.5 ${i === 0 ? "border-fg/15 shadow-[0_8px_24px_-14px_rgba(3,3,15,.35)]" : "border-line"}`}>
                    <div className="flex items-center justify-between gap-2"><span className={`${mono} inline-flex items-center gap-1.5`}><span className={`h-1.5 w-1.5 rounded-full ${t.urgent ? "bg-[#c8322f]" : "bg-[#b5b9bf]"}`} />{t.lead.status}</span><span className="font-mono text-[11px] text-muted">{ago(t.lead.lastContacted || t.lead.created)}</span></div>
                    <p className="mt-1.5 flex flex-wrap items-center gap-2 font-semibold">{t.lead.name}<ScoreBadge score={t.lead.score} /><SampleTag show={t.lead.id.startsWith("demo_")} /></p>
                    <p className="truncate text-sm text-muted">{t.lead.company ? `${t.lead.company} · ` : ""}{t.why}</p>
                    {i < 2 && <div className="mt-3 flex gap-2"><Link href={`/admin/leads/${t.lead.id}`} className="rounded-full bg-fg px-4 py-1.5 text-sm font-semibold text-bg">{t.action}</Link><Link href={`/admin/leads/${t.lead.id}`} className="rounded-full border border-line px-4 py-1.5 text-sm font-medium">Open</Link></div>}
                  </li>
                ))}
              </ul>
            )}
            {actions.length > 0 && <p className="mt-4 font-mono text-[11px] text-muted">{urgent.length} urgent · oldest {ago(actions[actions.length - 1].lead.lastContacted || actions[actions.length - 1].lead.created)}</p>}
          </Card>
        ) : (
          <Card>
            <p className="mb-3 font-semibold">Team activity</p>
            <ul className="space-y-3 text-sm">{feed.slice(0, 8).map((a) => <li key={a.id}><b>{a.user_name}</b> {a.action} <b>{a.target}</b><span className="block text-xs text-muted">{ago(String(a.created_at))}</span></li>)}</ul>
          </Card>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.45fr_1fr] [&>*]:min-w-0">
        <div className="min-w-0 space-y-5">
          {admin && (
            <Panel title={`My tasks (${myTasks.length})`} action={<Link href="/admin/tasks" className="text-sm text-accent-strong">All tasks →</Link>}>
              <TaskList tasks={myTasks.slice(0, 10)} empty="No open tasks. Nice." />
            </Panel>
          )}
          {outreach && (
            <Panel title="Outreach" action={<Link href="/admin/outreach" className="text-sm text-accent-strong">Open desk →</Link>}>
              <p className="text-3xl font-semibold tabular-nums">{queue.length}</p>
              <p className="text-sm text-muted">prospects to contact or call back today</p>
              <Link href="/admin/outreach" className="btn btn-dark mt-4">Start calling →</Link>
            </Panel>
          )}

          {delivery && (
            <Panel title={`Projects in progress (${myProjects.length})`} action={<Link href="/admin/projects" className="text-sm text-accent-strong">All projects →</Link>}>
              {myProjects.length === 0 ? <p className="text-sm text-muted">No active projects.</p> : (
                <ul className="divide-y divide-line">{myProjects.map((p) => (
                  <li key={p.id}><Link href={`/admin/projects/${p.id}`} className="flex items-center justify-between gap-3 py-3 hover:opacity-80"><span><b className="mr-2">{p.client}</b><SampleTag show={!teamDbEnabled()} /><span className="block text-sm text-muted">{p.name}</span></span><span className="rounded-full bg-surface px-3 py-1 text-xs font-semibold">{p.stage}</span></Link></li>
                ))}</ul>
              )}
            </Panel>
          )}

          {finance && overdue.length > 0 && (
            <Panel title={`Unpaid & overdue (${overdue.length})`} action={<Link href="/admin/invoices" className="text-sm text-accent-strong">Invoices →</Link>}>
              <ul className="divide-y divide-line">{overdue.map((i) => <li key={i.id} className="flex justify-between py-2 text-sm"><span>{i.client} · {i.number} <SampleTag show={!teamDbEnabled()} /></span><b className="text-[#c8322f]">{eur(Number(i.amount))}</b></li>)}</ul>
            </Panel>
          )}
        </div>

        <Panel title="Team activity">
          {feed.length === 0 ? <p className="text-sm text-muted">Nothing yet.</p> : (
            <ul className="space-y-3 text-sm">
              {feed.slice(0, 15).map((a) => (
                <li key={a.id} className="flex gap-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-surface text-xs font-bold">{String(a.user_name || "?")[0]}</span>
                  <span className="min-w-0"><SampleTag show={!teamDbEnabled()} /> <b>{a.user_name}</b> {a.action} {a.link ? <Link href={String(a.link)} className="font-semibold text-accent-strong">{a.target}</Link> : <b>{a.target}</b>}<span className="block text-xs text-muted">{ago(String(a.created_at))}</span></span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
