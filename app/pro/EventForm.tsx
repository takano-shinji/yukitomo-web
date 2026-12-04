"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { btnPrimary, focusRing } from "@/app/shop/ui";
import { customFields, FIXED_LABELS, isProduct, AUTO_MEET_READY, MAX_ONLINE_URL_LEN, normalizeOnlineUrl, PHONE_LABEL, type MeetMode, type PlaceType, type ProLesson, type SkiArea } from "@/lib/pro/shared";
import { LOOP_DEFAULTS, NO_END_DATE, type LoopRule } from "@/lib/pro/loopRule";
import LoopFields from "./LoopFields";
import MultiDatePicker, { shortDate } from "./MultiDatePicker";
import { authedFetch } from "./session";
import { errorMessage, PAYMENT_LABELS, type ApplyField, type ProSchedule } from "./types";

const inputCls = `min-h-11 w-full rounded-lg border border-gray-300 px-3 text-base ${focusRing}`;
const timeInputCls = inputCls.replace("w-full", "w-36");
const labelCls = "flex flex-col gap-1 text-sm text-[#3d3d3d]";
// お名前・メールアドレスはいつも聞くので、ここには出さない
const PRESET_FIELDS = [PHONE_LABEL, "年齢", "参加人数", "レベル"];
const MAX_MULTI_DATES = 60;
type ScheduleType = "single" | "multi" | "loop";
const SCHEDULE_TYPES: { key: ScheduleType; label: string; note: string }[] = [
  { key: "single", label: "日時を決める", note: "1回だけ・何日か続くもの" },
  { key: "multi", label: "複数選択", note: "カレンダーで日をばらばらに選ぶ" },
  { key: "loop", label: "ループ設定", note: "毎週・隔週・第N週の受付枠" },
];

/** 今日（日本時間）の "YYYY-MM-DD" */
function todayJst(): string {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const DEFAULT_FIELDS: ApplyField[] = [{ label: PHONE_LABEL, required: true }];

type Props = {
  initial?: ProSchedule;
  /** 複製するとき、中身をコピーする元のイベント（日にちはコピーしない） */
  template?: ProSchedule;
  defaultDate?: string;
  skiAreas: SkiArea[];
  onSaved: (saved: ProSchedule) => void;
  onCancel: () => void;
};

const MEET_MODES: { key: MeetMode; label: string; note: string; notReady: string }[] = [
  { key: "auto", label: "自動で発行（Google Meet）", note: "雪ともが Google カレンダーに予定を作り、Meet の URL を用意します", notReady: "準備中（Google カレンダー連携のあとで使えます）" },
  { key: "url", label: "その他（URL を貼る）", note: "Google Meet・Zoom・Teams の URL を貼ります", notReady: "" },
];
/** この形式のレッスンを選んだら、場所をオンラインにする */
const ONLINE_LESSON_TYPE = "オンライン";
const PLACE_TYPES: { key: PlaceType; label: string }[] = [
  { key: "ski", label: "スキー場" },
  { key: "online", label: "オンライン" },
];

export default function EventForm({ initial, template, defaultDate, skiAreas, onSaved, onCancel }: Props) {
  const today = todayJst();
  const [scheduleType, setScheduleType] = useState<ScheduleType>(initial?.scheduleType === "loop" ? "loop" : "single");
  const isLoop = scheduleType === "loop";
  // ループ設定: ルールと期間（終わりは空なら終わりなし）
  const [loopRule, setLoopRule] = useState<LoopRule>(initial?.loopRule ?? LOOP_DEFAULTS);
  const [loopFrom, setLoopFrom] = useState(initial?.scheduleType === "loop" ? initial.startDate : todayJst());
  const [loopUntil, setLoopUntil] = useState(initial?.scheduleType === "loop" && initial.endDate !== NO_END_DATE ? initial.endDate : "");
  const [dates, setDates] = useState<string[]>(defaultDate && defaultDate >= today ? [defaultDate] : []);
  const [startTime, setStartTime] = useState((initial ?? template)?.startTime ?? "");
  const [endTime, setEndTime] = useState((initial ?? template)?.endTime ?? "");
  // 複数選択で作ったものを編集するとき、この日だけか、まとまり全部か
  const inSeries = Boolean(initial?.seriesId);
  const [applyToSeries, setApplyToSeries] = useState(false);
  /** 複製で中身をコピーした元のイベント名（お知らせに出す） */
  const [copiedFrom, setCopiedFrom] = useState(template?.eventName ?? "");
  const [eventName, setEventName] = useState((initial ?? template)?.eventName ?? "");
  const [startDate, setStartDate] = useState(initial?.startDate ?? defaultDate ?? today);
  const [endDate, setEndDate] = useState(initial?.endDate ?? defaultDate ?? today);
  const [skiAreaId, setSkiAreaId] = useState((initial ?? template)?.skiAreaId ?? "");
  const [skiQuery, setSkiQuery] = useState((initial ?? template)?.skiAreaName ?? "");
  const [freeSkiAreaName, setFreeSkiAreaName] = useState((initial ?? template)?.freeSkiAreaName ?? "");
  const [placeType, setPlaceType] = useState<PlaceType>((initial ?? template)?.placeType ?? "ski");
  const [meetUrl, setMeetUrl] = useState((initial ?? template)?.meetUrl ?? "");
  const [meetMode, setMeetMode] = useState<MeetMode>(() => {
    const m = (initial ?? template)?.meetMode;
    // 自動で発行がまだ使えないあいだは、いつも「その他（URL を貼る）」
    return m === "auto" && AUTO_MEET_READY ? "auto" : "url";
  });
  /** 今入っている URL のサービス（Meet・Zoom・Teams）。違うサイトなら undefined */
  const meetService = normalizeOnlineUrl(meetUrl)?.service;
  const [contactAddress, setContactAddress] = useState((initial ?? template)?.contactAddress ?? "");
  const [comment, setComment] = useState((initial ?? template)?.comment ?? "");
  const [isOpen, setIsOpen] = useState((initial ?? template)?.isOpen ?? true);
  const [capacity, setCapacity] = useState((initial ?? template)?.capacity != null ? String((initial ?? template)!.capacity) : "");
  const [paymentType, setPaymentType] = useState((initial ?? template)?.paymentType ?? 1);
  const [paymentNote, setPaymentNote] = useState((initial ?? template)?.paymentNote ?? "");
  const [fields, setFields] = useState<ApplyField[]>(customFields((initial ?? template)?.applyFields ?? DEFAULT_FIELDS));
  const [newField, setNewField] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [recent, setRecent] = useState<ProSchedule[]>([]);
  const [lessons, setLessons] = useState<ProLesson[]>([]);
  const [lessonId, setLessonId] = useState((initial ?? template)?.lessonId ?? "");

  // レッスンメニューのレッスン（どのレッスンの日程かを選ぶ）
  useEffect(() => {
    authedFetch("/api/pro/getLessonList").then(({ status, data }) => {
      if (status === 200) setLessons((data.lessonList as ProLesson[]) ?? []);
    });
  }, []);

  /** 場所を切り替える。オンラインなら現地払いはできないので事前払いにする */
  function choosePlace(t: PlaceType) {
    setPlaceType(t);
    if (t === "online") setPaymentType((p) => (p === 1 ? 2 : p));
  }

  // 新しく作るときだけ、複製元に選べる最近のイベントを読む
  useEffect(() => {
    if (initial) return;
    authedFetch("/api/pro/getRecentScheduleList").then(({ status, data }) => {
      if (status === 200) setRecent((data.scheduleList as ProSchedule[]) ?? []);
    });
  }, [initial]);

  /** 選んだイベントの中身をフォームに入れる（日にちはそのまま） */
  function applyTemplate(t: ProSchedule) {
    setEventName(t.eventName);
    // 非公開・「公式 LINE で問い合わせ」だけにしたものには日程を作れないので、その場合は選ばない
    const tl = t.lessonId ? lessons.find((l) => l.id === t.lessonId) : undefined;
    setLessonId(t.lessonId && tl?.isPublic !== false && tl?.acceptMode !== "line" ? t.lessonId : "");
    setSkiAreaId(t.skiAreaId ?? "");
    setSkiQuery(t.skiAreaName ?? "");
    setFreeSkiAreaName(t.freeSkiAreaName ?? "");
    setPlaceType(t.placeType ?? "ski");
    setMeetUrl(t.meetUrl ?? "");
    setMeetMode(t.meetMode === "auto" && AUTO_MEET_READY ? "auto" : "url");
    setContactAddress(t.contactAddress ?? "");
    setComment(t.comment ?? "");
    setIsOpen(t.isOpen);
    setCapacity(t.capacity != null ? String(t.capacity) : "");
    setPaymentType(t.paymentType);
    setPaymentNote(t.paymentNote ?? "");
    setFields(customFields(t.applyFields ?? []));
    setStartTime(t.startTime ?? "");
    setEndTime(t.endTime ?? "");
  }

  const selectedSki = skiAreas.find((s) => s.id === skiAreaId);
  const skiCandidates = useMemo(() => {
    const q = skiQuery.trim();
    if (!q || (selectedSki && selectedSki.name === q)) return [];
    return skiAreas.filter((s) => s.name.includes(q)).slice(0, 8);
  }, [skiQuery, skiAreas, selectedSki]);

  function addField(label: string) {
    const l = label.trim();
    if (!l || FIXED_LABELS.includes(l) || fields.some((f) => f.label === l) || fields.length >= 20) return;
    setFields([...fields, { label: l, required: false }]);
    setNewField("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (placeType === "ski" && !skiAreaId) {
      setError("スキー場を一覧から選んでください。");
      return;
    }
    if (placeType === "online" && paymentType === 1) {
      setError("オンラインは現地払いにできません。事前払いか記載なしを選んでください。");
      return;
    }
    if (placeType === "online" && meetMode === "url" && !normalizeOnlineUrl(meetUrl)) {
      setError("Google Meet・Zoom・Teams の会議の URL を貼ってください（例: https://meet.google.com/abc-defg-hij）。");
      return;
    }
    if (!initial && scheduleType === "multi" && dates.length === 0) {
      setError("カレンダーで日にちを選んでください。");
      return;
    }
    if (isLoop && loopRule.weekdays.length === 0) {
      setError("ループ設定の曜日を選んでください。");
      return;
    }
    if (isLoop && !(Number(capacity) >= 1)) {
      setError("1枠の人数を入れてください。");
      return;
    }
    if (!isLoop && Boolean(startTime) !== Boolean(endTime)) {
      setError("時間は、開始と終了の両方を入れてください。終日にするときは「時間を消す（終日にする）」を押してください。");
      return;
    }
    setSaving(true);
    const body = {
      id: initial?.id,
      lessonId,
      eventName,
      startDate: isLoop ? loopFrom : startDate,
      endDate: isLoop ? loopUntil : endDate,
      loopRule: isLoop ? loopRule : undefined,
      placeType,
      skiAreaId: placeType === "ski" ? skiAreaId : "",
      freeSkiAreaName: placeType === "ski" ? freeSkiAreaName : "",
      meetMode: placeType === "online" ? meetMode : undefined,
      meetUrl: placeType === "online" && meetMode === "url" ? meetUrl : "",
      contactAddress,
      comment,
      isOpen,
      capacity: capacity.trim() === "" ? null : Number(capacity),
      applyFields: fields,
      paymentType,
      paymentNote,
      scheduleType: initial ? undefined : scheduleType,
      dates: !initial && scheduleType === "multi" ? dates : undefined,
      startTime: isLoop ? "" : startTime,
      endTime: isLoop ? "" : endTime,
      applyToSeries: inSeries && applyToSeries,
    };
    const { status, data } = await authedFetch(`/api/pro/${initial ? "updSchedule" : "regSchedule"}`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    setSaving(false);
    if (status === 200) {
      onSaved(data as unknown as ProSchedule);
    } else {
      setError(errorMessage(data));
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col gap-1">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-bold text-[#3d3d3d]">{initial ? "イベントを編集" : template ? "イベントを複製して作る" : "イベントを作る"}</h2>
          {!initial && recent.length > 0 && (
            <DuplicateMenu
              recent={recent}
              onPick={(t) => {
                applyTemplate(t);
                setCopiedFrom(t.eventName);
              }}
            />
          )}
        </div>
        {copiedFrom && (
          <p role="status" className="text-xs text-green-700">
            「{copiedFrom}」の中身をコピーしました（日にちはコピーしません）。
          </p>
        )}
      </div>

      <label className={labelCls}>
        どのレッスンの日程か（任意）
        <select
          className={inputCls}
          value={lessonId}
          onChange={(e) => {
            const id = e.target.value;
            setLessonId(id);
            const l = lessons.find((x) => x.id === id);
            // イベント名が空なら、レッスン名を入れておく
            if (l && !eventName.trim()) setEventName(l.title);
            // 形式がオンラインのレッスンなら、場所もオンラインにする（あとで手で戻せる）
            if (l?.lessonType === ONLINE_LESSON_TYPE) choosePlace("online");
          }}
        >
          <option value="">選ばない</option>
          {/* 非公開のレッスンは選べない（編集中のイベントがもともとつながっているものだけは残す） */}
          {lessons
            // 非公開・「公式 LINE で問い合わせ」だけのレッスンは選べない（もともと付いていたものは残す）
            .filter((l) => !isProduct(l) && ((l.isPublic !== false && l.acceptMode !== "line") || l.id === initial?.lessonId))
            .map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
              {l.isPublic === false ? "（非公開）" : ""}
            </option>
          ))}
        </select>
        <span className="text-xs text-gray-500">選ぶと、公開ページのレッスン紹介から、この日程に飛べるようになります。</span>
      </label>

      <label className={labelCls}>
        イベント名（カレンダーに出ます）
        <input className={inputCls} value={eventName} maxLength={255} onChange={(e) => setEventName(e.target.value)} required />
      </label>

      <fieldset className="flex flex-col gap-3 text-sm text-[#3d3d3d]">
        <legend className="mb-1 font-bold">日程の選択</legend>
        {!initial && (
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="日程の選択">
            {SCHEDULE_TYPES.map((t) => {
              const on = scheduleType === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    setScheduleType(t.key);
                    // ループ設定は1枠の人数が要る。空ならプライベート（1人）にしておく
                    if (t.key === "loop" && !capacity.trim()) setCapacity("1");
                  }}
                  className={`flex flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left ${focusRing} ${
                    on ? "border-[#1a3060] bg-[#1a3060] text-white" : "border-gray-300 text-[#3d3d3d] hover:border-[#1a3060]"
                  } disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-gray-300`}
                >
                  <span className="font-bold">{t.label}</span>
                  <span className={`text-xs ${on ? "text-white/80" : "text-gray-500"}`}>{t.note}</span>
                </button>
              );
            })}
          </div>
        )}

        {inSeries && (
          <div className="flex flex-col gap-1 rounded-lg bg-[#f0f4fa] p-3">
            <p className="text-xs text-gray-600">複数選択でまとめて作ったイベントです。</p>
            <label className="flex items-center gap-2">
              <input type="radio" name="series-scope" checked={!applyToSeries} onChange={() => setApplyToSeries(false)} />
              この日だけ変える
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="series-scope" checked={applyToSeries} onChange={() => setApplyToSeries(true)} />
              まとまり全部（今日以降）を変える（日にちはそのまま）
            </label>
          </div>
        )}

        {!isLoop && (initial ? !applyToSeries : scheduleType === "single") && (
          <div className="grid grid-cols-2 gap-3">
            <label className={labelCls}>
              開始日
              <input type="date" className={inputCls} value={startDate} onChange={(e) => {
                  // 開始日を終了日より後にしたら、終了日を合わせる
                  setStartDate(e.target.value);
                  if (endDate < e.target.value) setEndDate(e.target.value);
                }} required />
            </label>
            <label className={labelCls}>
              終了日
              <input type="date" className={inputCls} value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} required />
            </label>
          </div>
        )}

        {!initial && scheduleType === "multi" && (
          <MultiDatePicker value={dates} onChange={setDates} today={today} max={MAX_MULTI_DATES} />
        )}

        {isLoop && (
          <LoopFields
            rule={loopRule}
            onRule={setLoopRule}
            from={loopFrom}
            onFrom={setLoopFrom}
            until={loopUntil}
            onUntil={setLoopUntil}
            today={today}
          />
        )}

        {!isLoop && (
        <div className="flex flex-col gap-1">
          <span>時間（任意。空なら終日・10分刻み）{!initial && scheduleType === "multi" ? "・選んだ日すべてに付きます" : ""}</span>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="time"
              step={600}
              aria-label="開始時刻"
              className={timeInputCls}
              value={startTime}
              onPointerDown={() => !startTime && setStartTime("00:00")}
              onFocus={() => !startTime && setStartTime("00:00")}
              onChange={(e) => setStartTime(e.target.value)}
            />
            <span aria-hidden>〜</span>
            <input
              type="time"
              step={600}
              aria-label="終了時刻"
              className={timeInputCls}
              value={endTime}
              onPointerDown={() => !endTime && setEndTime("00:00")}
              onFocus={() => !endTime && setEndTime("00:00")}
              onChange={(e) => setEndTime(e.target.value)}
            />
            {(startTime || endTime) && (
              <button type="button" className={`text-xs underline text-gray-500 ${focusRing}`} onClick={() => { setStartTime(""); setEndTime(""); }}>
                時間を消す（終日にする）
              </button>
            )}
          </div>
        </div>
        )}
      </fieldset>

      <div className="flex flex-col gap-2 text-sm text-[#3d3d3d]">
        <span>場所</span>
        <div className="grid grid-cols-2 gap-2 sm:max-w-sm" role="radiogroup" aria-label="場所">
          {PLACE_TYPES.map((t) => {
            const on = placeType === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => choosePlace(t.key)}
                className={`min-h-11 rounded-lg border px-3 font-bold ${focusRing} ${
                  on ? "border-[#1a3060] bg-[#1a3060] text-white" : "border-gray-300 text-[#3d3d3d] hover:border-[#1a3060]"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {placeType === "ski" ? (
        <>
          <div className="flex flex-col gap-1 text-sm text-[#3d3d3d]">
            <label htmlFor="ski-search">スキー場（名前の一部で探す）</label>
            <input
              id="ski-search"
              className={inputCls}
              value={skiQuery}
              placeholder="例: 志賀"
              onChange={(e) => {
                setSkiQuery(e.target.value);
                setSkiAreaId("");
              }}
              autoComplete="off"
            />
            {skiCandidates.length > 0 && (
              <ul className="rounded-lg border border-gray-200 divide-y divide-gray-100">
                {skiCandidates.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      className={`w-full text-left px-3 py-2 hover:bg-[#f0f4fa] ${focusRing}`}
                      onClick={() => {
                        setSkiAreaId(s.id);
                        setSkiQuery(s.name);
                      }}
                    >
                      {s.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {skiAreaId ? (
              <p className="text-xs text-green-700">選択中: {selectedSki?.name}</p>
            ) : (
              <p className="text-xs text-gray-500">一覧から選んでください。</p>
            )}
          </div>

          <label className={labelCls}>
            スキー場の補足（任意。例: ○○ゲレンデ下）
            <input className={inputCls} value={freeSkiAreaName} maxLength={255} onChange={(e) => setFreeSkiAreaName(e.target.value)} />
          </label>
        </>
      ) : (
        <div className="flex flex-col gap-2 text-sm text-[#3d3d3d]">
          <span>会議の URL</span>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="会議の URL">
            {MEET_MODES.map((m) => {
              const on = meetMode === m.key;
              const disabled = m.key === "auto" && !AUTO_MEET_READY;
              return (
                <button
                  key={m.key}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={disabled}
                  onClick={() => setMeetMode(m.key)}
                  className={`flex flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left ${focusRing} ${
                    on ? "border-[#1a3060] bg-[#1a3060] text-white" : "border-gray-300 text-[#3d3d3d] hover:border-[#1a3060]"
                  } disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-gray-300`}
                >
                  <span className="font-bold">{m.label}</span>
                  <span className={`text-xs ${on ? "text-white/80" : "text-gray-500"}`}>{disabled ? m.notReady : m.note}</span>
                </button>
              );
            })}
          </div>
          {meetMode === "url" && (
            <label className="flex flex-col gap-1">
              <span className="sr-only">会議の URL を貼る</span>
              <input
                className={inputCls}
                type="url"
                inputMode="url"
                value={meetUrl}
                maxLength={MAX_ONLINE_URL_LEN}
                placeholder="例: https://meet.google.com/abc-defg-hij"
                onChange={(e) => setMeetUrl(e.target.value)}
                autoComplete="off"
                aria-label="会議の URL"
              />
              <span className="text-xs text-gray-500">
                Google Meet・Zoom・Teams で作った会議の URL をそのまま貼ってください。
                URL は公開ページには出さず、申し込みが受け付けられた人にだけ見せます。
                {meetService && <span className="font-bold text-green-700">（{meetService} の URL です）</span>}
              </span>
            </label>
          )}
          {(meetMode === "auto" || meetService === "Google Meet") && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
              ご注意: 無料の Google アカウントでは、<strong>3人以上の会議は60分まで</strong>で切れます（50分ごろに終了のお知らせが出ます）。
              <strong>1対1なら長く使えます</strong>。グループで60分より長いレッスンをするときは、有料の Google Workspace をご検討ください。
            </p>
          )}
        </div>
      )}

      <label className={labelCls}>
        問い合わせ先（任意）
        <input className={inputCls} value={contactAddress} maxLength={255} placeholder="例: LINE ID、メールアドレス" onChange={(e) => setContactAddress(e.target.value)} />
      </label>

      <label className={labelCls}>
        詳細（時刻・持ち物・料金など）
        <textarea className={`${inputCls} min-h-28 py-2`} value={comment} maxLength={2000} onChange={(e) => setComment(e.target.value)} />
      </label>

      <label className={labelCls}>
        {isLoop ? "1枠の人数（プライベートなら1）" : "定員（空欄なら定員なし）"}
        <input type="number" min={1} max={9999} inputMode="numeric" className={inputCls} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
      </label>

      <fieldset className="flex flex-col gap-2 text-sm text-[#3d3d3d]">
        <legend className="mb-1">支払い</legend>
        <div className="flex flex-wrap gap-4">
          {/* オンラインは現地で払えないので、現地払いを出さない */}
          {(placeType === "online" ? [2, 0] : [1, 2, 0]).map((t) => (
            <label key={t} className="flex items-center gap-2">
              <input type="radio" name="paymentType" checked={paymentType === t} onChange={() => setPaymentType(t)} />
              {PAYMENT_LABELS[t]}
            </label>
          ))}
        </div>
        {paymentType !== 0 && (
          <input className={inputCls} value={paymentNote} maxLength={255} placeholder={placeType === "online" ? "例: 5,000円（前日までにお振込み）" : "例: 5,000円（当日現金）"} onChange={(e) => setPaymentNote(e.target.value)} />
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-2 text-sm text-[#3d3d3d]">
        <legend className="mb-1">申込で聞く項目</legend>
        <p className="text-xs text-gray-500">答えは「申込者管理」で見られます。必要なことだけを聞いてください（病歴など特に慎重に扱う情報は聞かないでください）。</p>
        <ul className="flex flex-col gap-2">
          {FIXED_LABELS.map((label) => (
            <li key={label} className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
              <span className="flex-1">{label}</span>
              <span className="text-xs text-gray-500">必須・いつも聞きます</span>
            </li>
          ))}
          {fields.map((f, i) => (
            <li key={f.label} className="flex items-center gap-3 rounded-lg border border-gray-200 px-3 py-2">
              <span className="flex-1">{f.label}</span>
              <label className="flex items-center gap-1 text-xs">
                <input
                  type="checkbox"
                  checked={f.required}
                  onChange={(e) => setFields(fields.map((x, j) => (j === i ? { ...x, required: e.target.checked } : x)))}
                />
                必須
              </label>
              <button type="button" className={`text-xs text-red-700 underline ${focusRing}`} onClick={() => setFields(fields.filter((_, j) => j !== i))}>
                削除
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          {PRESET_FIELDS.filter((p) => !fields.some((f) => f.label === p)).map((p) => (
            <button key={p} type="button" className={`rounded-full border border-[#1a3060] px-3 py-1 text-xs text-[#1a3060] ${focusRing}`} onClick={() => addField(p)}>
              ＋ {p}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input className={inputCls} value={newField} maxLength={50} placeholder="自分で項目を作る" onChange={(e) => setNewField(e.target.value)} />
          <button type="button" className={`shrink-0 rounded-lg border border-[#1a3060] px-3 text-sm text-[#1a3060] ${focusRing}`} onClick={() => addField(newField)}>
            追加
          </button>
        </div>
      </fieldset>

      <label className="flex items-center gap-2 text-sm text-[#3d3d3d]">
        <input type="checkbox" checked={isOpen} onChange={(e) => setIsOpen(e.target.checked)} />
        公開する（オフにすると自分だけに見えます）
      </label>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-3">
        <button type="submit" disabled={saving || !eventName.trim()} className={btnPrimary}>
          {saving
            ? "保存中…"
            : initial
              ? applyToSeries
                ? "まとまり全部に保存"
                : "変更を保存"
              : isLoop
                ? "ループ設定を登録する"
                : scheduleType === "multi" && dates.length > 0
                ? `${dates.length}日分を登録する`
                : "登録する"}
        </button>
        <button type="button" onClick={onCancel} className={`text-sm underline text-[#1a3060] ${focusRing}`}>
          やめる
        </button>
      </div>
    </form>
  );
}

/**
 * 「複製」ボタン。押すと最近のイベントの一覧が開き、選ぶとその中身をフォームに入れる。
 * 外を押す・Esc・もう一度ボタンで閉じる。
 */
function DuplicateMenu({ recent, onPick }: { recent: ProSchedule[]; onPick: (t: ProSchedule) => void }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent | TouchEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={boxRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        className={`inline-flex min-h-10 items-center gap-1 rounded-lg border border-[#1a3060] px-4 text-sm font-bold text-[#1a3060] hover:bg-[#f0f4fa] ${focusRing}`}
        onClick={() => setOpen((v) => !v)}
      >
        複製 <span aria-hidden>{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div
          id={listId}
          className="absolute right-0 z-20 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-gray-200 bg-white p-2 shadow-lg"
        >
          <p className="px-2 pb-1 pt-1 text-xs text-gray-500">これまでのイベントから選ぶと、日にち以外の中身をコピーします。同じ名前のものは、一番最近作った（直した）回をコピーします。</p>
          <ul className="flex max-h-72 flex-col overflow-y-auto">
            {recent.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  className={`flex w-full min-h-11 flex-col items-start rounded-lg px-2 py-1.5 text-left text-sm text-[#3d3d3d] hover:bg-[#f0f4fa] ${focusRing}`}
                  onClick={() => {
                    onPick(r);
                    setOpen(false);
                    buttonRef.current?.focus();
                  }}
                >
                  <span className="font-bold">{r.eventName}</span>
                  <span className="text-xs text-gray-500">
                    {r.useCount && r.useCount > 1 ? `${r.useCount}回・最後 ` : ""}
                    {shortDate(r.lastDate ?? r.startDate)}
                    {r.isOpen ? "" : "（非公開）"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
