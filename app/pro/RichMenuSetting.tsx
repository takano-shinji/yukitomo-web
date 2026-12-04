"use client";

import { useEffect, useState } from "react";
import { focusRing } from "@/app/shop/ui";
import { areaTarget, QUESTION_TEXT, RICH_MENU_HEIGHT, RICH_MENU_WIDTH, richMenuAreas, type RichMenuArea } from "@/lib/pro/richMenu";
import type { SnsKey } from "@/lib/pro/shared";
import { authedFetch } from "./session";
import { errorMessage } from "./types";

type Model = { accountId: string; accountName: string; hasShop: boolean; menuSns: { key: SnsKey; url: string }[] };

/**
 * 公式 LINE のリッチメニュー（段階1: 画像と行き先を渡し、プロが Lステップなどで貼る）。
 * 画像の区切りと下の表の位置は、同じ計算（lib/pro/richMenu.ts）から出している。
 */
export default function RichMenuSetting() {
  const [model, setModel] = useState<Model | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** 画像を読み直すための印 */
  const [stamp] = useState(() => Date.now());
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

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="flex flex-col gap-6 text-sm text-[#3d3d3d]">
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">公式 LINE のリッチメニュー</h2>
        <p>
          公式 LINE のトーク画面の下に出すメニューの画像と、ボタンごとの行き先です。Lステップなどのリッチメニューの設定で、画像を上げて、下の表の位置と行き先をそのまま入れてください。
        </p>
        <ul className="list-disc pl-5 text-xs text-gray-600">
          <li>{model.hasShop ? "販売アイテムを公開しているので、上の段は「スケジュール｜ショップ」の2つに分かれます。" : "販売アイテムを公開すると、上の段が「スケジュール｜ショップ」の2つに分かれます。"}</li>
          <li>
            {model.menuSns.length > 0
              ? "下の段の SNS は「ページ情報」で選んだものです。"
              : "「ページ情報」で SNS の URL を入れて「LINE のメニューに出す」を選ぶと、下の段に SNS が出ます。"}
          </li>
          <li>ページ情報や販売アイテムを変えたら、画像を作り直して貼り直してください。</li>
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <div className="relative w-full overflow-hidden rounded-lg border border-gray-200" style={{ aspectRatio: `${RICH_MENU_WIDTH} / ${RICH_MENU_HEIGHT}` }}>
          {imageFailed ? (
            <p className="p-4 text-sm text-red-700">画像を作れませんでした。少し待ってから、ページを読み込み直してください。</p>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl} alt="リッチメニューの画像の見本" className="h-full w-full" onError={() => setImageFailed(true)} />
          )}
        </div>
        {!imageFailed && (
          <a
            href={imageUrl}
            download={`richmenu-${model.accountId}.png`}
            className={`self-start rounded-lg bg-[#1a3060] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#13244a] ${focusRing}`}
          >
            画像をダウンロード（{RICH_MENU_WIDTH}×{RICH_MENU_HEIGHT}）
          </a>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="font-bold">ボタンの位置と行き先</h3>
        <p className="text-xs text-gray-600">位置は画像の左上を 0 とした px です（x・y が左上の角、幅・高さが大きさ）。</p>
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

      <section className="flex flex-col gap-1 rounded-lg bg-[#f0f4fa] p-4 text-xs">
        <p className="font-bold">「ご質問・ご相談」の設定</p>
        <p>
          このボタンは、押すとトークに「{QUESTION_TEXT}」と送られる設定（テキストを送る）にしてください。LINE 側の自動応答で、キーワード「{QUESTION_TEXT}」に案内の文を返すようにしておくと、お客さんが迷わず相談できます。
        </p>
      </section>
    </div>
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
