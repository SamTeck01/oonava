import Link from "next/link";

// Building blocks for the Today overview: dot-matrix chart, activity strips and status pills.

export const mono = "font-mono text-[11px] uppercase tracking-[0.08em] text-muted";

export type Series = { key: string; label: string; color: string };
export type Bucket = { label: string; counts: Record<string, number>; future?: boolean; now?: boolean };

// Each column is a stack of dots (one dot per lead, scaled down when busy), coloured by series.
export function DotChart({ buckets, series, nowLabel }: { buckets: Bucket[]; series: Series[]; nowLabel?: string }) {
  const W = 760, H = 200, pad = 18, rows = 14;
  const totals = buckets.map((b) => series.reduce((s, x) => s + (b.counts[x.key] ?? 0), 0));
  const max = Math.max(1, ...totals);
  const per = max > rows ? max / rows : 1;
  const colW = (W - pad * 2) / buckets.length;
  const r = Math.max(2.2, Math.min(5, colW / 3.2));
  const step = (H - 34) / rows;
  const nowIdx = buckets.findIndex((b) => b.now);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Leads over time">
      {buckets.map((b, i) => {
        const x = pad + colW * i + colW / 2;
        const dots: { color: string }[] = [];
        for (const s of series) for (let k = 0; k < Math.round((b.counts[s.key] ?? 0) / per); k++) dots.push({ color: s.color });
        if (!dots.length && (b.counts.total ?? totals[i]) > 0) dots.push({ color: series[0].color });
        return (
          <g key={i}>
            {b.future
              ? <line x1={x} x2={x} y1={H - 30} y2={H - 26} stroke="#c9ccd1" strokeWidth="1.5" />
              : dots.length === 0
                ? <circle cx={x} cy={H - 28} r={r * 0.55} fill="#d9dce1" />
                : dots.map((d, k) => <circle key={k} cx={x} cy={H - 28 - k * step} r={r} fill={d.color} />)}
            {(buckets.length <= 8 || i % Math.ceil(buckets.length / 8) === 0) && <text x={x} y={H - 6} textAnchor="middle" fontSize="10" fill="#9a9fa5" fontFamily="ui-monospace, monospace">{b.label}</text>}
          </g>
        );
      })}
      {nowIdx >= 0 && (() => {
        const x = pad + colW * nowIdx + colW / 2;
        return (
          <g>
            <line x1={x} x2={x} y1={22} y2={H - 22} stroke="#03030f" strokeDasharray="3 4" strokeWidth="1" />
            <rect x={x - 34} y={4} width="68" height="18" rx="9" fill="#03030f" />
            <circle cx={x - 23} cy={13} r="3" fill="#26a0f8" />
            <text x={x + 4} y={17} textAnchor="middle" fontSize="10" fill="#fff" fontFamily="ui-monospace, monospace">{nowLabel ?? "NOW"}</text>
          </g>
        );
      })()}
    </svg>
  );
}

// 24 thin bars, one per hour, like a heartbeat of the automation.
export function Strip({ values, color = "#03030f" }: { values: number[]; color?: string }) {
  const max = Math.max(1, ...values);
  return (
    <svg viewBox={`0 0 ${values.length * 6} 18`} className="h-[18px] w-full max-w-[180px]" aria-hidden>
      {values.map((v, i) => {
        const h = v ? 6 + (v / max) * 12 : 18;
        return <rect key={i} x={i * 6} y={18 - h} width="3.4" height={h} rx="1" fill={v ? color : "#e1e3e7"} />;
      })}
    </svg>
  );
}

export function Pill({ tone, children }: { tone: "ok" | "off" | "you" | "warn"; children: React.ReactNode }) {
  const cls = {
    ok: "bg-bg text-fg border border-line",
    off: "bg-surface text-muted",
    you: "bg-[#dff0ff] text-[#0b5a9c]",
    warn: "bg-[#fde8e7] text-[#a3241f]",
  }[tone];
  const dot = { ok: "bg-[#28c840]", off: "bg-[#b5b9bf]", you: "bg-[#26a0f8]", warn: "bg-[#c8322f]" }[tone];
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${cls}`}><span className={`h-1.5 w-1.5 rounded-full ${dot}`} />{children}</span>;
}

export function RangeTabs({ range }: { range: string }) {
  const tabs: [string, string][] = [["today", "Today"], ["7d", "7 days"], ["30d", "30 days"]];
  return (
    <div className="inline-flex rounded-full bg-[#e9ebee] p-1">
      {tabs.map(([k, label]) => (
        <Link key={k} href={k === "today" ? "/admin" : `/admin?range=${k}`} scroll={false} className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${range === k ? "bg-bg shadow-[0_1px_3px_rgba(3,3,15,.12)]" : "text-muted hover:text-fg"}`}>{label}</Link>
      ))}
    </div>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`min-w-0 rounded-[22px] bg-bg p-5 shadow-[0_1px_2px_rgba(3,3,15,.04),0_14px_34px_-18px_rgba(3,3,15,.18)] md:p-6 ${className}`}>{children}</section>;
}
