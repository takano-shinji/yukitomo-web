"use client";

import { useCallback, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import jaLocale from "@fullcalendar/core/locales/ja";
import type { DatesSetArg, EventClickArg } from "@fullcalendar/core";
import type { DateClickArg } from "@fullcalendar/interaction";
import { btnPrimary, focusRing } from "@/app/shop/ui";
import { FULL_COLOR, lessonColorOrDefault, lessonTextColor, type ProCalendar, type ProCalendarSchedule } from "@/lib/pro/shared";
import { saveApplyDone } from "./applyDone";

const RECEIVER_URL = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
const PAYMENT_LABELS: Record<number, string> = { 1: "現地払い", 2: "事前払い" };

type Panel = { kind: "none" } | { kind: "day"; date: string } | { kind: "detail"; id: string };

function nextDay(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}
function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
function formatDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const w = "日月火水木金土"[new Date(y, m - 1, d).getDay()];
  return `${m}月${d}日(${w})`;
}

const SUBMIT_ERRORS: Record<string, string> = {
  full: "満員のため受け付けられませんでした。",
  missing: "必須の項目が空です。",
  too_long: "入力が長すぎます（200文字まで）。",
  busy: "混み合っています。少し待ってからもう一度お試しください。",
  invalid: "送信内容を読み取れませんでした。",
};

type Props = { accountId: string; initialMonth: string; initial: ProCalendar };

export default function ProPublicCalendar({ accountId, initialMonth, initial }: Props) {
  // レッスン紹介の「次の日程」から来たとき（?event=…&date=…）は、その月を開いて詳細を出す
  const searchParams = useSearchParams();
  const linkedEvent = /^[0-9]{1,9}$/.test(searchParams.get("event") ?? "") ? searchParams.get("event")! : "";
  const linkedDate = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(searchParams.get("date") ?? "") ? searchParams.get("date")! : "";
  const [schedules, setSchedules] = useState<ProCalendarSchedule[]>(initial.scheduleList);
  const [receiverUrl] = useState(initial.receiverUrl && RECEIVER_URL.test(initial.receiverUrl) ? initial.receiverUrl : "");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [countError, setCountError] = useState(false);
  const [panel, setPanel] = useState<Panel>(linkedEvent ? { kind: "detail", id: linkedEvent } : { kind: "none" });
  const panelRef = useRef<HTMLDivElement>(null);
  const viewMonth = useRef<Date | null>(null);

  /** 申込数は受け取り口（プロの Google）に直接聞く。雪ともサーバーは数も中身も持たない */
  const loadCounts = useCallback(
    async (list: ProCalendarSchedule[]) => {
      const ids = list.filter((s) => s.capacity != null).map((s) => s.id);
      if (!receiverUrl || ids.length === 0) return;
      try {
        const res = await fetch(`${receiverUrl}?action=counts&ids=${ids.join(",")}`);
        const data = (await res.json()) as { ok: boolean; counts?: Record<string, number> };
        if (!data.ok || !data.counts) throw new Error("bad");
        setCounts((prev) => ({ ...prev, ...data.counts }));
        setCountError(false);
      } catch {
        setCountError(true);
      }
    },
    [receiverUrl],
  );

  const load = useCallback(async () => {
    const base = viewMonth.current;
    if (!base) return;
    const months = [-1, 0, 1].map((o) => monthKey(new Date(base.getFullYear(), base.getMonth() + o, 1)));
    const results = await Promise.all(
      months.map((m) =>
        fetch(`/api/public/pro-calendar?accountId=${accountId}&month=${m}`)
          .then((r) => (r.ok ? (r.json() as Promise<ProCalendar>) : null))
          .catch(() => null),
      ),
    );
    const map = new Map<string, ProCalendarSchedule>();
    results.forEach((r) => r?.scheduleList.forEach((s) => map.set(s.id, s)));
    const list = [...map.values()];
    setSchedules(list);
    loadCounts(list);
  }, [accountId, loadCounts]);

  function onDatesSet(arg: DatesSetArg) {
    viewMonth.current = arg.view.currentStart;
    load();
  }

  function show(p: Panel) {
    setPanel(p);
    requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function remaining(s: ProCalendarSchedule): number | null {
    if (s.capacity == null || counts[s.id] == null) return null;
    return Math.max(s.capacity - counts[s.id], 0);
  }

  function title(s: ProCalendarSchedule): string {
    const r = remaining(s);
    if (r === 0) return `${s.eventName}（満員）`;
    if (r != null) return `${s.eventName}（残り${r}）`;
    return s.eventName;
  }

  const selected = panel.kind === "detail" ? schedules.find((s) => s.id === panel.id) : undefined;
  const dayList = panel.kind === "day" ? schedules.filter((s) => s.startDate <= panel.date && panel.date <= s.endDate) : [];

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-gray-600">予定を押すと、下に詳細と申し込みフォームが出ます。</p>
      <div className="pro-calendar text-sm">
        <FullCalendar
          plugins={[dayGridPlugin, interactionPlugin]}
          initialView="dayGridMonth"
          initialDate={linkedDate || `${initialMonth}-01`}
          locale={jaLocale}
          height="auto"
          dayMaxEvents={3}
          dayCellContent={(arg) => arg.dayNumberText.replace("日", "")}
          headerToolbar={{ left: "prev,next today", center: "title", right: "" }}
          events={schedules.map((s) => ({
            id: s.id,
            title: title(s),
            start: s.startDate,
            end: nextDay(s.endDate),
            allDay: true,
            color: remaining(s) === 0 ? FULL_COLOR : lessonColorOrDefault(s.lessonColor),
            textColor: remaining(s) === 0 ? "#ffffff" : lessonTextColor(s.lessonColor),
          }))}
          datesSet={onDatesSet}
          eventClick={(arg: EventClickArg) => {
            arg.jsEvent.preventDefault();
            show({ kind: "detail", id: arg.event.id });
          }}
          dateClick={(arg: DateClickArg) => show({ kind: "day", date: arg.dateStr })}
        />
      </div>
      {countError && <p className="text-xs text-gray-500">残り人数を読み込めませんでした。申し込みのときに満員かどうかを確認します。</p>}

      <div ref={panelRef} className="scroll-mt-4">
        {panel.kind === "day" && (
          <section className="rounded-xl border border-gray-200 p-4 flex flex-col gap-3">
            <h2 className="text-lg font-bold text-[#3d3d3d]">{formatDate(panel.date)}</h2>
            {dayList.length === 0 ? (
              <p className="text-sm text-gray-600">この日の予定はありません。</p>
            ) : (
              <ul className="flex flex-col divide-y divide-gray-100">
                {dayList.map((s) => (
                  <li key={s.id}>
                    <button type="button" className={`w-full py-2 text-left ${focusRing}`} onClick={() => show({ kind: "detail", id: s.id })}>
                      {title(s)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {selected && (
          <EventDetail
            key={selected.id}
            accountId={accountId}
            accountName={initial.accountName}
            schedule={selected}
            receiverUrl={receiverUrl}
            remaining={remaining(selected)}
            onSubmitted={() => loadCounts(schedules)}
          />
        )}
      </div>
    </div>
  );
}

function EventDetail({
  accountId,
  accountName,
  schedule: s,
  receiverUrl,
  remaining,
  onSubmitted,
}: {
  accountId: string;
  accountName: string;
  schedule: ProCalendarSchedule;
  receiverUrl: string;
  remaining: number | null;
  onSubmitted: () => void;
}) {
  const router = useRouter();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const isFull = remaining === 0;
  const canApply = Boolean(receiverUrl) && s.applyFields.length > 0;
  const period = s.startDate === s.endDate ? formatDate(s.startDate) : `${formatDate(s.startDate)} 〜 ${formatDate(s.endDate)}`;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSending(true);
    setResult(null);
    try {
      // Content-Type を text/plain にして事前確認（CORS preflight）を起こさない。送り先はプロの受け取り口だけ
      const res = await fetch(receiverUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          eventId: s.id,
          eventName: s.eventName,
          capacity: s.capacity ?? 0,
          fields: s.applyFields,
          answers,
          website,
        }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string; field?: string };
      if (data.ok) {
        // 完了画面へ。渡すのはイベントの情報だけで、入力された個人情報は渡さない
        saveApplyDone({
          accountName,
          eventName: s.eventName,
          period,
          place: `${s.skiAreaName ?? ""}${s.freeSkiAreaName ? `（${s.freeSkiAreaName}）` : ""}`,
          payment: PAYMENT_LABELS[s.paymentType] ? `${PAYMENT_LABELS[s.paymentType]}${s.paymentNote ? `（${s.paymentNote}）` : ""}` : "",
          contact: s.contactAddress,
        });
        setAnswers({});
        router.push(`/pros/${accountId}/thanks`);
        return;
      } else {
        const base = SUBMIT_ERRORS[data.error ?? ""] ?? "申し込めませんでした。もう一度お試しください。";
        setResult({ ok: false, text: data.field ? `${base}（${data.field}）` : base });
        if (data.error === "full") onSubmitted();
      }
    } catch {
      setResult({ ok: false, text: "送信できませんでした。通信状況を確認してください。" });
    } finally {
      setSending(false);
    }
  }


  return (
    <section className="rounded-xl border border-gray-200 p-4 md:p-6 flex flex-col gap-4">
      <h2 className="text-lg md:text-xl font-bold text-[#3d3d3d]">{s.eventName}</h2>
      <dl className="grid grid-cols-[5.5rem_1fr] gap-x-3 gap-y-2 text-sm">
        {s.lessonTitle && s.lessonId && (
          <>
            <dt className="text-gray-500">レッスン</dt>
            <dd>
              <a href={`#lesson-${s.lessonId}`} className="underline text-[#1a3060]">
                {s.lessonTitle}
              </a>
            </dd>
          </>
        )}
        <dt className="text-gray-500">日にち</dt>
        <dd>{period}</dd>
        <dt className="text-gray-500">場所</dt>
        <dd>
          {s.skiAreaName}
          {s.freeSkiAreaName ? `（${s.freeSkiAreaName}）` : ""}
        </dd>
        {s.capacity != null && (
          <>
            <dt className="text-gray-500">定員</dt>
            <dd>
              {s.capacity}人{remaining != null ? (isFull ? "・満員" : `・残り${remaining}人`) : ""}
            </dd>
          </>
        )}
        {PAYMENT_LABELS[s.paymentType] && (
          <>
            <dt className="text-gray-500">支払い</dt>
            <dd>
              {PAYMENT_LABELS[s.paymentType]}
              {s.paymentNote ? `（${s.paymentNote}）` : ""}
            </dd>
          </>
        )}
        {s.contactAddress && (
          <>
            <dt className="text-gray-500">問い合わせ</dt>
            <dd className="break-all">{s.contactAddress}</dd>
          </>
        )}
      </dl>
      {s.comment && <p className="whitespace-pre-wrap text-sm text-[#3d3d3d]">{s.comment}</p>}

      {!canApply ? (
        <p className="text-sm text-gray-600">このイベントはWEBからの申し込みを受け付けていません。{s.contactAddress ? "問い合わせ先にご連絡ください。" : ""}</p>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 border-t border-gray-100 pt-4" noValidate>
          <h3 className="text-base font-bold text-[#3d3d3d]">申し込む</h3>
          {s.applyFields.map((f) => (
            <label key={f.label} className="flex flex-col gap-1 text-sm text-[#3d3d3d]">
              <span>
                {f.label}
                {f.required && <span className="ml-1 text-xs text-red-700">必須</span>}
              </span>
              <input
                className={`min-h-11 rounded-lg border border-gray-300 px-3 text-base ${focusRing}`}
                value={answers[f.label] ?? ""}
                maxLength={200}
                required={f.required}
                onChange={(e) => setAnswers({ ...answers, [f.label]: e.target.value })}
              />
            </label>
          ))}
          {/* 人には見えない欄（機械による送信よけ） */}
          <div className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
            <label>
              ウェブサイト
              <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </label>
          </div>
          <p className="text-xs text-gray-500">入力した情報は主催者に直接送られ、雪ともは受け取りません。</p>
          <button
            type="submit"
            className={btnPrimary}
            disabled={sending || isFull || s.applyFields.some((f) => f.required && !(answers[f.label] ?? "").trim())}
          >
            {isFull ? "満員です" : sending ? "送信中…" : "申し込む"}
          </button>
          {result && (
            <p role="status" className={`text-sm font-bold ${result.ok ? "text-green-700" : "text-red-700"}`}>
              {result.text}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
