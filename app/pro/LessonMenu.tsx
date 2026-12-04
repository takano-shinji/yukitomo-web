"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type Announcements, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { btnPrimary, focusRing } from "@/app/shop/ui";
import { ACCEPT_MODES, isProduct, LESSON_COLORS, lessonColorOrDefault, lessonTextColor, MAX_LESSON_IMAGES, PRODUCT_TYPE, type ProLesson } from "@/lib/pro/shared";
import ImageField from "./ImageField";
import ReplyTemplateField from "./ReplyTemplateField";
import { authedFetch } from "./session";
import { errorMessage } from "./types";

const inputCls = `min-h-11 w-full rounded-lg border border-gray-300 px-3 text-base ${focusRing}`;
const labelCls = "flex flex-col gap-1 text-sm text-[#3d3d3d]";
const TYPES = ["プライベート", "グループ", "オンライン", "動画アドバイス"];
const OTHER = "その他";

const EMPTY: ProLesson = { id: "", title: "", lessonType: "", description: "", place: "", timeText: "", target: "", priceText: "", sort: 0, color: "", replyTemplate: "", paymentMethod: "", paymentUrl: "", images: [], videoUrl: "", features: [], includes: [], soldOut: false };

/**
 * レッスンメニュー（kind="lesson"）と販売アイテム（kind="product"）。
 * どちらも pro_lesson に入っていて、形式が「物販」のものが販売アイテム。
 */
export default function LessonMenu({ kind }: { kind: "lesson" | "product" }) {
  const forProduct = kind === "product";
  const noun = forProduct ? "アイテム" : "レッスン";
  const [lessons, setLessons] = useState<ProLesson[]>([]);
  const [editing, setEditing] = useState<ProLesson | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [sorting, setSorting] = useState(false);
  /** ページ情報に公式 LINE の URL が入っているか（LINE で問い合わせを受けるのに要る） */
  const [hasLine, setHasLine] = useState(false);
  /** この画面に出すもの（レッスンだけ／販売アイテムだけ） */
  const shown = lessons.filter((l) => isProduct(l) === forProduct);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  /** ドラッグで置いたら、その並びをすぐ保存する。失敗したら元に戻す */
  async function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const before = lessons;
    const moved = arrayMove(shown, shown.findIndex((l) => l.id === active.id), shown.findIndex((l) => l.id === over.id));
    // もう片方（レッスン／販売アイテム）はそのまま残す
    setLessons([...moved, ...before.filter((l) => isProduct(l) !== forProduct)]);
    setMessage(null);
    setSorting(true);
    const { status, data } = await authedFetch("/api/pro/sortLesson", { method: "POST", body: JSON.stringify({ kind, ids: moved.map((l) => l.id) }) });
    setSorting(false);
    if (status === 200) {
      setLessons((data.lessonList as ProLesson[]) ?? before);
      setMessage({ ok: true, text: "並び順を保存しました。" });
    } else {
      setLessons(before);
      setMessage({ ok: false, text: "並び順を保存できませんでした。画面を読み込み直してから、もう一度お試しください。" });
    }
  }

  useEffect(() => {
    authedFetch("/api/pro/getLessonList").then(({ status, data }) => {
      if (status === 200) setLessons((data.lessonList as ProLesson[]) ?? []);
    });
    authedFetch("/api/pro/getPage").then(({ status, data }) => {
      if (status === 200) setHasLine(typeof data.lineUrl === "string" && data.lineUrl.trim() !== "");
    });
  }, []);

  async function handleDelete(l: ProLesson) {
    if (!window.confirm(`「${l.title}」を${forProduct ? "販売アイテム" : "レッスンメニュー"}から削除します。よろしいですか？`)) return;
    const { status, data } = await authedFetch(`/api/pro/delLesson?id=${encodeURIComponent(l.id)}`, { method: "POST" });
    if (status === 200) {
      setLessons((data.lessonList as ProLesson[]) ?? []);
      setMessage({ ok: true, text: "削除しました。" });
    } else {
      setMessage({ ok: false, text: errorMessage(data) });
    }
  }

  /** 同じ内容で「〇〇-コピー」を作る。一番下に並ぶ */
  async function handleDuplicate(l: ProLesson) {
    setMessage(null);
    setSavingId(l.id);
    const title = `${l.title}-コピー`.slice(0, 255);
    const { status, data } = await authedFetch("/api/pro/regLesson", { method: "POST", body: JSON.stringify({ ...l, id: "", title, isPublic: false }) });
    setSavingId(null);
    if (status === 200) {
      setLessons((data.lessonList as ProLesson[]) ?? []);
      setMessage({ ok: true, text: `「${title}」を非公開で作りました。編集で名前や内容を変えてから、公開に切り替えてください。` });
    } else {
      setMessage({ ok: false, text: errorMessage(data) });
    }
  }

  async function handlePublic(l: ProLesson, isPublic: boolean) {
    setMessage(null);
    setSavingId(l.id);
    const { status, data } = await authedFetch("/api/pro/pubLesson", { method: "POST", body: JSON.stringify({ id: l.id, isPublic }) });
    setSavingId(null);
    if (status === 200) {
      setLessons((data.lessonList as ProLesson[]) ?? []);
      setMessage({ ok: true, text: isPublic ? `「${l.title}」を公開しました。` : `「${l.title}」を非公開にしました。公開ページには出ません。` });
    } else {
      setMessage({ ok: false, text: errorMessage(data) });
    }
  }

  async function handleSoldOut(l: ProLesson, soldOut: boolean) {
    setMessage(null);
    setSavingId(l.id);
    const { status, data } = await authedFetch("/api/pro/updLesson", { method: "POST", body: JSON.stringify({ ...l, soldOut }) });
    setSavingId(null);
    if (status === 200) {
      setLessons((data.lessonList as ProLesson[]) ?? []);
      setMessage({ ok: true, text: soldOut ? `「${l.title}」を売り切れにしました。` : `「${l.title}」の販売を再開しました。` });
    } else {
      setMessage({ ok: false, text: errorMessage(data) });
    }
  }

  if (editing) {
    return (
      <LessonForm
        initial={editing}
        hasLine={hasLine}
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
      <p className="text-sm text-gray-600">
        {forProduct
          ? "公開ページの「販売アイテム」（カレンダーの下）に、この一覧の上から順に並び、決済ページへの「購入する」ボタンが付きます。"
          : "公開ページの「レッスンプログラム」に、この一覧の上から順に並びます。"}
        並び順は、カード左の「⠿」をつまんで上下に動かすと変えられます（置いたときに保存されます）。右のスイッチを「非公開」にしたものは公開ページに出ません
        {forProduct ? "" : "。日程も作れず、今日以降の日程があるうちは非公開にできません"}（複製したものは非公開で作られます）。
      </p>
      {lessons.length < 50 && (
        <div className="flex justify-end">
          <button
            type="button"
            className={btnPrimary.replace("w-full", "w-full sm:w-auto sm:px-6")}
            onClick={() => {
              setMessage(null);
              setEditing(forProduct ? { ...EMPTY, lessonType: PRODUCT_TYPE } : EMPTY);
            }}
          >
            ＋ {noun}を足す
          </button>
        </div>
      )}
      {message && <p className={`text-sm ${message.ok ? "text-green-700" : "text-red-700"}`}>{message.text}</p>}
      {shown.length === 0 ? (
        <p className="text-sm text-gray-600">まだ{noun}がありません。</p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd} accessibility={{ announcements: ANNOUNCEMENTS, screenReaderInstructions: { draggable: "並び替えるには、スペースキーで持ち上げ、上下の矢印キーで動かし、もう一度スペースキーで置きます。Esc で取り消します。" } }}>
          <SortableContext items={shown.map((l) => l.id)} strategy={verticalListSortingStrategy}>
            <ul className="flex flex-col gap-3">
              {shown.map((l) => (
                <SortableCard key={l.id} id={l.id} label={l.title} disabled={sorting} className={`rounded-xl border p-4 flex gap-3 ${l.isPublic === false ? "border-dashed border-gray-300 bg-gray-50" : "border-gray-200 bg-white"}`}>
                    {l.images?.[0] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={l.images[0]} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />
                    )}
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {!isProduct(l) && <span aria-hidden className="h-3 w-3 rounded-full" style={{ backgroundColor: lessonColorOrDefault(l.color) }} />}
                      <span className="font-bold text-[#3d3d3d]">{l.title}</span>
                      {l.lessonType && !isProduct(l) && <span className="rounded-full bg-[#f0f4fa] px-2 py-0.5 text-xs text-[#1a3060]">{l.lessonType}</span>}
                      {!isProduct(l) && (l.acceptMode === "line" || l.acceptMode === "both") && (
                        <span className="rounded-full bg-[#e8f8ee] px-2 py-0.5 text-xs font-bold text-[#06763a]">
                          {l.acceptMode === "line" ? "LINE で問い合わせ" : "スケジュール＋LINE"}
                        </span>
                      )}
                      {isProduct(l) && l.soldOut && <span className="rounded-full bg-gray-200 px-2 py-0.5 text-xs font-bold text-gray-700">売り切れ</span>}
                    </div>
                    {l.priceText && <p className="text-sm text-[#3d3d3d] whitespace-pre-wrap">{l.priceText}</p>}
                    {isProduct(l) && (
                      <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 text-sm text-[#3d3d3d]">
                        <input
                          type="checkbox"
                          className={`h-5 w-5 disabled:opacity-50 ${focusRing}`}
                          checked={l.soldOut === true}
                          disabled={savingId === l.id}
                          onChange={(e) => handleSoldOut(l, e.target.checked)}
                        />
                        売り切れ中にする
                      </label>
                    )}
                    <div className="flex gap-4 pt-1">
                      <button type="button" className={`text-sm underline text-[#1a3060] ${focusRing}`} onClick={() => { setMessage(null); setEditing(l); }}>
                        編集
                      </button>
                      <button type="button" className={`text-sm underline text-red-700 ${focusRing}`} onClick={() => handleDelete(l)}>
                        削除
                      </button>
                      {lessons.length < 50 && (
                        <button
                          type="button"
                          disabled={savingId === l.id}
                          className={`text-sm underline text-[#1a3060] disabled:opacity-50 ${focusRing}`}
                          onClick={() => handleDuplicate(l)}
                        >
                          {savingId === l.id ? "複製中…" : "複製"}
                        </button>
                      )}
                    </div>
                    </div>
                    <PublicSwitch isPublic={l.isPublic !== false} disabled={savingId === l.id} label={l.title} onChange={(v) => handlePublic(l, v)} />
                </SortableCard>
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}
    </div>
  );
}

/** 読み上げの文言（日本語） */
const ANNOUNCEMENTS: Announcements = {
  onDragStart: () => "持ち上げました。上下の矢印キーで動かせます。",
  onDragOver: ({ over }) => (over ? "位置を移しました。" : "並びの外です。"),
  onDragEnd: ({ over }) => (over ? "置きました。並び順を保存します。" : "元に戻しました。"),
  onDragCancel: () => "取り消しました。",
};

/** ドラッグで並び替えられるカード。左の「⠿」をつまんで動かす */
function SortableCard({ id, label, disabled, className, children }: { id: string; label: string; disabled: boolean; className: string; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`${className} ${isDragging ? "relative z-10 shadow-lg opacity-90" : ""}`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`「${label}」の並び順を動かす`}
        className={`-ml-2 flex w-8 shrink-0 cursor-grab touch-none items-center justify-center self-stretch rounded text-xl text-gray-400 hover:bg-gray-100 hover:text-gray-600 active:cursor-grabbing disabled:cursor-default disabled:opacity-40 ${focusRing}`}
      >
        <span aria-hidden>⠿</span>
      </button>
      {children}
    </li>
  );
}

/** 公開中・非公開の切り替えスイッチ */
function PublicSwitch({ isPublic, disabled, label, onChange }: { isPublic: boolean; disabled: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isPublic}
      aria-label={`${label}を公開する`}
      disabled={disabled}
      onClick={() => onChange(!isPublic)}
      className={`flex shrink-0 flex-col items-center gap-1 self-start rounded-lg p-1 disabled:opacity-50 ${focusRing}`}
    >
      <span className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${isPublic ? "bg-[#34c759]" : "bg-gray-300"}`}>
        <span className={`inline-block h-6 w-6 rounded-full bg-white shadow transition-transform ${isPublic ? "translate-x-[22px]" : "translate-x-0.5"}`} />
      </span>
      <span className={`text-xs font-bold ${isPublic ? "text-green-700" : "text-gray-500"}`}>{isPublic ? "公開中" : "非公開"}</span>
    </button>
  );
}

function LessonForm({
  initial,
  hasLine,
  onDone,
  onCancel,
}: {
  initial: ProLesson;
  hasLine: boolean;
  onDone: (list: ProLesson[], text: string) => void;
  onCancel: () => void;
}) {
  const [l, setL] = useState<ProLesson>(initial);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // 既定の形式に当てはまらない値が入っているときだけ自由入力欄を出す
  const [customType, setCustomType] = useState(() => (initial.lessonType ?? "").trim() !== "" && !TYPES.includes(initial.lessonType));
  const isNew = !initial.id;
  // 形式は作った画面で決まる（途中でレッスン⇔販売アイテムは変えない）
  const product = isProduct(initial);
  const noun = product ? "アイテム" : "レッスン";

  function set<K extends keyof ProLesson>(key: K, value: ProLesson[K]) {
    setL((p) => ({ ...p, [key]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!product && isProduct(l)) {
      setError(`形式に「${PRODUCT_TYPE}」は使えません。販売アイテムの画面で作ってください。`);
      return;
    }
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
      <h3 className="text-lg font-bold text-[#3d3d3d]">{isNew ? `${noun}を足す` : `${noun}を編集`}</h3>
      <label className={labelCls}>
        {product ? "アイテム名" : "レッスン名"}
        <input
          className={inputCls}
          value={l.title}
          maxLength={255}
          placeholder={product ? "例: オリジナル ゴーグルケース" : "例: 雪上レッスン プライベート"}
          onChange={(e) => set("title", e.target.value)}
        />
      </label>
      {product && (
        <label className="flex min-h-11 items-center gap-3 text-sm text-[#3d3d3d]">
          <input type="checkbox" className={`h-5 w-5 ${focusRing}`} checked={l.soldOut === true} onChange={(e) => set("soldOut", e.target.checked)} />
          売り切れ（公開ページの「購入する」を押せなくします）
        </label>
      )}
      {!product && (
      <div className="flex flex-col gap-1 text-sm text-[#3d3d3d]">
        <span id="lesson-type-label">形式</span>
        <div role="radiogroup" aria-labelledby="lesson-type-label" className="flex flex-wrap gap-2">
          {[...TYPES, OTHER].map((t) => {
            const selected = t === OTHER ? customType : !customType && l.lessonType === t;
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`min-h-9 rounded-full border px-4 text-sm ${selected ? "border-[#1a3060] bg-[#1a3060] text-white" : "border-[#1a3060] text-[#1a3060]"} ${focusRing}`}
                onClick={() => {
                  if (t === OTHER) {
                    setCustomType(true);
                    if (TYPES.includes(l.lessonType)) set("lessonType", "");
                  } else {
                    setCustomType(false);
                    set("lessonType", t);
                  }
                }}
              >
                {t}
              </button>
            );
          })}
        </div>
        {customType && (
          <input
            aria-label="形式（自由入力）"
            className={`${inputCls} mt-1`}
            value={l.lessonType}
            maxLength={50}
            placeholder="例: キッズ"
            autoFocus
            onChange={(e) => set("lessonType", e.target.value)}
          />
        )}
        {customType && isProduct(l) && <span className="text-xs text-red-700">「{PRODUCT_TYPE}」は販売アイテムの画面で作ってください。</span>}
      </div>
      )}
      <label className={labelCls}>
        内容
        <textarea className={`${inputCls} min-h-28 py-2`} value={l.description} maxLength={2000} onChange={(e) => set("description", e.target.value)} />
      </label>
      <ImageField label="画像" value={l.images ?? []} max={MAX_LESSON_IMAGES} onChange={(v) => set("images", v)} />
      <label className={labelCls}>
        動画（YouTube の URL・任意）
        <input
          type="url"
          inputMode="url"
          className={inputCls}
          value={l.videoUrl ?? ""}
          maxLength={250}
          placeholder="https://www.youtube.com/watch?v=…"
          onChange={(e) => set("videoUrl", e.target.value)}
        />
        <span className="text-xs text-gray-500">動画・ショート・再生リストの URL を貼ると、公開ページで再生できます。</span>
      </label>
      {product && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={labelCls}>
            特長（1行に1つ・任意）
            <textarea
              className={`${inputCls} min-h-28 py-2`}
              value={(l.features ?? []).join("\n")}
              placeholder={"例:\n撥水加工で雪に強い\nゴーグルがすっぽり入る"}
              onChange={(e) => set("features", e.target.value.split("\n"))}
            />
          </label>
          <label className={labelCls}>
            セット内容（1行に1つ・任意）
            <textarea
              className={`${inputCls} min-h-28 py-2`}
              value={(l.includes ?? []).join("\n")}
              placeholder={"例:\nケース本体 ×1\nクロス ×1"}
              onChange={(e) => set("includes", e.target.value.split("\n"))}
            />
          </label>
        </div>
      )}
      {!product && (
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelCls}>
          場所
          <input className={inputCls} value={l.place} maxLength={255} placeholder="例: 白馬エリア／オンライン（Meet）" onChange={(e) => set("place", e.target.value)} />
        </label>
        <label className={labelCls}>
          所要時間（目安）
          <input className={inputCls} value={l.timeText} maxLength={255} placeholder="例: 約2時間（休憩込み）" onChange={(e) => set("timeText", e.target.value)} />
          <span className="text-xs font-normal text-gray-500">開始・終了の時刻は、スケジュールで日程ごとに決めます。</span>
        </label>
      </div>
      )}
      <label className={labelCls}>
        {product ? "金額" : "金額（人数別の料金などもそのまま書けます）"}
        <textarea
          className={`${inputCls} ${product ? "min-h-11" : "min-h-24"} py-2`}
          value={l.priceText}
          maxLength={1000}
          placeholder={product ? "例: 3,300円（税込・送料別）" : "例: 44,000円/1day（税込）"}
          onChange={(e) => set("priceText", e.target.value)}
        />
      </label>
      {product ? (
        <label className={labelCls}>
          支払いリンク（決済ページの URL）
          <input
            type="url"
            inputMode="url"
            className={inputCls}
            value={l.paymentUrl ?? ""}
            maxLength={500}
            placeholder="https://"
            onChange={(e) => set("paymentUrl", e.target.value)}
          />
          <span className="text-xs text-gray-500">
            STORES・BASE・Square・Stripe などで作った支払いページの URL を貼ってください。公開ページの「購入する」ボタンから、このページが開きます。
          </span>
        </label>
      ) : null}
      {!product && (
      <>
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
        values={{ イベント名: l.title, 場所: l.place, 金額: l.priceText }}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="pb-1 text-sm font-bold text-[#3d3d3d]">受け付け方</legend>
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="受け付け方">
          {ACCEPT_MODES.map((m) => {
            const current = l.acceptMode ?? "schedule";
            const needsLine = m.key !== "schedule";
            // LINE の URL がないときは選べない（もとから選んでいたものは外せるように表示だけ残す）
            const disabled = needsLine && !hasLine && current !== m.key;
            return (
              <label
                key={m.key}
                className={`flex min-h-11 items-start gap-3 rounded-lg border px-3 py-2 text-sm ${
                  current === m.key ? "border-[#1a3060] bg-[#f0f4fa]" : "border-gray-300"
                } ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
              >
                <input
                  type="radio"
                  name="acceptMode"
                  className={`mt-1 h-4 w-4 ${focusRing}`}
                  checked={current === m.key}
                  disabled={disabled}
                  onChange={() => set("acceptMode", m.key)}
                />
                <span className="flex flex-col">
                  <span className="font-bold text-[#3d3d3d]">{m.label}</span>
                  <span className="text-xs text-gray-600">{m.hint}</span>
                </span>
              </label>
            );
          })}
        </div>
        {!hasLine && (
          <p className="text-xs text-gray-600">LINE で問い合わせを受けるには、先に「ページ情報」で公式 LINE の URL を入れてください。</p>
        )}
      </fieldset>
      </>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-3">
        <button
          type="submit"
          disabled={saving || !l.title.trim() || (product && !(l.paymentUrl ?? "").trim())}
          className={btnPrimary}
        >
          {saving ? "保存中…" : isNew ? "登録する" : "変更を保存"}
        </button>
        <button type="button" onClick={onCancel} className={`text-sm underline text-[#1a3060] ${focusRing}`}>
          やめる
        </button>
      </div>
    </form>
  );
}
