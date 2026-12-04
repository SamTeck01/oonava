"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";

// Segmented control with a pill that glides to the selected tab.
export default function RangeTabs({ range }: { range: string }) {
  const tabs: [string, string][] = [["today", "Today"], ["7d", "7 days"], ["30d", "30 days"]];
  const [sel, setSel] = useState(range);
  const refs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => setSel(range), [range]);
  useLayoutEffect(() => {
    const el = refs.current[sel];
    if (el) setPill({ left: el.offsetLeft, width: el.offsetWidth });
  }, [sel]);
  return (
    <div className="relative inline-flex rounded-full bg-[#e9ebee] p-1">
      {pill && <span aria-hidden className="absolute top-1 bottom-1 rounded-full bg-bg shadow-[0_1px_3px_rgba(3,3,15,.14)] transition-[left,width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]" style={{ left: pill.left, width: pill.width }} />}
      {tabs.map(([k, label]) => (
        <Link key={k} ref={(el) => { refs.current[k] = el; }} href={k === "today" ? "/admin" : `/admin?range=${k}`} scroll={false} onClick={() => setSel(k)}
          className={`relative z-10 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors duration-300 ${sel === k ? "text-fg" : "text-muted hover:text-fg"}`}>{label}</Link>
      ))}
    </div>
  );
}
