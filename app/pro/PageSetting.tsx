"use client";

import { useEffect, useState, type FormEvent } from "react";
import { btnPrimary, focusRing } from "@/app/shop/ui";
import { DEFAULT_SECTION_ORDER, isProduct, MAX_MENU_SNS, SNS_LIST, type ProFaq, type ProLesson, type ProSection, type SnsKey, type SnsUrls } from "@/lib/pro/shared";
import { PhotoField } from "./ImageField";
import ReplyTemplateField from "./ReplyTemplateField";
import SectionOrder from "./SectionOrder";
import { authedFetch } from "./session";
import { errorMessage } from "./types";

const inputCls = `min-h-11 w-full rounded-lg border border-gray-300 px-3 text-base ${focusRing}`;
const labelCls = "flex flex-col gap-1 text-sm text-[#3d3d3d]";

type Page = {
  /** 顔写真 */
  thumbnailUrl: string;
  /** トップ画像（横長） */
  heroUrl: string;
  activityArea: string;
  career: string;
  greeting: string;
  videoUrl: string;
  lineUrl: string;
  faq: ProFaq[];
  defaultReplyTemplate: string;
  /** 公開ページの並び順 */
  sectionOrder: ProSection[];
  /** SNS の URL（空なら出さない） */
  sns: SnsUrls;
  /** 公式 LINE のリッチメニューに出す SNS（2つまで） */
  menuSns: SnsKey[];
};
const EMPTY_SNS = Object.fromEntries(SNS_LIST.map((x) => [x.key, ""])) as SnsUrls;
const EMPTY: Page = {
  thumbnailUrl: "",
  heroUrl: "",
  activityArea: "",
  career: "",
  greeting: "",
  videoUrl: "",
  lineUrl: "",
  faq: [],
  defaultReplyTemplate: "",
  sectionOrder: DEFAULT_SECTION_ORDER,
  sns: EMPTY_SNS,
  menuSns: [],
};

/** 公開ページ（LP）に出すプロの情報。名前は運営が pro_account に入れる */
export default function PageSetting() {
  const [page, setPage] = useState<Page>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  /** 保存済みの公式 LINE の URL（空にしたときの確認用） */
  const [savedLineUrl, setSavedLineUrl] = useState("");

  useEffect(() => {
    authedFetch("/api/pro/getPage").then(({ status, data }) => {
      if (status === 200) {
        setPage({ ...EMPTY, ...(data as unknown as Page) });
        setSavedLineUrl(String(data.lineUrl ?? ""));
      }
      setLoaded(true);
    });
  }, []);

  function set<K extends keyof Page>(key: K, value: Page[K]) {
    setPage((p) => ({ ...p, [key]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    // 公式 LINE の URL を空にするとき、LINE で問い合わせを受けているレッスンがあれば知らせる
    if (!page.lineUrl.trim() && savedLineUrl.trim()) {
      const { status, data } = await authedFetch("/api/pro/getLessonList");
      const lineLessons =
        status === 200 ? ((data.lessonList as ProLesson[]) ?? []).filter((l) => !isProduct(l) && (l.acceptMode === "line" || l.acceptMode === "both")) : [];
      if (
        lineLessons.length > 0 &&
        !window.confirm(
          `LINE で問い合わせを受けているレッスンがあります（${lineLessons.map((l) => `「${l.title}」`).join("")}）。\n` +
            "公式 LINE の URL を空にすると、公開ページの「LINE で問い合わせる」ボタンが消え、代わりに「スケジュールを見る」が出ます。よろしいですか？",
        )
      ) {
        return;
      }
    }
    setSaving(true);
    setMessage(null);
    const { status, data } = await authedFetch("/api/pro/updPage", { method: "POST", body: JSON.stringify(page) });
    setSaving(false);
    if (status === 200) {
      setPage({ ...EMPTY, ...(data as unknown as Page) });
      setSavedLineUrl(String((data as Record<string, unknown>).lineUrl ?? ""));
      setMessage({ ok: true, text: "保存しました。" });
    } else {
      setMessage({ ok: false, text: errorMessage(data) });
    }
  }

  if (!loaded) return <p className="text-sm text-gray-600">読み込んでいます…</p>;

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      <p className="text-sm text-gray-600">名前を変えたいときは、運営までご連絡ください。写真は選んだあと「保存する」を押すと公開ページに出ます。</p>
      <PhotoField
        id="pro-hero"
        label="トップ画像"
        hint="公開ページの一番上に横いっぱいに出ます。横長の写真（横 1600px くらい）がおすすめです。上下は少し切れることがあります。"
        shape="wide"
        value={page.heroUrl}
        onChange={(v) => set("heroUrl", v)}
      />
      <PhotoField
        id="pro-face"
        label="顔写真"
        hint="公開ページで丸く切り抜いて出します。顔が真ん中にある、正方形に近い写真がおすすめです。"
        shape="round"
        value={page.thumbnailUrl}
        onChange={(v) => set("thumbnailUrl", v)}
      />
      <SectionOrder value={page.sectionOrder} onChange={(v) => set("sectionOrder", v)} />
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

      <SnsFields
        sns={page.sns}
        menuSns={page.menuSns}
        onChange={(sns, menuSns) => setPage((p) => ({ ...p, sns, menuSns }))}
      />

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

/** SNS の URL と、公式 LINE のリッチメニューに出す SNS（2つまで）を選ぶ */
function SnsFields({ sns, menuSns, onChange }: { sns: SnsUrls; menuSns: SnsKey[]; onChange: (sns: SnsUrls, menuSns: SnsKey[]) => void }) {
  return (
    <fieldset className="flex flex-col gap-3 text-sm text-[#3d3d3d]">
      <legend className="mb-1">SNS（自分のアカウントの URL）</legend>
      <p className="text-xs text-gray-500">
        入れた SNS は公開ページに出ます。「LINE のメニューに出す」にチェックしたもの（{MAX_MENU_SNS}つまで）は、公式 LINE のリッチメニューの下の段になります。
      </p>
      {SNS_LIST.map((x) => {
        const url = sns[x.key];
        const checked = menuSns.includes(x.key);
        const full = !checked && menuSns.length >= MAX_MENU_SNS;
        return (
          <div key={x.key} className="flex flex-col gap-1">
            <label className="flex flex-col gap-1">
              {x.label}
              <input
                className={inputCls}
                value={url}
                inputMode="url"
                maxLength={300}
                placeholder={x.placeholder}
                onChange={(e) => {
                  const v = e.target.value;
                  // URL を空にしたら、メニューからも外す
                  onChange({ ...sns, [x.key]: v }, v.trim() ? menuSns : menuSns.filter((k) => k !== x.key));
                }}
              />
            </label>
            <label className={`inline-flex items-center gap-2 self-start text-xs ${!url.trim() || full ? "text-gray-400" : ""}`}>
              <input
                type="checkbox"
                checked={checked}
                disabled={!checked && (!url.trim() || full)}
                onChange={(e) => onChange(sns, e.target.checked ? [...menuSns, x.key] : menuSns.filter((k) => k !== x.key))}
              />
              LINE のメニューに出す
            </label>
          </div>
        );
      })}
    </fieldset>
  );
}
