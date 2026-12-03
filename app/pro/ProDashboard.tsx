"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import jaLocale from "@fullcalendar/core/locales/ja";
import type { DatesSetArg, EventClickArg } from "@fullcalendar/core";
import type { DateClickArg } from "@fullcalendar/interaction";
import { btnPrimary, focusRing } from "@/app/shop/ui";
import { lessonColorOrDefault, lessonTextColor, type SkiArea } from "@/lib/pro/shared";
import EventForm from "./EventForm";
import { authedFetch } from "./session";
import { errorMessage, PAYMENT_LABELS, type ProSchedule } from "./types";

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

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export default function ProDashboard() {
  const [schedules, setSchedules] = useState<ProSchedule[]>([]);
  const [skiAreas, setSkiAreas] = useState<SkiArea[]>([]);
  const [panel, setPanel] = useState<Panel>({ kind: "none" });
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState("");
  const viewMonth = useRef<Date | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/master/ski-areas")
      .then((r) => r.json())
      .then((d: { skiAreas: SkiArea[] }) => setSkiAreas(d.skiAreas ?? []))
      .catch(() => setSkiAreas([]));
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
  }, []);

  function onDatesSet(arg: DatesSetArg) {
    viewMonth.current = arg.view.currentStart;
    load();
  }

  function show(p: Panel) {
    setPanel(p);
    setMessage("");
    requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function onEventClick(arg: EventClickArg) {
    arg.jsEvent.preventDefault();
    show({ kind: "detail", id: arg.event.id });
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

  async function handleDelete(s: ProSchedule) {
    if (!window.confirm(`「${s.eventName}」を削除します。元に戻せません。よろしいですか？`)) return;
    const { status, data } = await authedFetch(`/api/pro/delSchedule?id=${encodeURIComponent(s.id)}`, { method: "POST" });
    if (status === 200) {
      setPanel({ kind: "none" });
      setMessage("削除しました。");
      load();
    } else {
      setMessage(errorMessage(data));
    }
  }

  const selected =
    panel.kind === "detail" || panel.kind === "edit" || panel.kind === "copy" ? schedules.find((s) => s.id === panel.id) : undefined;
  const dayList =
    panel.kind === "day" ? schedules.filter((s) => s.startDate <= panel.date && panel.date <= s.endDate) : [];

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

      <div className="pro-calendar text-sm">
        <FullCalendar
          plugins={[dayGridPlugin, interactionPlugin]}
          initialView="dayGridMonth"
          locale={jaLocale}
          height="auto"
          dayMaxEvents={3}
          dayCellContent={(arg) => arg.dayNumberText.replace("日", "")}
          headerToolbar={{ left: "prev,next today", center: "title", right: "" }}
          events={schedules.map((s) => ({
            id: s.id,
            title: `${s.isOpen ? "" : "🔒 "}${s.visibility === "group" ? "👥 " : ""}${s.eventName}`,
            start: s.startDate,
            end: nextDay(s.endDate),
            allDay: true,
            // レッスン（プラン）ごとの色。非公開は薄くする
            color: lessonColorOrDefault(s.lessonColor),
            textColor: lessonTextColor(s.lessonColor),
            classNames: s.isOpen ? [] : ["opacity-50"],
          }))}
          datesSet={onDatesSet}
          eventClick={onEventClick}
          dateClick={onDateClick}
        />
      </div>

      <div ref={panelRef} className="scroll-mt-4">
        {panel.kind === "day" && (
          <section className="rounded-xl border border-gray-200 p-4 flex flex-col gap-3">
            <h2 className="text-lg font-bold text-[#3d3d3d]">{panel.date} のイベント</h2>
            {dayList.length === 0 ? (
              <p className="text-sm text-gray-600">ありません。</p>
            ) : (
              <ul className="flex flex-col divide-y divide-gray-100">
                {dayList.map((s) => (
                  <li key={s.id}>
                    <button type="button" className={`w-full py-2 text-left ${focusRing}`} onClick={() => show({ kind: "detail", id: s.id })}>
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
              <dd>{selected.startDate === selected.endDate ? selected.startDate : `${selected.startDate} 〜 ${selected.endDate}`}</dd>
              <dt className="text-gray-500">レッスン</dt>
              <dd>{selected.lessonTitle || "—"}</dd>
              <dt className="text-gray-500">スキー場</dt>
              <dd>
                {selected.skiAreaName}
                {selected.freeSkiAreaName ? `（${selected.freeSkiAreaName}）` : ""}
              </dd>
              <dt className="text-gray-500">定員</dt>
              <dd>{selected.capacity != null ? `${selected.capacity}人` : "定員なし"}</dd>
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
                削除
              </button>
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
                show({ kind: "detail", id: saved.id });
                setSchedules((prev) => [...prev.filter((s) => s.id !== saved.id), saved]);
                setMessage(panel.kind === "edit" ? "保存しました。" : "登録しました。");
              }}
              onCancel={() => setPanel({ kind: "none" })}
            />
          </section>
        )}
      </div>

    </div>
  );
}
