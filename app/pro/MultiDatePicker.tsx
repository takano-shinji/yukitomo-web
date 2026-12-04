"use client";

import { useState } from "react";
import { focusRing } from "@/app/shop/ui";

const WEEK = ["日", "月", "火", "水", "木", "金", "土"];

function ymd(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "2027-01-04" → "1/4(月)" */
export function shortDate(s: string): string {
  const [y, m, d] = s.split("-").map(Number);
  return `${m}/${d}(${WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
}

/**
 * 複数選択のカレンダー。日を押すたびに選択・解除する。過去の日は選べない。
 * 選んだ日は下に並べ、× で外せる。
 */
export default function MultiDatePicker({
  value,
  onChange,
  today,
  max,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  /** 今日（"YYYY-MM-DD"、日本時間） */
  today: string;
  max: number;
}) {
  const [ty, tm] = today.split("-").map(Number);
  const [view, setView] = useState({ y: ty, m: tm - 1 });
  const selected = new Set(value);
  const first = new Date(Date.UTC(view.y, view.m, 1)).getUTCDay();
  const days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => ymd(view.y, view.m, i + 1))];
  const canPrev = view.y > ty || (view.y === ty && view.m > tm - 1);
  const full = value.length >= max;

  function move(delta: number) {
    setView((v) => {
      const d = new Date(Date.UTC(v.y, v.m + delta, 1));
      return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
    });
  }

  function toggle(d: string) {
    if (selected.has(d)) onChange(value.filter((x) => x !== d));
    else if (!full) onChange([...value, d].sort());
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl border border-gray-200 p-3 sm:max-w-sm">
        <div className="mb-2 flex items-center justify-between">
          <button
            type="button"
            disabled={!canPrev}
            aria-label="前の月"
            className={`min-h-9 rounded px-3 text-[#1a3060] disabled:text-gray-300 ${focusRing}`}
            onClick={() => move(-1)}
          >
            ‹
          </button>
          <p className="text-sm font-bold text-[#3d3d3d]" aria-live="polite">
            {view.y}年{view.m + 1}月
          </p>
          <button type="button" aria-label="次の月" className={`min-h-9 rounded px-3 text-[#1a3060] ${focusRing}`} onClick={() => move(1)}>
            ›
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-gray-500">
          {WEEK.map((w, i) => (
            <span key={w} className={i === 0 ? "text-red-600" : i === 6 ? "text-blue-600" : ""}>
              {w}
            </span>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (!d) return <span key={`e${i}`} />;
            const past = d < today;
            const on = selected.has(d);
            return (
              <button
                key={d}
                type="button"
                disabled={past || (!on && full)}
                aria-pressed={on}
                aria-label={`${shortDate(d)}${on ? "（選択中）" : ""}`}
                onClick={() => toggle(d)}
                className={`aspect-square rounded-lg text-sm ${focusRing} ${
                  on
                    ? "bg-[#1a3060] font-bold text-white"
                    : past
                      ? "text-gray-300"
                      : "text-[#3d3d3d] hover:bg-[#f0f4fa] disabled:hover:bg-transparent"
                } ${d === today && !on ? "ring-1 ring-[#1a3060]" : ""}`}
              >
                {Number(d.slice(8))}
              </button>
            );
          })}
        </div>
      </div>
      {value.length === 0 ? (
        <p className="text-xs text-gray-500">カレンダーの日を押して選んでください（何日でも、{max}日まで）。</p>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-[#3d3d3d]">
            選んだ日（{value.length}日{full ? `・上限の${max}日です` : ""}）
          </p>
          <ul className="flex flex-wrap gap-2">
            {value.map((d) => (
              <li key={d}>
                <button
                  type="button"
                  aria-label={`${shortDate(d)}を外す`}
                  onClick={() => onChange(value.filter((x) => x !== d))}
                  className={`inline-flex min-h-8 items-center gap-1 rounded-full bg-[#f0f4fa] px-3 text-sm text-[#1a3060] hover:bg-[#e2e9f4] ${focusRing}`}
                >
                  {shortDate(d)} <span aria-hidden>×</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className={`self-start text-xs underline text-gray-500 ${focusRing}`} onClick={() => onChange([])}>
            全部外す
          </button>
        </div>
      )}
    </div>
  );
}
