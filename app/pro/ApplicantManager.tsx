"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { btnPrimary, focusRing } from "@/app/shop/ui";
import { lessonColorOrDefault, timeRangeText, type ProApplication } from "@/lib/pro/shared";
import { shortDate } from "./MultiDatePicker";
import { authedFetch } from "./session";
import { errorMessage, type AdminLoopSlot, type ProSchedule } from "./types";

const inputCls = `min-h-11 w-full rounded-lg border border-gray-300 px-3 text-base ${focusRing}`;

/** 今月（日本時間）の "YYYY-MM" */
function thisMonth(): string {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 7);
}
function shiftMonth(month: string, diff: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + diff, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
export function appliedText(s: { appliedCount?: number; capacity?: number }): string {
  const n = s.appliedCount ?? 0;
  return s.capacity != null ? `${n}/${s.capacity}人` : `${n}人`;
}

/** 申込者管理を開くときの行き先。ループ設定の枠のときは slot（"YYYY-MM-DDTHH:MM"）も */
export type ApplicantTarget = { eventId: string; month: string; slot?: string };

/** 一覧の1行: ふつうのイベント、またはループ設定の枠1つ */
type Row =
  | { key: string; kind: "event"; schedule: ProSchedule; date: string; time: string }
  | { key: string; kind: "slot"; schedule: ProSchedule; slot: AdminLoopSlot; date: string; time: string };

function rowKey(eventId: string, slot?: string): string {
  return slot ? `loop-${eventId}-${slot}` : eventId;
}
function lastDay(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/**
 * 申込者管理。月ごとのイベントを並べ、押すとそのイベントの申込者が出る。
 * ここに出る情報は、ログイン中のプロ本人だけが見られる（サーバーで確かめている）。
 */
export default function ApplicantManager({ target }: { target?: ApplicantTarget | null }) {
  const [month, setMonth] = useState(target?.month ?? thisMonth());
  const [rows, setRows] = useState<Row[] | null>(null);
  const [openId, setOpenId] = useState(target ? rowKey(target.eventId, target.slot) : "");
  const [loadError, setLoadError] = useState("");
  /** カレンダーから開いた枠（申込がまだなくても行を出す） */
  const openTarget = target?.slot ? rowKey(target.eventId, target.slot) : "";

  const load = useCallback(
    async (m: string) => {
      const [res, slotRes] = await Promise.all([
        authedFetch(`/api/pro/getScheduleList?month=${m}`),
        authedFetch(`/api/pro/getLoopSlotList?from=${m}-01&to=${lastDay(m)}`),
      ]);
      if (res.status !== 200 || slotRes.status !== 200) {
        setLoadError(errorMessage(res.status !== 200 ? res.data : slotRes.data));
        setRows([]);
        return;
      }
      setLoadError("");
      const events: Row[] = ((res.data.scheduleList as ProSchedule[]) ?? []).map((s) => ({
        key: rowKey(s.id),
        kind: "event",
        schedule: s,
        date: s.startDate,
        time: s.startTime ?? "",
      }));
      // ループ設定は、申込があった枠（キャンセルも含む）と、カレンダーから開いた枠だけ1行ずつ
      const loops = new Map(((slotRes.data.loopList as ProSchedule[]) ?? []).map((l) => [l.id, l]));
      const slots: Row[] = ((slotRes.data.slotList as AdminLoopSlot[]) ?? []).flatMap((x) => {
        const loop = loops.get(x.eventId);
        const key = rowKey(x.eventId, `${x.date}T${x.start}`);
        if (!loop || (x.total === 0 && key !== openTarget)) return [];
        return [{ key, kind: "slot" as const, schedule: loop, slot: x, date: x.date, time: x.start }];
      });
      setRows(
        [...events, ...slots].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.key.localeCompare(b.key)),
      );
    },
    [openTarget],
  );

  useEffect(() => {
    // 月が変わったら読み直す（読み込みが終わってから一覧を差し替える）
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(month);
  }, [month, load]);

  /** 申込者を変えたら、一覧の人数も直す */
  function onCountChange(key: string, appliedCount: number) {
    setRows(
      (prev) =>
        prev?.map((r) =>
          r.key !== key ? r : r.kind === "slot" ? { ...r, slot: { ...r.slot, booked: appliedCount } } : { ...r, schedule: { ...r.schedule, appliedCount } },
        ) ?? prev,
    );
  }

  const [y, m] = month.split("-").map(Number);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-bold text-[#3d3d3d]">申込者管理</h2>
        <p className="text-sm text-gray-600">イベントを押すと申込者が出ます。ここに出る情報はあなただけが見られます。</p>
      </div>

      <div className="flex items-center justify-between gap-2">
        <button type="button" className={`min-h-11 rounded-lg px-3 text-sm text-[#1a3060] hover:bg-[#f0f4fa] ${focusRing}`} onClick={() => setMonth(shiftMonth(month, -1))}>
          ‹ 前の月
        </button>
        <p className="text-base font-bold text-[#3d3d3d]" aria-live="polite">
          {y}年{m}月
        </p>
        <button type="button" className={`min-h-11 rounded-lg px-3 text-sm text-[#1a3060] hover:bg-[#f0f4fa] ${focusRing}`} onClick={() => setMonth(shiftMonth(month, 1))}>
          次の月 ›
        </button>
      </div>

      {loadError && (
        <p role="alert" className="text-sm text-red-700">
          {loadError}
        </p>
      )}

      {rows == null ? (
        <p className="text-sm text-gray-500">読み込み中…</p>
      ) : rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-300 p-4 text-sm text-gray-600">この月は予定が入っていません。</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((r) => {
            const s = r.schedule;
            const open = openId === r.key;
            const count = r.kind === "slot" ? { appliedCount: r.slot.booked, capacity: s.capacity ?? 1 } : s;
            const full = count.capacity != null && (count.appliedCount ?? 0) >= count.capacity;
            return (
              <li key={r.key} className="rounded-xl border border-gray-200">
                <button
                  type="button"
                  aria-expanded={open}
                  className={`flex w-full items-center gap-4 rounded-xl px-4 py-3 text-left hover:bg-[#f0f4fa] ${focusRing}`}
                  onClick={() => setOpenId(open ? "" : r.key)}
                >
                  <span className="flex w-28 shrink-0 flex-col text-sm text-gray-600 sm:w-52 sm:flex-row sm:gap-2">
                    <span className="font-bold text-[#3d3d3d]">
                      {r.kind === "slot" || s.startDate === s.endDate ? shortDate(r.date) : `${shortDate(s.startDate)}〜${shortDate(s.endDate)}`}
                    </span>
                    <span>
                      {r.kind === "slot" ? timeRangeText(r.slot.start, r.slot.end) : s.startTime ? timeRangeText(s.startTime, s.endTime) : "終日"}
                    </span>
                  </span>
                  <span aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: lessonColorOrDefault(s.lessonColor) }} />
                  <span className="min-w-0 flex-1 truncate font-bold text-[#3d3d3d]">
                    {s.eventName}
                    {r.kind === "slot" && <span className="ml-2 text-xs font-normal text-gray-500">ループ設定の枠</span>}
                  </span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${full ? "bg-red-50 text-red-700" : "bg-[#f0f4fa] text-[#1a3060]"}`}>
                    申込 {appliedText(count)}
                  </span>
                  <span aria-hidden className="shrink-0 text-gray-400">
                    {open ? "▾" : "›"}
                  </span>
                </button>
                {open && (
                  <EventApplicants
                    schedule={s}
                    slot={r.kind === "slot" ? `${r.slot.date}T${r.slot.start}` : undefined}
                    onCountChange={(n) => onCountChange(r.key, n)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function EventApplicants({
  schedule: s,
  slot,
  onCountChange,
}: {
  schedule: ProSchedule;
  /** ループ設定の枠（"YYYY-MM-DDTHH:MM"） */
  slot?: string;
  onCountChange: (n: number) => void;
}) {
  const [list, setList] = useState<ProApplication[] | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState(false);

  const apply = useCallback(
    (data: Record<string, unknown>) => {
      const next = (data.applicationList as ProApplication[]) ?? [];
      setList(next);
      onCountChange(next.filter((a) => a.status === "accepted").length);
    },
    [onCountChange],
  );

  useEffect(() => {
    let alive = true;
    authedFetch(`/api/pro/getApplicationList?eventId=${encodeURIComponent(s.id)}${slot ? `&slot=${encodeURIComponent(slot)}` : ""}`).then(({ status, data }) => {
      if (!alive) return;
      if (status === 200) setList((data.applicationList as ProApplication[]) ?? []);
      else setMessage({ ok: false, text: errorMessage(data) });
    });
    return () => {
      alive = false;
    };
  }, [s.id, slot]);

  async function update(id: string, change: Record<string, unknown>, done?: string) {
    const { status, data } = await authedFetch("/api/pro/updApplication", { method: "POST", body: JSON.stringify({ id, ...change }) });
    if (status === 200) {
      apply(data);
      setMessage(done ? { ok: true, text: done } : null);
      return true;
    }
    setMessage({ ok: false, text: errorMessage(data) });
    return false;
  }

  async function remove(a: ProApplication) {
    if (!window.confirm(`「${a.name || "この申込"}」を削除します。元に戻せません。よろしいですか？\n（来なかった・取り消しなら、削除ではなく「キャンセルにする」を使ってください）`)) return;
    const { status, data } = await authedFetch(`/api/pro/delApplication?id=${encodeURIComponent(a.id)}`, { method: "POST" });
    if (status === 200) {
      apply(data);
      setMessage({ ok: true, text: "削除しました。" });
    } else {
      setMessage({ ok: false, text: errorMessage(data) });
    }
  }

  if (list == null) {
    return <p className="border-t border-gray-100 px-4 py-3 text-sm text-gray-500">{message?.text ?? "読み込み中…"}</p>;
  }
  const accepted = list.filter((a) => a.status === "accepted");
  const canceled = list.length - accepted.length;
  return (
    <div className="flex flex-col gap-3 border-t border-gray-100 px-4 py-4">
      <p className="text-sm text-[#3d3d3d]">
        受付 <span className="font-bold">{accepted.length}人</span>
        {slot ? `（1枠 ${s.capacity ?? 1}人）` : s.capacity != null && `（定員 ${s.capacity}人）`}
        {canceled > 0 && <span className="ml-3 text-gray-500">キャンセル {canceled}人</span>}
      </p>
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-green-700" : "text-red-700"}`}>
          {message.text}
        </p>
      )}
      {list.length === 0 ? (
        <p className="text-sm text-gray-600">まだ申込はありません。</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((a, i) => (
            <ApplicantCard key={a.id} no={i + 1} a={a} prepaid={s.paymentType === 2} onUpdate={update} onRemove={() => remove(a)} />
          ))}
        </ul>
      )}
      {adding ? (
        <AddApplicant
          eventId={s.id}
          slot={slot}
          onDone={(data) => {
            apply(data);
            setAdding(false);
            setMessage({ ok: true, text: "申込を足しました。" });
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <button type="button" className={`self-start text-sm underline text-[#1a3060] ${focusRing}`} onClick={() => setAdding(true)}>
          ＋ 電話などで受けた申込を手で足す
        </button>
      )}
    </div>
  );
}

const ATTENDANCE: { value: ProApplication["attendance"]; label: string }[] = [
  { value: "", label: "未" },
  { value: "came", label: "来た" },
  { value: "absent", label: "来なかった" },
];

function ApplicantCard({
  no,
  a,
  prepaid,
  onUpdate,
  onRemove,
}: {
  no: number;
  a: ProApplication;
  /** 事前払いのイベント（入金の確認を出す） */
  prepaid: boolean;
  onUpdate: (id: string, change: Record<string, unknown>, done?: string) => Promise<boolean>;
  onRemove: () => void;
}) {
  const [memo, setMemo] = useState(a.memo);
  const [savingMemo, setSavingMemo] = useState(false);
  const canceled = a.status === "canceled";

  if (a.purged) {
    return (
      <li className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-sm text-gray-500">
        <span>
          {no}. 保存期間が過ぎたため、中身を消しました（人数だけ残っています）
        </span>
        <button type="button" className={`text-xs text-red-700 underline ${focusRing}`} onClick={onRemove}>
          削除
        </button>
      </li>
    );
  }

  return (
    <li className={`flex flex-col gap-3 rounded-lg border px-3 py-3 ${canceled ? "border-dashed border-gray-300 bg-gray-50" : "border-gray-200"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-base font-bold text-[#3d3d3d]">
          {no}. {a.name}
        </span>
        {canceled && <span className="rounded-full bg-gray-200 px-2 py-0.5 text-xs text-gray-700">キャンセル</span>}
        {a.source === "manual" && <span className="rounded-full bg-[#f0f4fa] px-2 py-0.5 text-xs text-[#1a3060]">手で追加</span>}
        {a.source === "line" && <span className="rounded-full bg-[#e6f9ee] px-2 py-0.5 text-xs text-[#05833d]">LINE</span>}
        {prepaid && !canceled && (
          <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${a.paidAt ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800"}`}>
            {a.paidAt ? `入金済み ${a.paidAt.slice(5, 10).replace("-", "/")}` : "未入金"}
          </span>
        )}
        <span className="ml-auto text-xs text-gray-500">申込 {a.createdAt}</span>
      </div>

      <dl className="grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1 text-sm">
        {a.email && (
          <>
            <dt className="text-gray-500">メール</dt>
            <dd className="break-all">
              <a href={`mailto:${a.email}`} className="underline text-[#1a3060]">
                {a.email}
              </a>
            </dd>
          </>
        )}
        {a.phone && (
          <>
            <dt className="text-gray-500">電話</dt>
            <dd>
              <a href={`tel:${a.phone}`} className="underline text-[#1a3060]">
                {a.phone}
              </a>
            </dd>
          </>
        )}
        {Object.entries(a.answers).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-gray-500 break-all">{k}</dt>
            <dd className="whitespace-pre-wrap break-all">{v}</dd>
          </div>
        ))}
      </dl>

      {!canceled && (
        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="sr-only">出欠</legend>
          <span className="text-sm text-gray-500" aria-hidden>
            出欠
          </span>
          {ATTENDANCE.map((o) => (
            <button
              key={o.value || "none"}
              type="button"
              aria-pressed={a.attendance === o.value}
              className={`min-h-11 min-w-16 rounded-lg border px-3 text-sm font-bold ${
                a.attendance === o.value ? "border-[#1a3060] bg-[#1a3060] text-white" : "border-gray-300 text-[#3d3d3d] hover:bg-[#f0f4fa]"
              } ${focusRing}`}
              onClick={() => a.attendance !== o.value && onUpdate(a.id, { attendance: o.value })}
            >
              {o.label}
            </button>
          ))}
        </fieldset>
      )}

      {prepaid && !canceled && (
        <div className="flex flex-wrap items-center gap-3">
          {a.paidAt ? (
            <>
              <span className="text-sm text-gray-600">入金を確認しました（{a.paidAt}）</span>
              <button
                type="button"
                className={`text-sm underline text-[#1a3060] ${focusRing}`}
                onClick={() => window.confirm("入金の確認を取り消します。よろしいですか？") && onUpdate(a.id, { paid: false }, "入金の確認を取り消しました。")}
              >
                取り消す
              </button>
            </>
          ) : (
            <button
              type="button"
              className={`min-h-11 rounded-lg border border-[#1a3060] px-4 text-sm font-bold text-[#1a3060] hover:bg-[#f0f4fa] ${focusRing}`}
              onClick={() => onUpdate(a.id, { paid: true }, "入金を確認しました。")}
            >
              入金を確認した
            </button>
          )}
        </div>
      )}

      <label className="flex flex-col gap-1 text-sm text-[#3d3d3d]">
        <span>メモ（あなただけが見られます）</span>
        <textarea className={`${inputCls} min-h-16 py-2`} value={memo} maxLength={1000} onChange={(e) => setMemo(e.target.value)} />
      </label>
      {memo !== a.memo && (
        <button
          type="button"
          disabled={savingMemo}
          className={`self-start rounded-lg border border-[#1a3060] px-4 py-2 text-sm font-bold text-[#1a3060] ${focusRing}`}
          onClick={async () => {
            setSavingMemo(true);
            await onUpdate(a.id, { memo }, "メモを保存しました。");
            setSavingMemo(false);
          }}
        >
          {savingMemo ? "保存中…" : "メモを保存"}
        </button>
      )}

      <div className="flex flex-wrap gap-4">
        {canceled ? (
          <button type="button" className={`text-sm underline text-[#1a3060] ${focusRing}`} onClick={() => onUpdate(a.id, { status: "accepted" }, "受付に戻しました。")}>
            受付に戻す
          </button>
        ) : (
          <button
            type="button"
            className={`text-sm underline text-[#1a3060] ${focusRing}`}
            onClick={() => {
              if (window.confirm(`「${a.name}」をキャンセルにします。枠が1つ空きます。よろしいですか？`)) onUpdate(a.id, { status: "canceled" }, "キャンセルにしました。");
            }}
          >
            キャンセルにする
          </button>
        )}
        <button type="button" className={`text-sm underline text-red-700 ${focusRing}`} onClick={onRemove}>
          削除
        </button>
      </div>
    </li>
  );
}

function AddApplicant({
  eventId,
  slot,
  onDone,
  onCancel,
}: {
  eventId: string;
  slot?: string;
  onDone: (data: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [memo, setMemo] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const { status, data } = await authedFetch("/api/pro/addApplication", {
      method: "POST",
      body: JSON.stringify({ eventId, slot, name, email, phone, memo }),
    });
    setSaving(false);
    if (status === 200) onDone(data);
    else setError(errorMessage(data));
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-lg border border-[#1a3060]/30 bg-[#f8fafd] p-3" noValidate>
      <p className="text-sm font-bold text-[#3d3d3d]">申込を手で足す（{slot ? "この枠の人数" : "定員"}に数えます）</p>
      <label className="flex flex-col gap-1 text-sm text-[#3d3d3d]">
        <span>
          お名前<span className="ml-1 text-xs text-red-700">必須</span>
        </span>
        <input className={inputCls} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-[#3d3d3d]">
        <span>メールアドレス（任意）</span>
        <input type="email" className={inputCls} value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-[#3d3d3d]">
        <span>電話番号（任意）</span>
        <input type="tel" inputMode="tel" className={inputCls} value={phone} maxLength={20} onChange={(e) => setPhone(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-[#3d3d3d]">
        <span>メモ（任意）</span>
        <textarea className={`${inputCls} min-h-16 py-2`} value={memo} maxLength={1000} onChange={(e) => setMemo(e.target.value)} />
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={saving || !name.trim()} className={btnPrimary.replace("w-full", "w-auto px-6")}>
          {saving ? "保存中…" : "足す"}
        </button>
        <button type="button" className={`text-sm underline text-[#1a3060] ${focusRing}`} onClick={onCancel}>
          やめる
        </button>
      </div>
    </form>
  );
}
