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
import Link from "next/link";
import { customFields, dayMark, EMAIL_LABEL, FULL_COLOR, lessonColorOrDefault, lessonTextColor, MAX_ANSWER_LEN, NAME_LABEL, normalizeOnlineUrl, PHONE_LABEL, placeText, timeRangeText, type ProCalendar, type ProCalendarLoop, type ProCalendarSchedule, type ProLoopSlot } from "@/lib/pro/shared";
import { saveApplyDone } from "./applyDone";

const PAYMENT_LABELS: Record<number, string> = { 1: "現地払い", 2: "事前払い" };

type Panel =
  | { kind: "none" }
  | { kind: "day"; date: string }
  | { kind: "detail"; id: string }
  /** ループ設定の枠を選んだところ */
  | { kind: "slot"; id: string; date: string; start: string };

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
  closed: "このイベントは申し込みを締め切りました。",
  already: "このメールアドレスでは、すでに申し込まれています。",
  taken: "この時間は、ほかの予約が入ったため受け付けられませんでした。別の時間をお選びください。",
  missing: "必須の項目が空です。",
  email: "メールアドレスの形を確認してください。",
  phone: "電話番号は数字とハイフンで入れてください。",
  too_long: "入力が長すぎます。",
  busy: "混み合っています。少し待ってからもう一度お試しください。",
  invalid: "送信内容を読み取れませんでした。",
  lineAuth: "LINE の確認が切れました。このページを閉じて、もう一度開いてください。",
  lineRequired: "申し込みは LINE から受け付けています。ページを読み込み直してください。",
};

/**
 * 申し込みを LINE で受けるプロのとき。
 * - button: 公開ページ。フォームの代わりに「LINE で申し込む」を出す（LINE の中の申し込みページを開く）
 * - liff: LINE の中の申し込みページ。メールは聞かず、本人の確認（ID トークン）を付けて送る。前回の名前・電話番号を入れておく
 */
export type LineApply = { mode: "button"; liffId: string } | { mode: "liff"; idToken: string; prefill: { name: string; phone: string } };

type Props = { accountId: string; initialMonth: string; initial: ProCalendar; line?: LineApply };

export default function ProPublicCalendar({ accountId, initialMonth, initial, line }: Props) {
  // レッスン紹介の「次の日程」から来たとき（?event=…&date=…）は、その月を開いて詳細を出す
  const searchParams = useSearchParams();
  const linkedEvent = /^[0-9]{1,9}$/.test(searchParams.get("event") ?? "") ? searchParams.get("event")! : "";
  const linkedDate = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(searchParams.get("date") ?? "") ? searchParams.get("date")! : "";
  // ループ設定の枠から来たとき（&slot=1）は、その日の時間帯の一覧を開く
  const linkedSlot = searchParams.get("slot") === "1" && linkedDate !== "";
  // 公開ページで時間まで選んでから LINE に来たとき（&start=HH:MM）は、その枠をそのまま開く
  const linkedStart = /^[0-9]{2}:[0-9]{2}$/.test(searchParams.get("start") ?? "") ? searchParams.get("start")! : "";
  const [schedules, setSchedules] = useState<ProCalendarSchedule[]>(initial.scheduleList);
  const [loops, setLoops] = useState<ProCalendarLoop[]>(initial.loopList ?? []);
  const [panel, setPanel] = useState<Panel>(
    linkedSlot && linkedEvent && linkedStart
      ? { kind: "slot", id: linkedEvent, date: linkedDate, start: linkedStart }
      : linkedSlot
        ? { kind: "day", date: linkedDate }
        : linkedEvent
          ? { kind: "detail", id: linkedEvent }
          : { kind: "none" },
  );
  const panelRef = useRef<HTMLDivElement>(null);
  const viewMonth = useRef<Date | null>(null);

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
    setSchedules([...map.values()]);
    // ループ設定は月ごとに枠が分かれて届くので、同じループ設定の枠をまとめる
    const loopMap = new Map<string, ProCalendarLoop>();
    results.forEach((r) =>
      r?.loopList?.forEach((l) => {
        const prev = loopMap.get(l.id);
        loopMap.set(l.id, prev ? { ...l, slots: [...prev.slots, ...l.slots] } : l);
      }),
    );
    setLoops([...loopMap.values()]);
  }, [accountId]);

  function onDatesSet(arg: DatesSetArg) {
    viewMonth.current = arg.view.currentStart;
    load();
  }

  function show(p: Panel) {
    setPanel(p);
    requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function remaining(s: ProCalendarSchedule): number | null {
    // 申込数は雪ともが数える（数だけで、誰が申し込んだかは出さない）
    if (s.capacity == null) return null;
    return Math.max(s.capacity - (s.appliedCount ?? 0), 0);
  }

  function title(s: ProCalendarSchedule): string {
    const r = remaining(s);
    const name = `${s.startTime ? `${timeRangeText(s.startTime)} ` : ""}${s.eventName}`;
    if (r === 0) return `${name}（満員）`;
    if (r != null) return `${name}（残り${r}）`;
    return name;
  }

  const selected = panel.kind === "detail" ? schedules.find((s) => s.id === panel.id) : undefined;
  const dayList = panel.kind === "day" ? schedules.filter((s) => s.startDate <= panel.date && panel.date <= s.endDate) : [];
  // ループ設定: その日の枠
  const dayLoops = panel.kind === "day" ? loops.flatMap((l) => {
    const slots = l.slots.filter((x) => x.date === panel.date);
    return slots.length > 0 ? [{ loop: l, slots }] : [];
  }) : [];
  const selectedLoop = panel.kind === "slot" ? loops.find((l) => l.id === panel.id) : undefined;
  const selectedSlot = panel.kind === "slot" ? selectedLoop?.slots.find((x) => x.date === panel.date && x.start === panel.start) : undefined;

  // カレンダーには、ループ設定ごと・日ごとに ○△× を1つ出す
  const loopEvents = loops.flatMap((l) => {
    const byDate = new Map<string, ProLoopSlot[]>();
    for (const x of l.slots) byDate.set(x.date, [...(byDate.get(x.date) ?? []), x]);
    return [...byDate.entries()].map(([date, slots]) => {
      const mark = dayMark(slots, l.capacity ?? 1);
      const full = mark === "×";
      // 出す時刻は、その日の一番早い空き（満席の日は一番早い枠）
      const first = slots.find((x) => x.remaining > 0) ?? slots[0];
      return {
        id: `loop-${l.id}-${date}`,
        title: `${mark} ${timeRangeText(first.start)}〜 ${l.eventName}`,
        start: date,
        allDay: true,
        extendedProps: { sortKey: first.start, loopDate: date },
        color: full ? FULL_COLOR : lessonColorOrDefault(l.lessonColor),
        textColor: full ? "#ffffff" : lessonTextColor(l.lessonColor),
      };
    });
  });

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-gray-600">
        {line?.mode === "button" ? "予定を押すと、下に詳細と「LINE で申し込む」ボタンが出ます。" : "予定を押すと、下に詳細と申し込みフォームが出ます。"}
        {loops.length > 0 && "「○ 空きあり・△ 残りわずか・× 満席」の予定は、押すとその日の時間帯から選べます。"}
      </p>
      <div className="pro-calendar text-sm">
        <FullCalendar
          plugins={[dayGridPlugin, interactionPlugin]}
          initialView="dayGridMonth"
          initialDate={linkedDate || `${initialMonth}-01`}
          locale={jaLocale}
          height="auto"
          dayMaxEvents={3}
          eventOrder="sortKey,title"
          dayCellContent={(arg) => arg.dayNumberText.replace("日", "")}
          headerToolbar={{ left: "prev,next today", center: "title", right: "" }}
          events={[...schedules.map((s) => ({
            id: s.id,
            title: title(s),
            start: s.startDate,
            end: nextDay(s.endDate),
            allDay: true,
            // 同じ日の中は時間の早い順（時間なしは先頭）
            extendedProps: { sortKey: s.startTime ?? "" },
            color: remaining(s) === 0 ? FULL_COLOR : lessonColorOrDefault(s.lessonColor),
            textColor: remaining(s) === 0 ? "#ffffff" : lessonTextColor(s.lessonColor),
          })), ...loopEvents]}
          datesSet={onDatesSet}
          eventClick={(arg: EventClickArg) => {
            arg.jsEvent.preventDefault();
            const loopDate = arg.event.extendedProps.loopDate as string | undefined;
            show(loopDate ? { kind: "day", date: loopDate } : { kind: "detail", id: arg.event.id });
          }}
          dateClick={(arg: DateClickArg) => show({ kind: "day", date: arg.dateStr })}
        />
      </div>

      <div ref={panelRef} className="scroll-mt-4">
        {panel.kind === "day" && (
          <section className="rounded-xl border border-gray-200 p-4 flex flex-col gap-3">
            <h2 className="text-lg font-bold text-[#3d3d3d]">{formatDate(panel.date)}</h2>
            {dayLoops.map(({ loop, slots }) => (
              <div key={loop.id} className="flex flex-col gap-2">
                <p className="font-bold text-[#3d3d3d]">
                  {loop.eventName}
                  <span className="ml-2 text-xs font-normal text-gray-500">時間を選んでください（1枠{loop.capacity ?? 1}人）</span>
                </p>
                <ul className="flex flex-wrap gap-2">
                  {slots.map((x) => (
                    <li key={x.start}>
                      <button
                        type="button"
                        disabled={x.remaining === 0}
                        className={`min-h-11 rounded-lg border px-3 text-sm font-bold ${
                          x.remaining === 0
                            ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400"
                            : "border-[#1a3060] text-[#1a3060] hover:bg-[#f0f4fa]"
                        } ${focusRing}`}
                        onClick={() => show({ kind: "slot", id: loop.id, date: x.date, start: x.start })}
                      >
                        {timeRangeText(x.start, x.end)}
                        <span className="ml-1 text-xs font-normal">{x.remaining === 0 ? "満席" : `残り${x.remaining}`}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {dayList.length === 0 ? (
              dayLoops.length === 0 && <p className="text-sm text-gray-600">この日の予定はありません。</p>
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
            remaining={remaining(selected)}
            onSubmitted={load}
            line={line}
          />
        )}
        {selectedLoop && selectedSlot && (
          <EventDetail
            key={`${selectedLoop.id}-${selectedSlot.date}-${selectedSlot.start}`}
            accountId={accountId}
            accountName={initial.accountName}
            schedule={selectedLoop}
            slot={selectedSlot}
            remaining={selectedSlot.remaining}
            onSubmitted={load}
            line={line}
            onBack={() => show({ kind: "day", date: selectedSlot.date })}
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
  slot,
  remaining,
  onSubmitted,
  onBack,
  line,
}: {
  accountId: string;
  accountName: string;
  schedule: ProCalendarSchedule;
  /** ループ設定の枠に申し込むとき */
  slot?: ProLoopSlot;
  remaining: number | null;
  onSubmitted: () => void;
  onBack?: () => void;
  line?: LineApply;
}) {
  const router = useRouter();
  const inLiff = line?.mode === "liff";
  const [name, setName] = useState(inLiff ? line.prefill.name : "");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState(inLiff ? line.prefill.phone : "");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const isFull = remaining === 0;
  // お名前・メールアドレスはいつも聞く。電話番号はプロが項目に入れたときだけ
  const custom = customFields(s.applyFields);
  // LINE の中では、メールの代わりに電話番号をいつも聞く（必須）
  const phoneField = inLiff ? { label: PHONE_LABEL, required: true } : custom.find((f) => f.label === PHONE_LABEL);
  const others = custom.filter((f) => f.label !== PHONE_LABEL);
  const missingRequired =
    !name.trim() ||
    (!inLiff && !email.trim()) ||
    (phoneField?.required && !phone.trim()) ||
    others.some((f) => f.required && !(answers[f.label] ?? "").trim());
  const days = s.startDate === s.endDate ? formatDate(s.startDate) : `${formatDate(s.startDate)} 〜 ${formatDate(s.endDate)}`;
  const period = slot
    ? `${formatDate(slot.date)} ${timeRangeText(slot.start, slot.end)}`
    : s.startTime
      ? `${days} ${timeRangeText(s.startTime, s.endTime)}`
      : days;
  // オンラインのループ設定は、参加用のリンクを枠ごとに支払いの確認後に送る
  const meetLater = Boolean(slot) && s.placeType === "online";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSending(true);
    setResult(null);
    try {
      // 定員・締め切りは雪ともサーバーが確かめる（ここから送る値は信用されない）
      const res = await fetch(`/api/pros/${accountId}/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: s.id,
          ...(slot ? { slotDate: slot.date, slotStart: slot.start } : {}),
          name,
          ...(inLiff ? { idToken: line.idToken } : { email }),
          phone,
          answers,
          website,
        }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string; field?: string; meetUrl?: string };
      if (data.ok) {
        // 完了画面へ。渡すのはイベントの情報だけで、入力された個人情報は渡さない
        saveApplyDone({
          accountName,
          eventName: s.eventName,
          period,
          place: placeText(s),
          payment: PAYMENT_LABELS[s.paymentType] ? `${PAYMENT_LABELS[s.paymentType]}${s.paymentNote ? `（${s.paymentNote}）` : ""}` : "",
          contact: s.contactAddress,
          meetUrl: normalizeOnlineUrl(data.meetUrl)?.url,
          meetLater,
        });
        setName("");
        setEmail("");
        setPhone("");
        setAnswers({});
        router.push(`/pros/${accountId}/thanks`);
        return;
      } else {
        const base =
          inLiff && data.error === "already"
            ? "この回には、すでに申し込まれています。"
            : (SUBMIT_ERRORS[data.error ?? ""] ?? "申し込めませんでした。もう一度お試しください。");
        setResult({ ok: false, text: data.field ? `${base}（${data.field}）` : base });
        if (data.error === "full" || data.error === "closed" || data.error === "taken") onSubmitted();
      }
    } catch {
      setResult({ ok: false, text: "送信できませんでした。通信状況を確認してください。" });
    } finally {
      setSending(false);
    }
  }


  return (
    <section className="rounded-xl border border-gray-200 p-4 md:p-6 flex flex-col gap-4">
      {onBack && (
        <button type="button" className={`self-start text-sm underline text-[#1a3060] ${focusRing}`} onClick={onBack}>
          ← 時間を選び直す
        </button>
      )}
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
        <dd>{placeText(s)}</dd>
        {s.capacity != null && (
          <>
            <dt className="text-gray-500">{slot ? "1枠の人数" : "定員"}</dt>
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
      {meetLater && (
        <p className="rounded-lg bg-[#f0f4fa] px-3 py-2 text-sm text-[#3d3d3d]">
          参加用のリンクは、お支払いの確認後に、主催者からメールでお送りします。
        </p>
      )}

      {line?.mode === "button" ? (
        <LineApplyButton liffId={line.liffId} eventId={s.id} date={slot?.date ?? s.startDate} start={slot?.start} disabled={isFull} />
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 border-t border-gray-100 pt-4" noValidate>
          <h3 className="text-base font-bold text-[#3d3d3d]">申し込む</h3>
          {inLiff && line.prefill.name && <p className="text-xs text-gray-500">前回の内容を入れています。変わっていたら直してください。</p>}
          <TextField label={NAME_LABEL} required value={name} maxLength={100} autoComplete="name" onChange={setName} />
          {!inLiff && <TextField label={EMAIL_LABEL} required type="email" value={email} maxLength={254} autoComplete="email" onChange={setEmail} />}
          {phoneField && (
            <TextField label={PHONE_LABEL} required={phoneField.required} type="tel" value={phone} maxLength={20} autoComplete="tel" onChange={setPhone} />
          )}
          {others.map((f) => (
            <TextField
              key={f.label}
              label={f.label}
              required={f.required}
              value={answers[f.label] ?? ""}
              maxLength={MAX_ANSWER_LEN}
              onChange={(v) => setAnswers({ ...answers, [f.label]: v })}
            />
          ))}
          {/* 人には見えない欄（機械による送信よけ） */}
          <div className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
            <label>
              ウェブサイト
              <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </label>
          </div>
          <p className="text-xs text-gray-500">
            入力した情報{inLiff ? "と LINE の ID" : ""}は、{accountName}さんと雪ともが、{inLiff ? "申し込みの対応とお客さまの管理のため" : "この申し込みの対応のため"}だけに使います。くわしくは
            <Link href="/privacy" className="underline text-[#1a3060]">
              プライバシーポリシー
            </Link>
            をご覧ください。
          </p>
          <button type="submit" className={btnPrimary} disabled={sending || isFull || Boolean(missingRequired)}>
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

/** 公開ページ: フォームの代わりに、LINE の中の申し込みページを開くボタン */
function LineApplyButton({ liffId, eventId, date, start, disabled }: { liffId: string; eventId: string; date: string; start?: string; disabled: boolean }) {
  const q = new URLSearchParams({ event: eventId, date, ...(start ? { slot: "1", start } : {}) });
  return (
    <div className="flex flex-col gap-2 border-t border-gray-100 pt-4">
      <h3 className="text-base font-bold text-[#3d3d3d]">申し込む</h3>
      {disabled ? (
        <p className="rounded-lg bg-gray-100 px-4 py-3 text-center text-sm font-bold text-gray-500">満員です</p>
      ) : (
        <a
          href={`https://liff.line.me/${liffId}?${q.toString()}`}
          className={`flex min-h-12 items-center justify-center rounded-lg bg-[#06C755] px-5 text-base font-bold text-white hover:bg-[#05a648] ${focusRing}`}
        >
          LINE で申し込む
        </a>
      )}
      <p className="text-xs text-gray-500">
        申し込みは LINE で受け付けています。押すと LINE が開き、申し込みのページに進みます（はじめての方は、LINE の名前とアイコンを使うことの許可と、友だち追加の画面が出ます）。
      </p>
    </div>
  );
}

function TextField({
  label,
  required,
  value,
  onChange,
  maxLength,
  type = "text",
  autoComplete,
}: {
  label: string;
  required?: boolean;
  value: string;
  onChange: (v: string) => void;
  maxLength: number;
  type?: "text" | "email" | "tel";
  autoComplete?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm text-[#3d3d3d]">
      <span>
        {label}
        {required && <span className="ml-1 text-xs text-red-700">必須</span>}
      </span>
      <input
        type={type}
        className={`min-h-11 rounded-lg border border-gray-300 px-3 text-base ${focusRing}`}
        value={value}
        maxLength={maxLength}
        required={required}
        autoComplete={autoComplete}
        inputMode={type === "tel" ? "tel" : type === "email" ? "email" : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
