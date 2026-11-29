"use client";

import { useEffect, useState, type FormEvent } from "react";
import { btnPrimary, focusRing } from "@/app/shop/ui";
import { LESSON_COLORS, lessonColorOrDefault, lessonTextColor, type ProLesson } from "@/lib/api";
import ReplyTemplateField from "./ReplyTemplateField";
import { authedFetch } from "./session";
import { errorMessage } from "./types";

const inputCls = `min-h-11 w-full rounded-lg border border-gray-300 px-3 text-base ${focusRing}`;
const labelCls = "flex flex-col gap-1 text-sm text-[#3d3d3d]";
const TYPES = ["プライベート", "グループ", "グループレッスン", "オンライン", "動画アドバイス"];

const EMPTY: ProLesson = { id: "", title: "", lessonType: "", description: "", place: "", timeText: "", target: "", priceText: "", sort: 0, color: "", replyTemplate: "" };

/** レッスンメニュー（公開ページの「レッスンプログラム」） */
export default function LessonMenu() {
  const [lessons, setLessons] = useState<ProLesson[]>([]);
  const [editing, setEditing] = useState<ProLesson | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    authedFetch("/api/pro/getLessonList").then(({ status, data }) => {
      if (status === 200) setLessons((data.lessonList as ProLesson[]) ?? []);
    });
  }, []);

  async function handleDelete(l: ProLesson) {
    if (!window.confirm(`「${l.title}」をメニューから削除します。よろしいですか？`)) return;
    const { status, data } = await authedFetch(`/api/pro/delLesson?id=${encodeURIComponent(l.id)}`, { method: "POST" });
    if (status === 200) {
      setLessons((data.lessonList as ProLesson[]) ?? []);
      setMessage({ ok: true, text: "削除しました。" });
    } else {
      setMessage({ ok: false, text: errorMessage(data) });
    }
  }

  if (editing) {
    return (
      <LessonForm
        initial={editing}
        onDone={(list, text) => {
          setLessons(list);
          setEditing(null);
          setMessage({ ok: true, text });
        }}
        onCancel={() => setEditing(null)}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-gray-600">公開ページの「レッスンプログラム」に、表示順の小さい順で並びます。</p>
      {message && <p className={`text-sm ${message.ok ? "text-green-700" : "text-red-700"}`}>{message.text}</p>}
      {lessons.length === 0 ? (
        <p className="text-sm text-gray-600">まだレッスンがありません。</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {lessons.map((l) => (
            <li key={l.id} className="rounded-xl border border-gray-200 p-4 flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span aria-hidden className="h-3 w-3 rounded-full" style={{ backgroundColor: lessonColorOrDefault(l.color) }} />
                <span className="font-bold text-[#3d3d3d]">{l.title}</span>
                {l.lessonType && <span className="rounded-full bg-[#f0f4fa] px-2 py-0.5 text-xs text-[#1a3060]">{l.lessonType}</span>}
                <span className="text-xs text-gray-400">表示順 {l.sort}</span>
              </div>
              {l.priceText && <p className="text-sm text-[#3d3d3d] whitespace-pre-wrap">{l.priceText}</p>}
              <div className="flex gap-4 pt-1">
                <button type="button" className={`text-sm underline text-[#1a3060] ${focusRing}`} onClick={() => { setMessage(null); setEditing(l); }}>
                  編集
                </button>
                <button type="button" className={`text-sm underline text-red-700 ${focusRing}`} onClick={() => handleDelete(l)}>
                  削除
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {lessons.length < 50 && (
        <button
          type="button"
          className={btnPrimary.replace("w-full", "w-full sm:w-auto sm:px-6")}
          onClick={() => {
            setMessage(null);
            setEditing({ ...EMPTY, sort: (lessons.at(-1)?.sort ?? 0) + 10 });
          }}
        >
          ＋ レッスンを足す
        </button>
      )}
    </div>
  );
}

function LessonForm({
  initial,
  onDone,
  onCancel,
}: {
  initial: ProLesson;
  onDone: (list: ProLesson[], text: string) => void;
  onCancel: () => void;
}) {
  const [l, setL] = useState<ProLesson>(initial);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const isNew = !initial.id;

  function set<K extends keyof ProLesson>(key: K, value: ProLesson[K]) {
    setL((p) => ({ ...p, [key]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const { status, data } = await authedFetch(`/api/pro/${isNew ? "regLesson" : "updLesson"}`, {
      method: "POST",
      body: JSON.stringify(l),
    });
    setSaving(false);
    if (status === 200) onDone((data.lessonList as ProLesson[]) ?? [], isNew ? "登録しました。" : "保存しました。");
    else setError(errorMessage(data));
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      <h3 className="text-lg font-bold text-[#3d3d3d]">{isNew ? "レッスンを足す" : "レッスンを編集"}</h3>
      <label className={labelCls}>
        レッスン名
        <input className={inputCls} value={l.title} maxLength={255} placeholder="例: 雪上レッスン プライベート" onChange={(e) => set("title", e.target.value)} />
      </label>
      <div className="flex flex-col gap-1 text-sm text-[#3d3d3d]">
        <label htmlFor="lesson-type">形式</label>
        <input id="lesson-type" className={inputCls} value={l.lessonType} maxLength={50} onChange={(e) => set("lessonType", e.target.value)} />
        <div className="flex flex-wrap gap-2 pt-1">
          {TYPES.map((t) => (
            <button key={t} type="button" className={`rounded-full border px-3 py-1 text-xs ${l.lessonType === t ? "border-[#1a3060] bg-[#1a3060] text-white" : "border-[#1a3060] text-[#1a3060]"} ${focusRing}`} onClick={() => set("lessonType", t)}>
              {t}
            </button>
          ))}
        </div>
      </div>
      <label className={labelCls}>
        内容
        <textarea className={`${inputCls} min-h-28 py-2`} value={l.description} maxLength={2000} onChange={(e) => set("description", e.target.value)} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelCls}>
          場所
          <input className={inputCls} value={l.place} maxLength={255} placeholder="例: 北信エリア" onChange={(e) => set("place", e.target.value)} />
        </label>
        <label className={labelCls}>
          時間
          <input className={inputCls} value={l.timeText} maxLength={255} placeholder="例: 10:00〜15:00（内1時間休憩）" onChange={(e) => set("timeText", e.target.value)} />
        </label>
      </div>
      <label className={labelCls}>
        対象
        <input className={inputCls} value={l.target} maxLength={255} placeholder="例: 本気で上手くなりたい方" onChange={(e) => set("target", e.target.value)} />
      </label>
      <label className={labelCls}>
        金額（人数別の料金などもそのまま書けます）
        <textarea className={`${inputCls} min-h-24 py-2`} value={l.priceText} maxLength={1000} placeholder={"例: 44,000円/1day（税込）"} onChange={(e) => set("priceText", e.target.value)} />
      </label>
      <fieldset className="flex flex-col gap-2 text-sm text-[#3d3d3d]">
        <legend className="mb-1">カレンダーでの色</legend>
        <div className="flex flex-wrap gap-2">
          {LESSON_COLORS.map((c) => {
            const selected = lessonColorOrDefault(l.color) === c.value;
            return (
              <button
                key={c.value}
                type="button"
                aria-label={c.name}
                aria-pressed={selected}
                title={c.name}
                onClick={() => set("color", c.value)}
                className={`h-9 w-9 rounded-full ${selected ? "ring-2 ring-offset-2 ring-[#3d3d3d]" : ""} ${focusRing}`}
                style={{ backgroundColor: c.value }}
              />
            );
          })}
        </div>
        <span className="inline-flex self-start rounded px-2 py-0.5 text-xs" style={{ backgroundColor: lessonColorOrDefault(l.color), color: lessonTextColor(l.color) }}>
          {l.title || "レッスン名"}（カレンダーでの見え方）
        </span>
      </fieldset>
      <ReplyTemplateField
        label="このレッスンに申し込んだ人へ送るメールの文面（任意）"
        value={l.replyTemplate ?? ""}
        onChange={(v) => set("replyTemplate", v)}
      />
      <label className={labelCls}>
        表示順（小さいほど上）
        <input type="number" min={0} max={999} className={inputCls} value={l.sort} onChange={(e) => set("sort", Number(e.target.value) || 0)} />
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-3">
        <button type="submit" disabled={saving || !l.title.trim()} className={btnPrimary}>
          {saving ? "保存中…" : isNew ? "登録する" : "変更を保存"}
        </button>
        <button type="button" onClick={onCancel} className={`text-sm underline text-[#1a3060] ${focusRing}`}>
          やめる
        </button>
      </div>
    </form>
  );
}
