"use client";

import { useEffect, useState } from "react";
import { focusRing } from "@/app/shop/ui";
import { areaTarget, MAX_QUESTION_KEYWORD, RICH_MENU_HEIGHT, RICH_MENU_ITEMS, RICH_MENU_WIDTH, richMenuAreas, type RichMenuArea, type RichMenuItemKey } from "@/lib/pro/richMenu";
import { MAX_MENU_SNS, type SnsKey } from "@/lib/pro/shared";
import { authedFetch } from "./session";
import { errorMessage } from "./types";
import LineNotConnected from "./LineNotConnected";

type Mode = "yukitomo" | "original";
type Model = {
  accountId: string;
  accountName: string;
  hasShop: boolean;
  menuSns: { key: SnsKey; url: string }[];
  snsOptions: { key: SnsKey; label: string }[];
  mode: Mode;
  hidden: RichMenuItemKey[];
  connected: boolean;
  appliedAt: string | null;
  lastError: string | null;
  questionKeyword: string;
  questionHasReply: boolean;
};
type Change = { mode?: Mode; hidden?: RichMenuItemKey[]; menuSns?: SnsKey[]; questionKeyword?: string };

/**
 * 公式 LINE のリッチメニュー。
 * - 雪とも公式 LINE リッチメニュー: 雪ともの内容から作り、公式 LINE に自動で設定する（lib/pro/lineRichMenu.ts）
 * - オリジナルリッチメニュー: LINE の管理画面で作ったものを使う（雪ともは設定しない）
 * 画像の区切り・下の表の位置・LINE に送る押せる場所は、同じ計算（lib/pro/richMenu.ts）から出している。
 * 公式 LINE とつないでいないときは見るだけ（設定はグレー）。画像のダウンロードと位置の表は、自分で貼る人のために使えるまま。
 */
export default function RichMenuSetting({ onGoConnect }: { onGoConnect?: () => void }) {
  const [model, setModel] = useState<Model | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  /** 画像を読み直すための印 */
  const [stamp, setStamp] = useState(() => Date.now());
  const [imageFailed, setImageFailed] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    authedFetch("/api/pro/getRichMenu").then(({ status, data }) => {
      if (status === 200) setModel(data as unknown as Model);
      else setError(errorMessage(data));
    });
  }, []);

  if (error) return <p className="text-sm text-red-700">{error}</p>;
  if (!model) return <p className="text-sm text-gray-600">読み込んでいます…</p>;

  const publicPageUrl = `${window.location.origin}/pros/${model.accountId}`;
  const areas = richMenuAreas(model);
  const imageUrl = `/api/pro-rich-menu?v=${stamp}`;
  const official = model.mode === "yukitomo";
  const locked = !model.connected;
  const lockedCls = locked ? "opacity-50" : "";

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
    } catch {
      setCopied(null);
    }
  }

  async function send(action: "updRichMenu" | "applyRichMenu", change: Change, okText: string) {
    setBusy(true);
    setMessage(null);
    const { status, data } = await authedFetch(`/api/pro/${action}`, { method: "POST", body: JSON.stringify(change) });
    setBusy(false);
    if (status !== 200) {
      setMessage({ ok: false, text: errorMessage(data) });
      return;
    }
    const next = data as unknown as Model & { sync?: { ok: boolean; errorCode?: string } };
    setModel(next);
    setStamp((s) => s + 1);
    setImageFailed(false);
    const sync = next.sync;
    if (sync && !sync.ok && next.connected) setMessage({ ok: false, text: `保存しましたが、LINE には反映できませんでした。${errorMessage({ errorCode: sync.errorCode })}` });
    else setMessage({ ok: true, text: okText });
  }

  function chooseMode(mode: Mode) {
    if (!model || mode === model.mode) return;
    if (
      mode === "yukitomo" &&
      !window.confirm("公式 LINE のメニューを、雪とも公式 LINE リッチメニューに切り替えます。お客さんのトーク画面のメニューがすぐに変わります。よろしいですか？（オリジナルのメニューは消えません。いつでも戻せます）")
    )
      return;
    void send("updRichMenu", { mode }, mode === "yukitomo" ? "雪とも公式 LINE リッチメニューに切り替えました。" : "オリジナルリッチメニューに戻しました。");
  }

  function toggleItem(key: RichMenuItemKey, on: boolean) {
    if (!model) return;
    const hidden = on ? model.hidden.filter((k) => k !== key) : [...model.hidden, key];
    void send("updRichMenu", { hidden }, official ? "LINE のメニューに反映しました。" : "保存しました。");
  }

  function toggleSns(key: SnsKey, on: boolean) {
    if (!model) return;
    const current = model.menuSns.map((s) => s.key);
    const menuSns = on ? [...current, key] : current.filter((k) => k !== key);
    void send("updRichMenu", { menuSns }, official ? "LINE のメニューに反映しました。" : "保存しました。");
  }

  const snsOn = new Set(model.menuSns.map((s) => s.key));

  return (
    <div className="flex flex-col gap-6 text-sm text-[#3d3d3d]">
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">公式 LINE のリッチメニュー</h2>
        <p>公式 LINE のトーク画面の下に出すメニューです。雪ともに入れている内容から作ります。</p>
        {locked && <LineNotConnected onGoConnect={onGoConnect} note="下の画像のダウンロードと、ボタンの位置の表は、つながなくても使えます。" />}
      </section>

      {/* 使うメニュー */}
      <section className={`flex flex-col gap-3 rounded-lg border border-gray-200 p-4 ${lockedCls}`}>
        <h3 className="font-bold">使うメニュー</h3>
        <fieldset className="flex flex-col gap-2" disabled={busy || locked}>
          <legend className="sr-only">使うメニュー</legend>
          <label className="flex cursor-pointer items-start gap-2">
            <input type="radio" name="richMenuMode" className="mt-1" checked={official} onChange={() => chooseMode("yukitomo")} />
            <span>
              <span className="font-bold">雪とも公式 LINE リッチメニュー</span>
              <span className="block text-xs text-gray-600">雪ともの内容で作り、公式 LINE に自動で設定します。ページ情報や販売アイテムを変えると、メニューも作り直します。</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-2">
            <input type="radio" name="richMenuMode" className="mt-1" checked={!official} onChange={() => chooseMode("original")} />
            <span>
              <span className="font-bold">オリジナルリッチメニュー</span>
              <span className="block text-xs text-gray-600">LINE Official Account Manager で作ったメニューを使います（雪ともは設定しません）。</span>
            </span>
          </label>
        </fieldset>
        {model.connected && official && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="text-gray-600">最後に反映: {model.appliedAt ?? "まだ"}</span>
            <button
              type="button"
              disabled={busy}
              className={`rounded-full border border-[#1a3060] px-3 py-1 text-[#1a3060] disabled:opacity-50 ${focusRing}`}
              onClick={() => void send("applyRichMenu", {}, "LINE のメニューに反映しました。")}
            >
              今すぐ反映
            </button>
          </div>
        )}
        {model.connected && official && model.lastError && !message && (
          <p className="text-xs text-red-700">前回は LINE に反映できませんでした。{errorMessage({ errorCode: model.lastError })}</p>
        )}
        {busy && <p className="text-xs text-gray-600">LINE に反映しています…</p>}
        {message && (
          <p role="status" className={`text-xs ${message.ok ? "text-green-700" : "text-red-700"}`}>
            {message.text}
          </p>
        )}
        <p className="text-xs text-gray-500">
          雪とも公式にしても、オリジナルのメニューは消えずに後ろに隠れるだけです。「オリジナル」に戻すと、LINE が自動でオリジナルのメニューに戻します。
          以前ほかのツールで「人ごとのメニュー」を設定していた人には、そちらが優先して出ます。
        </p>
      </section>

      {/* 表示する項目 */}
      <fieldset disabled={locked} className={`flex flex-col gap-3 rounded-lg border border-gray-200 p-4 ${lockedCls}`}>
        <h3 className="font-bold">表示する項目</h3>
        <p className="text-xs text-gray-600">オフにした項目はメニューから外し、残った項目で詰めて並べます。</p>
        <ul className="flex flex-col divide-y divide-gray-100">
          {RICH_MENU_ITEMS.map((it) => {
            const noShop = it.key === "shop" && !model.hasShop;
            return (
              <SwitchRow
                key={it.key}
                label={it.label}
                note={noShop ? "販売アイテムを公開すると出せます" : undefined}
                on={!model.hidden.includes(it.key) && !noShop}
                disabled={busy || locked || noShop}
                onChange={(on) => toggleItem(it.key, on)}
              />
            );
          })}
          {model.snsOptions.map((s) => {
            const full = !snsOn.has(s.key) && snsOn.size >= MAX_MENU_SNS;
            return (
              <SwitchRow
                key={s.key}
                label={s.label}
                note={full ? `SNS は ${MAX_MENU_SNS} つまでです` : undefined}
                on={snsOn.has(s.key)}
                disabled={busy || locked || full}
                onChange={(on) => toggleSns(s.key, on)}
              />
            );
          })}
        </ul>
        {model.snsOptions.length === 0 && <p className="text-xs text-gray-600">「ページ情報」で SNS の URL を入れると、ここで SNS も選べます（{MAX_MENU_SNS} つまで）。</p>}
      </fieldset>

      {/* 見本 */}
      <section className="flex flex-col gap-3">
        <h3 className="font-bold">メニューの見本</h3>
        {areas.length === 0 ? (
          <p className="rounded bg-gray-50 p-4 text-sm text-gray-600">表示する項目がありません。{official && "雪とも公式のときは、LINE にメニューを出しません。"}</p>
        ) : (
          <>
            <div className="relative w-full overflow-hidden rounded-lg border border-gray-200" style={{ aspectRatio: `${RICH_MENU_WIDTH} / ${RICH_MENU_HEIGHT}` }}>
              {imageFailed ? (
                <p className="p-4 text-sm text-red-700">画像を作れませんでした。少し待ってから、ページを読み込み直してください。</p>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imageUrl} alt="リッチメニューの画像の見本" className="h-full w-full" onError={() => setImageFailed(true)} />
              )}
            </div>
            {!official && !imageFailed && (
              <a
                href={imageUrl}
                download={`richmenu-${model.accountId}.png`}
                className={`self-start rounded-lg bg-[#1a3060] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#13244a] ${focusRing}`}
              >
                画像をダウンロード（{RICH_MENU_WIDTH}×{RICH_MENU_HEIGHT}）
              </a>
            )}
          </>
        )}
      </section>

      {/* オリジナルで、雪ともの画像を自分で貼るとき */}
      {!official && areas.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="font-bold">自分で貼るときのボタンの位置と行き先</h3>
          <p className="text-xs text-gray-600">
            オリジナルリッチメニューで雪ともの画像を使うときは、画像を上げて、下の表の位置と行き先をそのまま入れてください。位置は画像の左上を 0 とした px です（x・y が左上の角、幅・高さが大きさ）。
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-xs text-gray-500">
                  <th className="py-2 pr-3">ボタン</th>
                  <th className="py-2 pr-3">x</th>
                  <th className="py-2 pr-3">y</th>
                  <th className="py-2 pr-3">幅</th>
                  <th className="py-2 pr-3">高さ</th>
                  <th className="py-2 pr-3">押したとき</th>
                </tr>
              </thead>
              <tbody>
                {areas.map((a) => (
                  <AreaRow key={a.key} a={a} target={areaTarget(a, publicPageUrl)} copied={copied === a.key} onCopy={(t) => copy(a.key, t)} />
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!model.hidden.includes("question") && (
        <QuestionSetting
          key={model.questionKeyword}
          official={official}
          keyword={model.questionKeyword}
          hasReply={model.questionHasReply}
          busy={busy}
          locked={locked}
          onSave={(questionKeyword) => void send("updRichMenu", { questionKeyword }, official ? "保存して、LINE のメニューに反映しました。" : "保存しました。")}
        />
      )}
    </div>
  );
}

/** 「ご質問・ご相談」のボタンで送るキーワード（返す文は「自動メッセージ」で決める） */
function QuestionSetting({
  official,
  keyword: saved,
  hasReply,
  busy,
  locked,
  onSave,
}: {
  official: boolean;
  keyword: string;
  hasReply: boolean;
  busy: boolean;
  locked: boolean;
  onSave: (keyword: string) => void;
}) {
  const [keyword, setKeyword] = useState(saved);
  const kw = keyword.trim() || saved;
  return (
    <fieldset disabled={locked} className={`flex flex-col gap-3 rounded-lg border border-gray-200 p-4 ${locked ? "opacity-50" : ""}`}>
      <h3 className="font-bold">「ご質問・ご相談」のボタン</h3>
      <p className="text-xs text-gray-600">
        {official
          ? `押すとキーボードが開き、打つ欄に「${kw}」が入っています。お客さんがそのうしろに質問を書いて送ります。`
          : `オリジナルのメニューでは、このボタンを「テキストを送る」にして「${kw}」を送る設定にしてください。`}
        返す文は「自動メッセージ」のキーワード自動メッセージで決めます。
      </p>
      <label className="flex flex-col gap-1">
        キーワード
        <input
          className={`min-h-11 rounded-lg border border-gray-300 px-3 ${focusRing}`}
          value={keyword}
          maxLength={MAX_QUESTION_KEYWORD}
          onChange={(e) => setKeyword(e.target.value.replace(/[\r\n]/g, ""))}
        />
      </label>
      {!hasReply && (
        <p className="rounded bg-amber-50 p-2 text-xs">
          「{saved}」に返すキーワード自動メッセージがありません。「公式 LINE 連携 → 自動メッセージ」で作ってください。
        </p>
      )}
      <button
        type="button"
        disabled={busy || !keyword.trim() || keyword.trim() === saved}
        className={`self-start rounded-lg bg-[#1a3060] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40 ${focusRing}`}
        onClick={() => onSave(keyword.trim())}
      >
        保存
      </button>
    </fieldset>
  );
}

function SwitchRow({ label, note, on, disabled, onChange }: { label: string; note?: string; on: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <span>
        {label}
        {note && <span className="ml-2 text-xs text-gray-500">{note}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40 ${on ? "bg-[#06C755]" : "bg-gray-300"} ${focusRing}`}
      >
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[1.375rem]" : "left-0.5"}`} />
      </button>
    </li>
  );
}

function AreaRow({ a, target, copied, onCopy }: { a: RichMenuArea; target: string; copied: boolean; onCopy: (t: string) => void }) {
  const isText = a.action.type === "message";
  return (
    <tr className="border-b border-gray-100 align-top">
      <td className="py-2 pr-3 font-bold">{a.title}</td>
      <td className="py-2 pr-3 tabular-nums">{a.x}</td>
      <td className="py-2 pr-3 tabular-nums">{a.y}</td>
      <td className="py-2 pr-3 tabular-nums">{a.w}</td>
      <td className="py-2 pr-3 tabular-nums">{a.h}</td>
      <td className="py-2 pr-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-gray-500">{isText ? "テキストを送る" : "リンク"}</span>
          <code className="break-all rounded bg-gray-100 px-1.5 py-0.5 text-xs">{target}</code>
          <button type="button" className={`rounded-full border border-[#1a3060] px-2.5 py-0.5 text-xs text-[#1a3060] ${focusRing}`} onClick={() => onCopy(target)}>
            {copied ? "コピーしました" : "コピー"}
          </button>
        </div>
      </td>
    </tr>
  );
}
