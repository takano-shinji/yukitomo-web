"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import jaLocale from "@fullcalendar/core/locales/ja";
import type { DatesSetArg, EventClickArg } from "@fullcalendar/core";
import type { DateClickArg } from "@fullcalendar/interaction";
import { btnPrimary, focusRing } from "@/app/shop/ui";
import { lessonColorOrDefault, lessonTextColor, placeText, timeRangeText, type SkiArea } from "@/lib/pro/shared";
import { appliedText, type ApplicantTarget } from "./ApplicantManager";
import DaysOff, { changeDayOff } from "./DaysOff";
import EventForm from "./EventForm";
import { expandLoop, loopSummary, NO_END_DATE } from "@/lib/pro/loopRule";
import { shortDate } from "./MultiDatePicker";
import { authedFetch } from "./session";
import { errorMessage, PAYMENT_LABELS, type AdminLoopSlot, type ProSchedule } from "./types";

type Panel =
  | { kind: "none" }
  | { kind: "day"; date: string }
  | { kind: "detail"; id: string }
  | { kind: "new"; date?: string }
  | { kind: "edit"; id: string }
  | { kind: "copy"; id: string };

/** "2026-12-05" の翌日（FullCalendar の終日イベントは終了日を含まないため） */
function nextDay(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/** Date（表示用のローカル日付）を "YYYY-MM-DD" に */
function ymd(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** 今日（日本時間）の "YYYY-MM-DD" */
function todayJst(): string {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** "09:00" → "9:00" */
function hm(t: string): string {
  return t.replace(/^0(\d)/, "$1");
}

/** "YYYY-MM-DD" の前日 */
function ymdMinus1(v: string): string {
  const [y, m, d] = v.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** ループ1件の、ある日の受付枠（予約つき） */
type LoopDay = { loop: ProSchedule; date: string; slots: AdminLoopSlot[]; booked: number };

/** 枠の状態の文言 */
function slotLabel(x: AdminLoopSlot, capacity: number): { text: string; tone: "booked" | "open" | "off" } {
  if (x.booked > 0) return { text: `${x.names.join("、")}${capacity > 1 ? `（${x.booked}/${capacity}人）` : ""}`, tone: "booked" };
  if (x.dayOff) return { text: "休みの日", tone: "off" };
  if (x.closed) return { text: "受付終了", tone: "off" };
  if (x.blocked) return { text: "重なりで受付なし", tone: "off" };
  if (x.later) return { text: "空き（まだ公開前）", tone: "open" };
  return { text: "空き", tone: "open" };
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export default function ProDashboard({ onOpenApplicants }: { onOpenApplicants: (target: ApplicantTarget) => void }) {
  const [schedules, setSchedules] = useState<ProSchedule[]>([]);
  /** ループ設定（今日以降まで続くもの） */
  const [loops, setLoops] = useState<ProSchedule[]>([]);
  const [skiAreas, setSkiAreas] = useState<SkiArea[]>([]);
  const [panel, setPanel] = useState<Panel>({ kind: "none" });
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState("");
  const viewMonth = useRef<Date | null>(null);
  /** カレンダーで表示中の月（"2026-12"）。下のカード一覧に使う */
  const [shownMonth, setShownMonth] = useState("");
  /** 休みの日（下の「休みの日」と共有する） */
  const [daysOff, setDaysOff] = useState<string[] | null>(null);
  /** ループ設定の枠と予約（見えている範囲）。サーバーが公開ページと同じ計算で返す */
  const [loopSlots, setLoopSlots] = useState<{ loops: ProSchedule[]; slots: AdminLoopSlot[] }>({ loops: [], slots: [] });
  /** カレンダーに見えている範囲（前後の月の端も含む。to は含まない） */
  const rangeRef = useRef<{ from: string; to: string } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/master/ski-areas")
      .then((r) => r.json())
      .then((d: { skiAreas: SkiArea[] }) => setSkiAreas(d.skiAreas ?? []))
      .catch(() => setSkiAreas([]));
  }, []);

  useEffect(() => {
    authedFetch("/api/pro/getDayOffList").then(({ status, data }) => {
      if (status === 200) setDaysOff((data.dayOffList as string[]) ?? []);
    });
  }, []);

  /** ループ設定の枠と予約を読み直す（見えている範囲） */
  const loadSlots = useCallback(async () => {
    const r = rangeRef.current;
    if (!r) return;
    const { status, data } = await authedFetch(`/api/pro/getLoopSlotList?from=${r.from}&to=${ymdMinus1(r.to)}`);
    if (status === 200) {
      setLoopSlots({ loops: (data.loopList as ProSchedule[]) ?? [], slots: (data.slotList as AdminLoopSlot[]) ?? [] });
    }
  }, []);

  /** 表示中の月と前後の月をまとめて読む（カレンダーの端に前後の月の日も出るため） */
  const load = useCallback(async () => {
    const base = viewMonth.current;
    if (!base) return;
    const months = [-1, 0, 1].map((o) => monthKey(new Date(base.getFullYear(), base.getMonth() + o, 1)));
    const results = await Promise.all(months.map((m) => authedFetch(`/api/pro/getScheduleList?month=${m}`)));
    const failed = results.find((r) => r.status !== 200);
    if (failed) {
      setLoadError(errorMessage(failed.data));
      return;
    }
    setLoadError("");
    const map = new Map<string, ProSchedule>();
    results.forEach((r) => ((r.data.scheduleList as ProSchedule[]) ?? []).forEach((s) => map.set(s.id, s)));
    setSchedules([...map.values()]);
    const loopRes = await authedFetch("/api/pro/getLoopList");
    if (loopRes.status === 200) setLoops((loopRes.data.scheduleList as ProSchedule[]) ?? []);
    await loadSlots();
  }, [loadSlots]);

  function onDatesSet(arg: DatesSetArg) {
    viewMonth.current = arg.view.currentStart;
    setShownMonth(monthKey(arg.view.currentStart));
    const r = { from: ymd(arg.start), to: ymd(arg.end) };
    rangeRef.current = r;
    load();
  }

  function show(p: Panel) {
    setPanel(p);
    setMessage("");
    requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function onEventClick(arg: EventClickArg) {
    arg.jsEvent.preventDefault();
    // ループの受付枠は、その日の一覧（枠の一覧）を開く
    const loopDate = arg.event.extendedProps.loopDate as string | undefined;
    if (loopDate) show({ kind: "day", date: loopDate });
    else show({ kind: "detail", id: arg.event.id });
  }

  async function toggleDayOff(date: string, off: boolean) {
    const r = await changeDayOff(off ? "add" : "del", date);
    if ("days" in r) {
      setDaysOff(r.days);
      loadSlots();
      setMessage(off ? `${shortDate(date)}を休みにしました。ループ設定の枠は出ません。` : `${shortDate(date)}の休みを外しました。`);
    } else {
      setMessage(r.error);
    }
  }

  function onDateClick(arg: DateClickArg) {
    show({ kind: "day", date: arg.dateStr });
  }

  async function handleOpen(s: ProSchedule) {
    if (!window.confirm(`「${s.eventName}」を一般公開にします。公開ページに出て、誰でも申し込めるようになります。よろしいですか？`)) return;
    const { status, data } = await authedFetch(`/api/pro/openSchedule?id=${encodeURIComponent(s.id)}`, { method: "POST" });
    if (status === 200) {
      const saved = data as unknown as ProSchedule;
      setSchedules((prev) => prev.map((x) => (x.id === saved.id ? saved : x)));
      setMessage(saved.isOpen ? "一般公開にしました。" : "一般公開にしました（イベント自体が非公開なので、まだ公開ページには出ません）。");
    } else {
      setMessage(errorMessage(data));
    }
  }

  async function handleDelete(s: ProSchedule, series = false) {
    const what = series
      ? `「${s.eventName}」のまとまり全部（今日以降と、この日）`
      : s.scheduleType === "loop"
        ? `ループ設定「${s.eventName}」`
        : `「${s.eventName}」（${s.startDate}）`;
    const applied = s.appliedCount ?? 0;
    const warn = applied > 0 ? `\n申込が${applied}件あります。削除すると申込者の情報も消えます。` : "";
    if (!window.confirm(`${what}を削除します。元に戻せません。${warn}\nよろしいですか？`)) return;
    const { status, data } = await authedFetch(`/api/pro/delSchedule?id=${encodeURIComponent(s.id)}${series ? "&series=1" : ""}`, { method: "POST" });
    if (status === 200) {
      setPanel({ kind: "none" });
      setMessage(series ? `${Number(data.deletedCount) || 0}件を削除しました。` : "削除しました。");
      load();
    } else {
      setMessage(errorMessage(data));
    }
  }

  const selected =
    panel.kind === "detail" || panel.kind === "edit" || panel.kind === "copy"
      ? (schedules.find((s) => s.id === panel.id) ?? loops.find((s) => s.id === panel.id))
      : undefined;
  // 表示中の月にかかっている予定（日にち・時間の早い順）
  const monthFirst = `${shownMonth}-01`;
  const monthLast = `${shownMonth}-31`;
  const monthList = shownMonth
    ? schedules
        .filter((s) => s.startDate <= monthLast && s.endDate >= monthFirst)
        .sort((a, b) => a.startDate.localeCompare(b.startDate) || (a.startTime ?? "").localeCompare(b.startTime ?? "") || Number(a.id) - Number(b.id))
    : [];
  const dayList =
    panel.kind === "day" ? schedules.filter((s) => s.startDate <= panel.date && panel.date <= s.endDate) : [];

  const today = todayJst();
  const daysOffSet = useMemo(() => new Set(daysOff ?? []), [daysOff]);
  // ループ設定の受付枠と予約（ループ1件につき1日1まとまり）
  const loopDays = useMemo(() => {
    const byId = new Map(loopSlots.loops.map((l) => [l.id, l]));
    const groups = new Map<string, LoopDay>();
    for (const x of loopSlots.slots) {
      const loop = byId.get(x.eventId);
      if (!loop) continue;
      const key = `${x.eventId}|${x.date}`;
      const g = groups.get(key) ?? { loop, date: x.date, slots: [], booked: 0 };
      g.slots.push(x);
      g.booked += x.booked;
      groups.set(key, g);
    }
    return [...groups.values()];
  }, [loopSlots]);
  const dayLoops = panel.kind === "day" ? loopDays.filter((d) => d.date === panel.date) : [];
  /** その日に効いているループ（休みの日でも、休みでなければ枠が出るもの） */
  const dayLoopsIfOpen =
    panel.kind === "day" && daysOffSet.has(panel.date)
      ? loops.filter((l) => l.loopRule && expandLoop(l.loopRule, l.startDate, l.endDate, panel.date, panel.date).length > 0)
      : [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-sm text-gray-600">日付を押すとその日の一覧、イベントを押すと詳細が下に出ます。</p>
        </div>
        <button type="button" className={btnPrimary.replace("w-full", "w-full sm:w-auto sm:px-6")} onClick={() => show({ kind: "new" })}>
          ＋ イベントを作る
        </button>
      </div>

      {loadError && (
        <p role="alert" className="text-sm text-red-700">
          {loadError}
        </p>
      )}
      {message && <p className="text-sm text-green-700">{message}</p>}

      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600" aria-label="カレンダーの見方">
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-6 rounded-sm bg-[#1a3060]" />
          イベント
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-6 rounded-sm border-2 border-dashed border-[#1a3060] bg-white" />
          ループ設定の受付枠（予約なし）
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-6 rounded-sm bg-[#1a3060]" />
          ループ設定の受付枠（予約あり・太字）
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-6 rounded-sm bg-gray-200" />
          休みの日
        </li>
      </ul>

      <div className="pro-calendar text-sm">
        <FullCalendar
          plugins={[dayGridPlugin, interactionPlugin]}
          initialView="dayGridMonth"
          locale={jaLocale}
          height="auto"
          dayMaxEvents={3}
          eventOrder="sortKey,title"
          headerToolbar={{ left: "prev,next today", center: "title", right: "" }}
          dayCellClassNames={(arg) => (daysOffSet.has(ymd(arg.date)) ? ["!bg-gray-100"] : [])}
          dayCellContent={(arg) => (
            <>
              {daysOffSet.has(ymd(arg.date)) && <span className="mr-1 rounded bg-gray-300 px-1 text-[10px] text-gray-700">休み</span>}
              {arg.dayNumberText.replace("日", "")}
            </>
          )}
          events={[
            ...schedules.map((s) => ({
            id: s.id,
            title: `${s.isOpen ? "" : "🔒 "}${s.startTime ? `${timeRangeText(s.startTime)} ` : ""}${s.eventName}`,
            start: s.startDate,
            end: nextDay(s.endDate),
            allDay: true,
            // 同じ日の中は時間の早い順（時間なしは先頭）
            extendedProps: { sortKey: s.startTime ?? "" },
            // レッスン（プラン）ごとの色。非公開は薄くする
            color: lessonColorOrDefault(s.lessonColor),
            textColor: lessonTextColor(s.lessonColor),
            classNames: s.isOpen ? [] : ["opacity-50"],
          })),
            // ループ設定の受付枠: 1つのループにつき1日1本。予約がない日は点線、予約がある日は色付き
            ...loopDays.map((d) => ({
              id: `loop-${d.loop.id}-${d.date}`,
              title: `${hm(d.slots[0].start)}〜${hm(d.slots[d.slots.length - 1].end)} ${d.loop.eventName} ${d.slots.length}枠${d.booked > 0 ? `・予約${d.booked}人` : ""}`,
              start: d.date,
              allDay: true,
              extendedProps: { sortKey: d.slots[0].start, loopDate: d.date },
              ...(d.booked > 0
                ? { color: lessonColorOrDefault(d.loop.lessonColor), textColor: lessonTextColor(d.loop.lessonColor) }
                : { backgroundColor: "#ffffff", borderColor: lessonColorOrDefault(d.loop.lessonColor), textColor: "#3d3d3d" }),
              classNames: [...(d.booked > 0 ? ["font-bold"] : ["!border-2", "!border-dashed"]), ...(d.loop.isOpen ? [] : ["opacity-50"])],
            })),
          ]}
          datesSet={onDatesSet}
          eventClick={onEventClick}
          dateClick={onDateClick}
        />
      </div>

      <div ref={panelRef} className="scroll-mt-4">
        {panel.kind === "day" && (
          <section className="rounded-xl border border-gray-200 p-4 flex flex-col gap-3">
            <h2 className="text-lg font-bold text-[#3d3d3d]">
              {shortDate(panel.date)}
              {daysOffSet.has(panel.date) && <span className="ml-2 rounded bg-gray-200 px-2 py-0.5 text-sm font-normal text-gray-700">休み</span>}
            </h2>

            {(dayLoops.length > 0 || dayLoopsIfOpen.length > 0) && (
              <div className="flex flex-col gap-3">
                <h3 className="text-sm font-bold text-[#3d3d3d]">ループ設定の受付枠</h3>
                {dayLoops.map((d) => (
                  <div key={d.loop.id} className="flex flex-col gap-2 rounded-lg border-2 border-dashed p-3" style={{ borderColor: lessonColorOrDefault(d.loop.lessonColor) }}>
                    <p className="font-bold text-[#3d3d3d]">
                      {d.loop.eventName}
                      {!d.loop.isOpen && <span className="ml-2 rounded-full bg-gray-200 px-2 py-0.5 text-xs font-normal text-gray-700">非公開</span>}
                      <span className="ml-2 text-xs font-normal text-gray-500">1枠{d.loop.capacity ?? 1}人</span>
                    </p>
                    <ul className="flex flex-wrap gap-2 text-sm">
                      {d.slots.map((slot) => {
                        const label = slotLabel(slot, d.loop.capacity ?? 1);
                        return (
                          <li key={slot.start}>
                            <button
                              type="button"
                              className={`min-h-9 rounded-full px-3 py-1 text-left ${
                                label.tone === "booked"
                                  ? "bg-[#1a3060] font-bold text-white"
                                  : label.tone === "open"
                                    ? "bg-[#f0f4fa] text-[#1a3060] hover:bg-[#e0e8f5]"
                                    : "bg-gray-100 text-gray-500"
                              } ${focusRing}`}
                              onClick={() => onOpenApplicants({ eventId: d.loop.id, month: d.date.slice(0, 7), slot: `${d.date}T${slot.start}` })}
                            >
                              {hm(slot.start)}〜{hm(slot.end)} {label.text}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    <button type="button" className={`self-start text-sm underline text-[#1a3060] ${focusRing}`} onClick={() => show({ kind: "edit", id: d.loop.id })}>
                      このループ設定を編集
                    </button>
                  </div>
                ))}
                {dayLoopsIfOpen.length > 0 && (
                  <p className="text-sm text-gray-600">
                    休みの日なので、{dayLoopsIfOpen.map((l) => `「${l.eventName}」`).join("")}の枠は出していません。
                  </p>
                )}
                {panel.date >= today && (
                  <button
                    type="button"
                    className={`self-start text-sm underline ${daysOffSet.has(panel.date) ? "text-[#1a3060]" : "text-red-700"} ${focusRing}`}
                    onClick={() => toggleDayOff(panel.date, !daysOffSet.has(panel.date))}
                  >
                    {daysOffSet.has(panel.date) ? "この日の休みを外す" : "この日を休みにする（ループ設定の枠を出さない）"}
                  </button>
                )}
                <p className="text-xs text-gray-500">枠を押すと申込者管理が開きます。電話などで受けた予約も、そこで足せます。</p>
              </div>
            )}

            <h3 className="text-sm font-bold text-[#3d3d3d]">イベント</h3>
            {dayList.length === 0 ? (
              <p className="text-sm text-gray-600">ありません。</p>
            ) : (
              <ul className="flex flex-col divide-y divide-gray-100">
                {dayList.map((s) => (
                  <li key={s.id}>
                    <button type="button" className={`w-full py-2 text-left ${focusRing}`} onClick={() => show({ kind: "detail", id: s.id })}>
                      {s.startTime ? `${timeRangeText(s.startTime, s.endTime)} ` : ""}
                      {s.eventName}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className={`self-start text-sm underline text-[#1a3060] ${focusRing}`} onClick={() => show({ kind: "new", date: panel.date })}>
              この日にイベントを作る
            </button>
          </section>
        )}

        {panel.kind === "detail" && selected && (
          <section className="rounded-xl border border-gray-200 p-4 flex flex-col gap-3">
            <h2 className="text-lg font-bold text-[#3d3d3d]">{selected.eventName}</h2>
            <dl className="grid grid-cols-[5.5rem_1fr] gap-x-3 gap-y-2 text-sm">
              <dt className="text-gray-500">日にち</dt>
              <dd>
                {selected.startDate === selected.endDate ? selected.startDate : `${selected.startDate} 〜 ${selected.endDate}`}
                {selected.seriesId && <span className="ml-2 rounded-full bg-[#f0f4fa] px-2 py-0.5 text-xs text-[#1a3060]">複数選択のまとまり</span>}
              </dd>
              <dt className="text-gray-500">時間</dt>
              <dd>{selected.startTime ? timeRangeText(selected.startTime, selected.endTime) : "終日"}</dd>
              <dt className="text-gray-500">レッスン</dt>
              <dd>{selected.lessonTitle || "—"}</dd>
              <dt className="text-gray-500">場所</dt>
              <dd>
                {placeText(selected)}
                {selected.placeType === "online" && selected.meetUrl && (
                  <a href={selected.meetUrl} target="_blank" rel="noopener noreferrer" className={`block break-all text-sm text-[#1a3060] underline ${focusRing}`}>
                    {selected.meetUrl}
                  </a>
                )}
              </dd>
              <dt className="text-gray-500">定員</dt>
              <dd>{selected.capacity != null ? `${selected.capacity}人` : "定員なし"}</dd>
              <dt className="text-gray-500">申込</dt>
              <dd>
                {appliedText(selected)}
                <button
                  type="button"
                  className={`ml-3 text-sm underline text-[#1a3060] ${focusRing}`}
                  onClick={() => onOpenApplicants({ eventId: selected.id, month: selected.startDate.slice(0, 7) })}
                >
                  申込者を見る
                </button>
              </dd>
              <dt className="text-gray-500">支払い</dt>
              <dd>
                {PAYMENT_LABELS[selected.paymentType] ?? ""}
                {selected.paymentNote ? `（${selected.paymentNote}）` : ""}
              </dd>
              <dt className="text-gray-500">問い合わせ先</dt>
              <dd>{selected.contactAddress || "—"}</dd>
              <dt className="text-gray-500">申込で聞く項目</dt>
              <dd>{selected.applyFields.length ? selected.applyFields.map((f) => f.label + (f.required ? "（必須）" : "")).join("、") : "—"}</dd>
              <dt className="text-gray-500">公開</dt>
              <dd>
                {!selected.isOpen
                  ? "非公開（自分だけ）"
                  : selected.visibility === "group"
                    ? `メンバー先行（${selected.groupName ?? "グループ"}）`
                    : "公開中（誰でも）"}
              </dd>
            </dl>
            {selected.comment && <p className="whitespace-pre-wrap text-sm text-[#3d3d3d]">{selected.comment}</p>}
            {selected.visibility === "group" && (
              <button
                type="button"
                className={btnPrimary.replace("w-full", "w-full sm:w-auto sm:px-6")}
                onClick={() => handleOpen(selected)}
              >
                一般公開にする（誰でも申し込めるように）
              </button>
            )}
            <div className="flex gap-4">
              <button type="button" className={`text-sm underline text-[#1a3060] ${focusRing}`} onClick={() => show({ kind: "edit", id: selected.id })}>
                編集
              </button>
              <button type="button" className={`text-sm underline text-[#1a3060] ${focusRing}`} onClick={() => show({ kind: "copy", id: selected.id })}>
                複製
              </button>
              <button type="button" className={`text-sm underline text-red-700 ${focusRing}`} onClick={() => handleDelete(selected)}>
                {selected.seriesId ? "この日だけ削除" : "削除"}
              </button>
              {selected.seriesId && (
                <button type="button" className={`text-sm underline text-red-700 ${focusRing}`} onClick={() => handleDelete(selected, true)}>
                  まとまり全部を削除
                </button>
              )}
            </div>
          </section>
        )}

        {(panel.kind === "new" || ((panel.kind === "edit" || panel.kind === "copy") && selected)) && (
          <section className="rounded-xl border border-gray-200 p-4">
            <EventForm
              key={panel.kind === "new" ? `new-${panel.date ?? ""}` : `${panel.kind}-${panel.id}`}
              initial={panel.kind === "edit" ? selected : undefined}
              template={panel.kind === "copy" ? selected : undefined}
              defaultDate={panel.kind === "new" ? panel.date : undefined}
              skiAreas={skiAreas}
              onSaved={(saved) => {
                load();
                if (saved.scheduleType === "loop") {
                  // ループ設定は月のカレンダーには出さず、上の「ループ設定」の一覧に出す
                  setPanel({ kind: "none" });
                  setLoops((prev) => [...prev.filter((s) => s.id !== saved.id), saved]);
                } else {
                  show({ kind: "detail", id: saved.id });
                  setSchedules((prev) => [...prev.filter((s) => s.id !== saved.id), saved]);
                }
                setMessage(
                  saved.scheduleType === "loop"
                    ? "ループ設定を保存しました。"
                    : panel.kind === "edit"
                    ? "保存しました。"
                    : (saved.createdCount ?? 1) > 1
                      ? `${saved.createdCount}件のイベントを登録しました。`
                      : "登録しました。",
                );
              }}
              onCancel={() => setPanel({ kind: "none" })}
            />
          </section>
        )}
      </div>

      {loops.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="loop-list-title">
          <h2 id="loop-list-title" className="text-lg font-bold text-[#3d3d3d]">
            ループ設定（{loops.length}件）
          </h2>
          <ul className="flex flex-col gap-2">
            {loops.map((s) => (
              <li
                key={s.id}
                className={`flex flex-col gap-2 rounded-xl border px-4 py-3 sm:flex-row sm:items-center sm:gap-4 ${s.isOpen ? "border-gray-200" : "border-dashed border-gray-300 bg-gray-50"}`}
              >
                <span className="flex min-w-0 flex-1 items-start gap-3">
                  <span aria-hidden className="mt-1.5 h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: lessonColorOrDefault(s.lessonColor) }} />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-bold text-[#3d3d3d]">
                      {s.eventName}
                      {!s.isOpen && <span className="ml-2 rounded-full bg-gray-200 px-2 py-0.5 text-xs font-normal text-gray-700">非公開</span>}
                    </span>
                    {s.loopRule && <span className="text-sm text-gray-600">{loopSummary(s.loopRule)}・1枠{s.capacity ?? 1}人</span>}
                    <span className="text-xs text-gray-500">
                      {shortDate(s.startDate)}〜{s.endDate === NO_END_DATE ? "終わりなし" : shortDate(s.endDate)}
                      {s.placeType === "online" ? "・オンライン" : s.skiAreaName ? `・${s.skiAreaName}` : ""}
                    </span>
                  </span>
                </span>
                <span className="flex shrink-0 gap-4">
                  <button type="button" className={`text-sm underline text-[#1a3060] ${focusRing}`} onClick={() => show({ kind: "edit", id: s.id })}>
                    編集
                  </button>
                  <button type="button" className={`text-sm underline text-red-700 ${focusRing}`} onClick={() => handleDelete(s)}>
                    削除
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-gray-500">ループ設定の枠は、公開ページにはまだ出ません（準備中）。</p>
        </section>
      )}

      <DaysOff days={daysOff} onDays={setDaysOff} />

      {shownMonth && (
        <section className="flex flex-col gap-3" aria-labelledby="month-list-title">
          <h2 id="month-list-title" className="text-lg font-bold text-[#3d3d3d]">
            {Number(shownMonth.slice(5))}月の予定{monthList.length > 0 ? `（${monthList.length}件）` : ""}
          </h2>
          {monthList.length === 0 ? (
            <p className="rounded-xl border border-dashed border-gray-300 p-4 text-sm text-gray-600">この月は予定が入っていません。</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {monthList.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className={`flex w-full items-center gap-4 rounded-xl border px-4 py-3 text-left hover:bg-[#f0f4fa] ${s.isOpen ? "border-gray-200" : "border-dashed border-gray-300 bg-gray-50"} ${focusRing}`}
                    onClick={() => show({ kind: "detail", id: s.id })}
                  >
                    <span className="flex w-28 shrink-0 flex-col text-sm text-gray-600 sm:w-52 sm:flex-row sm:gap-2">
                      <span className="font-bold text-[#3d3d3d]">
                        {s.startDate === s.endDate ? shortDate(s.startDate) : `${shortDate(s.startDate)}〜${shortDate(s.endDate)}`}
                      </span>
                      <span>{s.startTime ? timeRangeText(s.startTime, s.endTime) : "終日"}</span>
                    </span>
                    <span aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: lessonColorOrDefault(s.lessonColor) }} />
                    <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-3">
                      <span className="truncate font-bold text-[#3d3d3d]">{s.eventName}</span>
                      {(s.placeType === "online" || s.skiAreaName) && (
                        <span className="truncate text-xs text-gray-500">{s.placeType === "online" ? "オンライン" : s.skiAreaName}</span>
                      )}
                    </span>
                    {!s.isOpen && <span className="shrink-0 rounded-full bg-gray-200 px-2 py-0.5 text-xs text-gray-700">非公開</span>}
                    <span className="shrink-0 rounded-full bg-[#f0f4fa] px-2 py-0.5 text-xs font-bold text-[#1a3060]">申込 {appliedText(s)}</span>
                    <span aria-hidden className="shrink-0 text-gray-400">›</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
