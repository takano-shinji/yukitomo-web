"use client";

import { useEffect, useState, type FormEvent } from "react";
import { btnPrimary, focusRing } from "@/app/shop/ui";
import type { ProFaq } from "@/lib/pro/shared";
import ReplyTemplateField from "./ReplyTemplateField";
import { authedFetch } from "./session";
import { errorMessage } from "./types";

const inputCls = `min-h-11 w-full rounded-lg border border-gray-300 px-3 text-base ${focusRing}`;
const labelCls = "flex flex-col gap-1 text-sm text-[#3d3d3d]";

type Page = {
  activityArea: string;
  career: string;
  greeting: string;
  videoUrl: string;
  lineUrl: string;
  faq: ProFaq[];
  defaultReplyTemplate: string;
};
const EMPTY: Page = { activityArea: "", career: "", greeting: "", videoUrl: "", lineUrl: "", faq: [], defaultReplyTemplate: "" };

/** 公開ページ（LP）に出すプロの情報。名前・写真・SNS は運営が pro_account に入れる */
export default function PageSetting() {
  const [page, setPage] = useState<Page>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    authedFetch("/api/pro/getPage").then(({ status, data }) => {
      if (status === 200) setPage({ ...EMPTY, ...(data as unknown as Page) });
      setLoaded(true);
    });
  }, []);

  function set<K extends keyof Page>(key: K, value: Page[K]) {
    setPage((p) => ({ ...p, [key]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    const { status, data } = await authedFetch("/api/pro/updPage", { method: "POST", body: JSON.stringify(page) });
    setSaving(false);
    if (status === 200) {
      setPage({ ...EMPTY, ...(data as unknown as Page) });
      setMessage({ ok: true, text: "保存しました。" });
    } else {
      setMessage({ ok: false, text: errorMessage(data) });
    }
  }

  if (!loaded) return <p className="text-sm text-gray-600">読み込んでいます…</p>;

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      <p className="text-sm text-gray-600">名前・プロフィール写真・SNS を変えたいときは、運営までご連絡ください。</p>
      <label className={labelCls}>
        活動エリア
        <input className={inputCls} value={page.activityArea} maxLength={255} placeholder="例: 北信エリア" onChange={(e) => set("activityArea", e.target.value)} />
      </label>
      <label className={labelCls}>
        経歴
        <textarea className={`${inputCls} min-h-24 py-2`} value={page.career} maxLength={2000} onChange={(e) => set("career", e.target.value)} />
      </label>
      <label className={labelCls}>
        あいさつ（私のレッスン）
        <textarea className={`${inputCls} min-h-32 py-2`} value={page.greeting} maxLength={2000} onChange={(e) => set("greeting", e.target.value)} />
      </label>
      <label className={labelCls}>
        レッスン動画の URL（YouTube の動画か再生リスト）
        <input className={inputCls} value={page.videoUrl} placeholder="https://www.youtube.com/…" onChange={(e) => set("videoUrl", e.target.value)} />
      </label>
      <label className={labelCls}>
        問い合わせ用の公式 LINE の URL
        <input className={inputCls} value={page.lineUrl} placeholder="https://lin.ee/…" onChange={(e) => set("lineUrl", e.target.value)} />
        <span className="text-xs text-gray-500">公開ページの「LINEで問い合わせ」ボタンの行き先になります。</span>
      </label>

      <fieldset className="flex flex-col gap-3 text-sm text-[#3d3d3d]">
        <legend className="mb-1">よくある質問（キャンセル規定など）</legend>
        {page.faq.map((f, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-lg border border-gray-200 p-3">
            <input className={inputCls} value={f.q} maxLength={100} placeholder="質問" onChange={(e) => set("faq", page.faq.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} />
            <textarea className={`${inputCls} min-h-20 py-2`} value={f.a} maxLength={1000} placeholder="答え" onChange={(e) => set("faq", page.faq.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} />
            <button type="button" className={`self-start text-xs text-red-700 underline ${focusRing}`} onClick={() => set("faq", page.faq.filter((_, j) => j !== i))}>
              この質問を削除
            </button>
          </div>
        ))}
        {page.faq.length < 20 && (
          <button type="button" className={`self-start rounded-full border border-[#1a3060] px-3 py-1 text-xs text-[#1a3060] ${focusRing}`} onClick={() => set("faq", [...page.faq, { q: "", a: "" }])}>
            ＋ 質問を足す
          </button>
        )}
      </fieldset>

      <ReplyTemplateField
        label="共通の返信メールの文面（レッスンにつないでいないイベント用・任意）"
        value={page.defaultReplyTemplate}
        onChange={(v) => set("defaultReplyTemplate", v)}
      />

      {message && (
        <p role="status" className={`text-sm ${message.ok ? "text-green-700" : "text-red-700"}`}>
          {message.text}
        </p>
      )}
      <button type="submit" disabled={saving} className={btnPrimary}>
        {saving ? "保存中…" : "保存する"}
      </button>
    </form>
  );
}
