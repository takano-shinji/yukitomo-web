"use client";

import { useState } from "react";
import { focusRing } from "@/app/shop/ui";
import { shortDate } from "./MultiDatePicker";
import { authedFetch } from "./session";
import { errorMessage } from "./types";

/** 今日（日本時間）の "YYYY-MM-DD" */
function todayJst(): string {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** 休みの日を足す・外す。成功したら新しい一覧、失敗したらエラーの文 */
export async function changeDayOff(action: "add" | "del", day: string): Promise<{ days: string[] } | { error: string }> {
  const { status, data } =
    action === "add"
      ? await authedFetch("/api/pro/addDayOff", { method: "POST", body: JSON.stringify({ day }) })
      : await authedFetch(`/api/pro/delDayOff?day=${encodeURIComponent(day)}`, { method: "POST" });
  return status === 200 ? { days: (data.dayOffList as string[]) ?? [] } : { error: errorMessage(data) };
}

/**
 * 休みの日。登録した日は、ループ設定の枠が出なくなる（すべてのループに効く）。
 * 日時を決める・複数選択のイベントには影響しない。
 * 一覧はカレンダーと共有するので、親（ProDashboard）が持つ。
 */
export default function DaysOff({ days, onDays }: { days: string[] | null; onDays: (days: string[]) => void }) {
  const [day, setDay] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function send(action: "add" | "del", d: string) {
    const r = await changeDayOff(action, d);
    if ("days" in r) {
      onDays(r.days);
      return true;
    }
    setMessage({ ok: false, text: r.error });
    return false;
  }

  async function add() {
    if (!day) return;
    setMessage(null);
    if (await send("add", day)) {
      setMessage({ ok: true, text: `${shortDate(day)}を休みにしました。` });
      setDay("");
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-gray-200 p-4" aria-labelledby="days-off-title">
      <div className="flex flex-col gap-1">
        <h2 id="days-off-title" className="text-base font-bold text-[#3d3d3d]">
          休みの日
        </h2>
        <p className="text-xs text-gray-500">この日は、ループ設定の枠を出しません（日時を決めたイベントはそのままです）。</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          aria-label="休みにする日"
          className={`min-h-11 rounded-lg border border-gray-300 px-3 text-base ${focusRing}`}
          value={day}
          min={todayJst()}
          onChange={(e) => setDay(e.target.value)}
        />
        <button
          type="button"
          disabled={!day}
          className={`min-h-11 rounded-lg border border-[#1a3060] px-4 text-sm font-bold text-[#1a3060] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
          onClick={add}
        >
          休みにする
        </button>
      </div>
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-green-700" : "text-red-700"}`}>
          {message.text}
        </p>
      )}
      {days && days.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {days.map((d) => (
            <li key={d} className="flex items-center gap-1 rounded-full bg-[#f0f4fa] py-1 pl-3 pr-1 text-sm text-[#1a3060]">
              {shortDate(d)}
              <button
                type="button"
                aria-label={`${shortDate(d)}の休みを外す`}
                className={`flex h-8 w-8 items-center justify-center rounded-full hover:bg-white ${focusRing}`}
                onClick={() => {
                  setMessage(null);
                  send("del", d);
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
