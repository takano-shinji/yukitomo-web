"use client";

import { useRef } from "react";
import { focusRing } from "@/app/shop/ui";

/** 差し込めるもの。{申込で聞く項目の名前} も、その答えに置き換わる（例: {電話番号}） */
const TAGS = ["お名前", "イベント名", "日にち", "場所", "金額", "支払い", "問い合わせ先", "参加URL"] as const;

/** プレビュー用の見本 */
const SAMPLE: Record<string, string> = {
  お名前: "山田 花子",
  イベント名: "雪上レッスン プライベート",
  日にち: "12月5日(土)",
  場所: "志賀高原（○○ゲレンデ下）",
  金額: "44,000円/1day",
  支払い: "現地払い",
  問い合わせ先: "LINE: @example",
  参加URL: "https://meet.google.com/abc-defg-hij",
};

export function fillReplyTemplate(text: string, values: Record<string, string>): string {
  return text.replace(/\{([^{}\n]{1,50})\}/g, (m, key: string) => values[key] ?? m);
}

/**
 * 申込後に送るメールの文面の入力欄。差し込みボタンとプレビュー付き。
 * 送るのはプロ本人の受け取り口（Gmail）。宛先のメールアドレスは雪ともに来ない。
 */
export default function ReplyTemplateField({
  label,
  value,
  onChange,
  values,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** プレビューに使う、今入力中の値（空のものは見本の値のまま） */
  values?: Partial<Record<(typeof TAGS)[number], string>>;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const filled = Object.fromEntries(Object.entries(values ?? {}).filter(([, v]) => v && v.trim() !== "")) as Record<string, string>;
  const previewValues = { ...SAMPLE, ...filled };
  const usesInput = Object.keys(filled).length > 0;

  function insert(tag: string) {
    const el = ref.current;
    const text = `{${tag}}`;
    if (!el) {
      onChange(value + text);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const next = value.slice(0, start) + text + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + text.length, start + text.length);
    });
  }

  return (
    <div className="flex flex-col gap-2 text-sm text-[#3d3d3d]">
      <label htmlFor="reply-template">{label}</label>
      <div className="flex flex-wrap gap-2">
        {TAGS.map((t) => (
          <button
            key={t}
            type="button"
            className={`rounded-full border border-[#1a3060] px-3 py-1 text-xs text-[#1a3060] ${focusRing}`}
            onClick={() => insert(t)}
          >
            ＋{`{${t}}`}
          </button>
        ))}
      </div>
      <textarea
        id="reply-template"
        ref={ref}
        className={`min-h-36 w-full rounded-lg border border-gray-300 px-3 py-2 text-base ${focusRing}`}
        value={value}
        maxLength={2000}
        placeholder={"例:\n{お名前}様\n\n{イベント名}（{日にち}）へのお申し込みありがとうございます。\n集合場所: {場所}\n料金: {金額}（{支払い}）\n\nご不明な点は {問い合わせ先} までご連絡ください。"}
        onChange={(e) => onChange(e.target.value)}
      />
      <p className="text-xs text-gray-500">
        申込で聞く項目の名前を {"{"}と{"}"} で囲むと、その答えが入ります（例: {"{電話番号}"}）。メールは、申込の項目に「メールアドレス」があるときだけ、あなたの Gmail から送られます（送信の仕組みは準備中です）。
      </p>
      <p className="text-xs text-gray-500">
        {"{参加URL}"} には、オンラインの日程で設定した会議の URL（Google Meet・Zoom・Teams）が入ります（申し込んだ日程のもの）。オンラインでない日程では空になります。
      </p>
      {value.trim() && (
        <div className="rounded-lg bg-[#fafafa] p-3">
          <p className="pb-1 text-xs text-gray-500">
            {usesInput
              ? `プレビュー（${Object.keys(filled).map((k) => `{${k}}`).join("・")} は入力中の内容、ほかは見本の値です）`
              : "プレビュー（見本の値を入れています）"}
          </p>
          <p className="whitespace-pre-wrap text-sm">{fillReplyTemplate(value, previewValues)}</p>
        </div>
      )}
    </div>
  );
}
