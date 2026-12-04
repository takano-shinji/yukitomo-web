"use client";

import { useEffect, useMemo, useState } from "react";
import { focusRing } from "@/app/shop/ui";
import { addDays, expandLoop, FREQ_LABELS, LOOP_LIMITS, NO_END_DATE, WEEKDAY_LABELS, type LoopFreq, type LoopRule } from "@/lib/pro/loopRule";
import { shortDate } from "./MultiDatePicker";
import { authedFetch } from "./session";

const inputCls = `min-h-11 w-full rounded-lg border border-gray-300 px-3 text-base ${focusRing}`;
const timeInputCls = inputCls.replace("w-full", "w-32");
const SLOT_OPTIONS = [30, 45, 60, 90, 120, 180, 240];
const DEADLINE_OPTIONS = [0, 1, 3, 6, 12, 24, 48, 72];
const BUFFER_OPTIONS = [0, 10, 15, 20, 30, 45, 60];
const NTH_OPTIONS = [1, 2, 3, 4, 5, -1];
const PREVIEW_DAYS = 28;

function chip(on: boolean) {
  return `min-h-11 min-w-11 rounded-lg border px-3 text-sm font-bold ${
    on ? "border-[#1a3060] bg-[#1a3060] text-white" : "border-gray-300 text-[#3d3d3d] hover:border-[#1a3060]"
  } ${focusRing}`;
}
function toggle(list: number[], v: number): number[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

type Props = {
  rule: LoopRule;
  onRule: (r: LoopRule) => void;
  from: string;
  onFrom: (v: string) => void;
  /** 空なら終わりなし */
  until: string;
  onUntil: (v: string) => void;
  today: string;
};

/**
 * ループ設定の入力欄。下に「この先4週間にできる枠」を並べて、どう見えるかを確かめられる。
 * 1枠の人数は、フォームの「定員」の欄を使う。
 */
export default function LoopFields({ rule, onRule, from, onFrom, until, onUntil, today }: Props) {
  const [daysOff, setDaysOff] = useState<string[]>([]);
  useEffect(() => {
    authedFetch("/api/pro/getDayOffList").then(({ status, data }) => {
      if (status === 200) setDaysOff((data.dayOffList as string[]) ?? []);
    });
  }, []);

  const set = (patch: Partial<LoopRule>) => onRule({ ...rule, ...patch });

  // 見本: 今日（期間の始まりが先ならそこ）から4週間
  const preview = useMemo(() => {
    if (rule.weekdays.length === 0 || (rule.freq === "monthly_nth" && rule.nthWeeks.length === 0)) return null;
    const start = from > today ? from : today;
    const slots = expandLoop(rule, from, until || NO_END_DATE, start, addDays(start, PREVIEW_DAYS - 1), new Set(daysOff));
    const byDate = new Map<string, string[]>();
    for (const s of slots) byDate.set(s.date, [...(byDate.get(s.date) ?? []), `${s.start.replace(/^0/, "")}〜${s.end.replace(/^0/, "")}`]);
    return [...byDate.entries()];
  }, [rule, from, until, today, daysOff]);

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-gray-200 p-3">
      <div className="flex flex-col gap-2">
        <span className="font-bold">くり返し</span>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="くり返し">
          {(Object.keys(FREQ_LABELS) as LoopFreq[]).map((f) => (
            <button key={f} type="button" role="radio" aria-checked={rule.freq === f} className={chip(rule.freq === f)} onClick={() => set({ freq: f })}>
              {FREQ_LABELS[f]}
            </button>
          ))}
        </div>
        {rule.freq === "biweekly" && <p className="text-xs text-gray-500">期間の始まりの週から、1週おきです。</p>}
      </div>

      {rule.freq === "monthly_nth" && (
        <div className="flex flex-col gap-2">
          <span className="font-bold">第何週か（複数選べます）</span>
          <div className="flex flex-wrap gap-2">
            {NTH_OPTIONS.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={rule.nthWeeks.includes(n)}
                className={chip(rule.nthWeeks.includes(n))}
                onClick={() => set({ nthWeeks: toggle(rule.nthWeeks, n) })}
              >
                {n === -1 ? "最終" : `第${n}`}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <span className="font-bold">曜日（複数選べます）</span>
        <div className="flex flex-wrap gap-2">
          {WEEKDAY_LABELS.map((label, d) => (
            <button
              key={label}
              type="button"
              aria-pressed={rule.weekdays.includes(d)}
              className={chip(rule.weekdays.includes(d))}
              onClick={() => set({ weekdays: toggle(rule.weekdays, d) })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="font-bold">受け付ける時間帯（10分刻み）</span>
        <ul className="flex flex-col gap-2">
          {rule.times.map((t, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2">
              <input
                type="time"
                step={600}
                aria-label={`時間帯${i + 1}の開始`}
                className={timeInputCls}
                value={t.start}
                onChange={(e) => set({ times: rule.times.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)) })}
              />
              <span aria-hidden>〜</span>
              <input
                type="time"
                step={600}
                aria-label={`時間帯${i + 1}の終了`}
                className={timeInputCls}
                value={t.end}
                onChange={(e) => set({ times: rule.times.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)) })}
              />
              {rule.times.length > 1 && (
                <button type="button" className={`text-xs text-red-700 underline ${focusRing}`} onClick={() => set({ times: rule.times.filter((_, j) => j !== i) })}>
                  削除
                </button>
              )}
            </li>
          ))}
        </ul>
        {rule.times.length < LOOP_LIMITS.maxTimes && (
          <button
            type="button"
            className={`self-start text-sm underline text-[#1a3060] ${focusRing}`}
            onClick={() => set({ times: [...rule.times, { start: "13:00", end: "15:00" }] })}
          >
            ＋ 時間帯を足す（午前と午後など）
          </button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          1枠の長さ
          <select className={inputCls} value={rule.slotMinutes} onChange={(e) => set({ slotMinutes: Number(e.target.value) })}>
            {SLOT_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {m}分
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          前後の空き時間（移動・準備）
          <select className={inputCls} value={rule.bufferMinutes} onChange={(e) => set({ bufferMinutes: Number(e.target.value) })}>
            {BUFFER_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {m === 0 ? "なし" : `${m}分`}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          期間の始まり
          <input type="date" className={inputCls} value={from} onChange={(e) => onFrom(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          期間の終わり（空なら終わりなし）
          <input type="date" className={inputCls} value={until} min={from} onChange={(e) => onUntil(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          何日先まで受け付けるか
          <span className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={LOOP_LIMITS.maxShowDays}
              inputMode="numeric"
              className={inputCls.replace("w-full", "w-28")}
              value={rule.showDays}
              onChange={(e) => set({ showDays: Number(e.target.value) })}
            />
            日先まで
          </span>
        </label>
        <label className="flex flex-col gap-1">
          締め切り
          <select className={inputCls} value={rule.deadlineHours} onChange={(e) => set({ deadlineHours: Number(e.target.value) })}>
            {DEADLINE_OPTIONS.map((h) => (
              <option key={h} value={h}>
                {h === 0 ? "開始まで受け付ける" : `開始の${h}時間前まで`}
              </option>
            ))}
          </select>
        </label>
      </div>

      <section aria-label="この先4週間の枠" className="flex flex-col gap-2 rounded-lg bg-[#f8fafd] p-3">
        <p className="font-bold">この先4週間の枠（見本）</p>
        {preview == null ? (
          <p className="text-xs text-gray-500">曜日{rule.freq === "monthly_nth" ? "と第何週か" : ""}を選ぶと、ここに枠が出ます。</p>
        ) : preview.length === 0 ? (
          <p className="text-xs text-gray-500">この4週間には枠がありません（期間・休みの日・時間帯を確認してください）。</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {preview.map(([date, times]) => (
              <li key={date} className="flex gap-3">
                <span className="w-20 shrink-0 font-bold text-[#3d3d3d]">{shortDate(date)}</span>
                <span className="text-gray-700">{times.join("、")}</span>
              </li>
            ))}
          </ul>
        )}
        {daysOff.length > 0 && <p className="text-xs text-gray-500">休みの日（{daysOff.length}日）は除いてあります。</p>}
      </section>
    </div>
  );
}
