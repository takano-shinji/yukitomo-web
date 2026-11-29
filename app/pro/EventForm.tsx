"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { btnPrimary, focusRing } from "@/app/shop/ui";
import type { ProLesson, SkiArea } from "@/lib/api";
import { authedFetch } from "./session";
import { errorMessage, PAYMENT_LABELS, type ApplyField, type ProSchedule } from "./types";

const inputCls = `min-h-11 w-full rounded-lg border border-gray-300 px-3 text-base ${focusRing}`;
const labelCls = "flex flex-col gap-1 text-sm text-[#3d3d3d]";
const PRESET_FIELDS = ["お名前", "電話番号", "メールアドレス", "年齢", "参加人数", "レベル"];
const DEFAULT_FIELDS: ApplyField[] = [
  { label: "お名前", required: true },
  { label: "電話番号", required: true },
];

type Props = {
  initial?: ProSchedule;
  /** 複製するとき、中身をコピーする元のイベント（日にちはコピーしない） */
  template?: ProSchedule;
  defaultDate?: string;
  skiAreas: SkiArea[];
  onSaved: (saved: ProSchedule) => void;
  onCancel: () => void;
};

export default function EventForm({ initial, template, defaultDate, skiAreas, onSaved, onCancel }: Props) {
  const today = new Date().toISOString().slice(0, 10);
  const [eventName, setEventName] = useState((initial ?? template)?.eventName ?? "");
  const [startDate, setStartDate] = useState(initial?.startDate ?? defaultDate ?? today);
  const [endDate, setEndDate] = useState(initial?.endDate ?? defaultDate ?? today);
  const [skiAreaId, setSkiAreaId] = useState((initial ?? template)?.skiAreaId ?? "");
  const [skiQuery, setSkiQuery] = useState((initial ?? template)?.skiAreaName ?? "");
  const [freeSkiAreaName, setFreeSkiAreaName] = useState((initial ?? template)?.freeSkiAreaName ?? "");
  const [contactAddress, setContactAddress] = useState((initial ?? template)?.contactAddress ?? "");
  const [comment, setComment] = useState((initial ?? template)?.comment ?? "");
  const [isOpen, setIsOpen] = useState((initial ?? template)?.isOpen ?? true);
  const [capacity, setCapacity] = useState((initial ?? template)?.capacity != null ? String((initial ?? template)!.capacity) : "");
  const [paymentType, setPaymentType] = useState((initial ?? template)?.paymentType ?? 1);
  const [paymentNote, setPaymentNote] = useState((initial ?? template)?.paymentNote ?? "");
  const [fields, setFields] = useState<ApplyField[]>((initial ?? template)?.applyFields ?? DEFAULT_FIELDS);
  const [newField, setNewField] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [recent, setRecent] = useState<ProSchedule[]>([]);
  const [lessons, setLessons] = useState<ProLesson[]>([]);
  const [lessonId, setLessonId] = useState((initial ?? template)?.lessonId ?? "");
  const [visibility, setVisibility] = useState<"event" | "group">((initial ?? template)?.visibility ?? "event");
  const [groupId, setGroupId] = useState((initial ?? template)?.groupId ?? "");
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);

  // メンバー先行の公開先に選べるグループ（自分がオーナーのもの）
  useEffect(() => {
    authedFetch("/api/pro/getMyGroupList").then(({ status, data }) => {
      if (status === 200) setGroups((data.groupList as { id: string; name: string }[]) ?? []);
    });
  }, []);

  // レッスンメニュー（どのレッスンの日程かを選ぶ）
  useEffect(() => {
    authedFetch("/api/pro/getLessonList").then(({ status, data }) => {
      if (status === 200) setLessons((data.lessonList as ProLesson[]) ?? []);
    });
  }, []);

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
    setLessonId(t.lessonId ?? "");
    setVisibility(t.visibility ?? "event");
    setGroupId(t.groupId ?? "");
    setSkiAreaId(t.skiAreaId ?? "");
    setSkiQuery(t.skiAreaName ?? "");
    setFreeSkiAreaName(t.freeSkiAreaName ?? "");
    setContactAddress(t.contactAddress ?? "");
    setComment(t.comment ?? "");
    setIsOpen(t.isOpen);
    setCapacity(t.capacity != null ? String(t.capacity) : "");
    setPaymentType(t.paymentType);
    setPaymentNote(t.paymentNote ?? "");
    setFields(t.applyFields ?? []);
  }

  const selectedSki = skiAreas.find((s) => s.id === skiAreaId);
  const skiCandidates = useMemo(() => {
    const q = skiQuery.trim();
    if (!q || (selectedSki && selectedSki.name === q)) return [];
    return skiAreas.filter((s) => s.name.includes(q)).slice(0, 8);
  }, [skiQuery, skiAreas, selectedSki]);

  function addField(label: string) {
    const l = label.trim();
    if (!l || fields.some((f) => f.label === l) || fields.length >= 20) return;
    setFields([...fields, { label: l, required: false }]);
    setNewField("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!skiAreaId) {
      setError("スキー場を一覧から選んでください。");
      return;
    }
    setSaving(true);
    const body = {
      id: initial?.id,
      lessonId,
      visibility,
      groupId: visibility === "group" ? groupId : "",
      eventName,
      startDate,
      endDate,
      skiAreaId,
      freeSkiAreaName,
      contactAddress,
      comment,
      isOpen,
      capacity: capacity.trim() === "" ? null : Number(capacity),
      applyFields: fields,
      paymentType,
      paymentNote,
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
      <h2 className="text-lg font-bold text-[#3d3d3d]">{initial ? "イベントを編集" : template ? "イベントを複製して作る" : "イベントを作る"}</h2>

      {!initial && recent.length > 0 && (
        <label className="flex flex-col gap-1 rounded-lg bg-[#f0f4fa] p-3 text-sm text-[#3d3d3d]">
          これまでのイベントから複製（任意。日にち以外の中身をコピーします）
          <select
            className={inputCls}
            defaultValue={template?.id ?? ""}
            onChange={(e) => {
              const t = recent.find((r) => r.id === e.target.value);
              if (t) applyTemplate(t);
            }}
          >
            <option value="">選ばない</option>
            {recent.map((r) => (
              <option key={r.id} value={r.id}>
                {r.startDate.replace(/-/g, "/")} {r.eventName}
                {r.isOpen ? "" : "（非公開）"}
              </option>
            ))}
          </select>
        </label>
      )}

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
          }}
        >
          <option value="">選ばない</option>
          {lessons.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
            </option>
          ))}
        </select>
        <span className="text-xs text-gray-500">選ぶと、公開ページのレッスン紹介から、この日程に飛べるようになります。</span>
      </label>

      <label className={labelCls}>
        イベント名（カレンダーに出ます）
        <input className={inputCls} value={eventName} maxLength={255} onChange={(e) => setEventName(e.target.value)} required />
      </label>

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

      <label className={labelCls}>
        問い合わせ先（任意）
        <input className={inputCls} value={contactAddress} maxLength={255} placeholder="例: LINE ID、メールアドレス" onChange={(e) => setContactAddress(e.target.value)} />
      </label>

      <label className={labelCls}>
        詳細（時刻・持ち物・料金など）
        <textarea className={`${inputCls} min-h-28 py-2`} value={comment} maxLength={2000} onChange={(e) => setComment(e.target.value)} />
      </label>

      <label className={labelCls}>
        定員（空欄なら定員なし）
        <input type="number" min={1} max={9999} inputMode="numeric" className={inputCls} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
      </label>

      <fieldset className="flex flex-col gap-2 text-sm text-[#3d3d3d]">
        <legend className="mb-1">支払い</legend>
        <div className="flex flex-wrap gap-4">
          {[1, 2, 0].map((t) => (
            <label key={t} className="flex items-center gap-2">
              <input type="radio" name="paymentType" checked={paymentType === t} onChange={() => setPaymentType(t)} />
              {PAYMENT_LABELS[t]}
            </label>
          ))}
        </div>
        {paymentType !== 0 && (
          <input className={inputCls} value={paymentNote} maxLength={255} placeholder="例: 5,000円（当日現金）" onChange={(e) => setPaymentNote(e.target.value)} />
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-2 text-sm text-[#3d3d3d]">
        <legend className="mb-1">申込で聞く項目</legend>
        <p className="text-xs text-gray-500">答えはあなたの Google スプレッドシートにだけ入り、雪ともは受け取りません。</p>
        <ul className="flex flex-col gap-2">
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

      <fieldset className="flex flex-col gap-2 text-sm text-[#3d3d3d]">
        <legend className="mb-1">公開のしかた</legend>
        <label className="flex items-start gap-2">
          <input type="radio" name="visibility" checked={visibility === "event"} onChange={() => setVisibility("event")} className="mt-1" />
          <span>
            イベント（誰でも）
            <span className="block text-xs text-gray-500">公開ページに出て、誰でも申し込めます。</span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input
            type="radio"
            name="visibility"
            checked={visibility === "group"}
            disabled={groups.length === 0}
            onChange={() => {
              setVisibility("group");
              if (!groupId && groups[0]) setGroupId(groups[0].id);
            }}
            className="mt-1"
          />
          <span>
            グループのメンバー先行
            <span className="block text-xs text-gray-500">
              {groups.length === 0
                ? "あなたがオーナーの雪ともグループがないため、選べません。"
                : "公開ページには出ません。残り枠があるときは、あとで「一般公開にする」を押すと誰でも申し込めるようになります。"}
            </span>
          </span>
        </label>
        {visibility === "group" && groups.length > 0 && (
          <select className={inputCls} value={groupId} onChange={(e) => setGroupId(e.target.value)} aria-label="メンバー先行にするグループ">
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        )}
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
          {saving ? "保存中…" : initial ? "変更を保存" : "登録する"}
        </button>
        <button type="button" onClick={onCancel} className={`text-sm underline text-[#1a3060] ${focusRing}`}>
          やめる
        </button>
      </div>
    </form>
  );
}
