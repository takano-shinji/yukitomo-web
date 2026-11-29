"use client";

import { useEffect, useState, type FormEvent } from "react";
import { focusRing, linkBtnPrimary } from "@/app/shop/ui";
import { authedFetch } from "./session";
import { errorMessage } from "./types";

const RECEIVER_URL = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

/**
 * ひな形のスプレッドシート（受け取り口のコード入り）を「コピー」する URL。
 * 例: https://docs.google.com/spreadsheets/d/<ひな形のID>/copy
 */
const TEMPLATE_COPY_URL = process.env.NEXT_PUBLIC_PRO_RECEIVER_TEMPLATE_URL ?? "";

/**
 * 受け取り口（プロ本人の Google スプレッドシートに付けた Apps Script）の設定。
 * シートのメニュー「雪とも → 雪ともにつなぐ」から開かれたときは、?receiver= に URL が付いてくる。
 */
export default function ReceiverSetting({ incoming }: { incoming?: string }) {
  const [url, setUrl] = useState("");
  const [saved, setSaved] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    authedFetch("/api/pro/getSetting").then(({ status, data }) => {
      const current = status === 200 ? String(data.receiverUrl ?? "") : "";
      setSaved(current);
      if (incoming && RECEIVER_URL.test(incoming) && incoming !== current) {
        setUrl(incoming);
        setMessage({ ok: true, text: "シートから受け取り口の URL が届きました。「保存」を押すと設定が終わります。" });
      } else {
        setUrl(current);
      }
    });
  }, [incoming]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    const { status, data } = await authedFetch("/api/pro/updReceiverUrl", {
      method: "POST",
      body: JSON.stringify({ receiverUrl: url.trim() }),
    });
    if (status === 200) {
      const v = String(data.receiverUrl ?? "");
      setSaved(v);
      setUrl(v);
      setMessage({ ok: true, text: v ? "保存しました。公開ページから申し込めるようになりました。" : "受け取り口を外しました。" });
      try {
        // 届いた URL をアドレス欄から消す
        window.history.replaceState(null, "", window.location.pathname);
      } catch {
        // 消せなくても困らない
      }
    } else {
      setMessage({ ok: false, text: errorMessage(data) });
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-xl border border-gray-200 p-4 flex flex-col gap-3">
        <h2 className="text-lg font-bold text-[#3d3d3d]">受け取り口（申込の届け先）</h2>
        <p className="text-sm text-gray-600">
          申込は、ここに設定したあなたの Google スプレッドシートにだけ届きます。雪ともは申込の内容を受け取りません。
        </p>
        <p className={`text-sm font-bold ${saved ? "text-green-700" : "text-gray-500"}`}>{saved ? "設定済み" : "まだ設定されていません"}</p>
        <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
          <input
            className={`min-h-11 flex-1 rounded-lg border border-gray-300 px-3 text-base ${focusRing}`}
            value={url}
            placeholder="https://script.google.com/macros/s/…/exec"
            onChange={(e) => setUrl(e.target.value)}
            aria-label="受け取り口の URL"
          />
          <button type="submit" disabled={url.trim() === saved} className={`min-h-11 rounded-lg bg-[#1a3060] px-4 text-sm font-bold text-white disabled:bg-gray-300 ${focusRing}`}>
            保存
          </button>
        </form>
        {message && <p className={`text-sm ${message.ok ? "text-green-700" : "text-red-700"}`}>{message.text}</p>}
      </section>

      <section className="rounded-xl border border-gray-200 p-4 flex flex-col gap-4">
        <h2 className="text-lg font-bold text-[#3d3d3d]">はじめての設定（最初の1回だけ）</h2>
        <ol className="flex flex-col gap-4 text-sm text-[#3d3d3d]">
          <li className="flex flex-col gap-2">
            <p>
              <span className="font-bold">1. ひな形をコピーする</span>
              <br />
              ボタンを押すと Google の画面が開きます。「コピーを作成」を押すと、受け取り口の入ったスプレッドシートが、あなたの Google ドライブにできます。
            </p>
            {TEMPLATE_COPY_URL ? (
              <a href={TEMPLATE_COPY_URL} target="_blank" rel="noopener noreferrer" className={`${linkBtnPrimary} self-start`}>
                ひな形をコピーする
              </a>
            ) : (
              <p className="text-xs text-gray-500">（ひな形を準備中です。運営にお問い合わせください）</p>
            )}
          </li>
          <li>
            <span className="font-bold">2. 公開（デプロイ）する</span>
            <br />
            コピーしたシートで「拡張機能」→「Apps Script」→ 右上の「デプロイ」→「新しいデプロイ」。歯車から種類「ウェブアプリ」を選び、
            「次のユーザーとして実行：自分」「アクセスできるユーザー：全員」にして「デプロイ」。許可を求められたら、自分のアカウントで許可します。
          </li>
          <li>
            <span className="font-bold">3. 雪ともにつなぐ</span>
            <br />
            デプロイが終わった画面の「ウェブアプリ」の URL を押すと、「雪とも 受け取り口」のページが開きます。「雪ともの管理画面を開く」を押すとこの画面が開いて URL が入るので、「保存」を押せば完了です。
            <span className="block pt-1 text-xs text-gray-500">
              「ファイルを開くことができません」と出るときは、Google アカウントに複数ログインしているためです。URL をコピーして、シークレットウィンドウ（ログインしていない画面）で開いてください。
              スプレッドシートのメニュー「雪とも」→「雪ともにつなぐ」からも開けます。どちらも難しいときは、URL を上の欄に貼り付けて保存しても大丈夫です。
            </span>
          </li>
        </ol>
      </section>
    </div>
  );
}
