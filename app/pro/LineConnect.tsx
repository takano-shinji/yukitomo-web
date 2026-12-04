"use client";

import { useEffect, useState, type FormEvent } from "react";
import { btnPrimary, focusRing } from "@/app/shop/ui";
import { authedFetch } from "./session";
import { errorMessage } from "./types";

const inputCls = `min-h-11 w-full rounded-lg border border-gray-300 px-3 font-mono text-sm ${focusRing}`;

type Liff = { liffId: string | null; liffEndpointPath: string };
type Status =
  | ({ connected: false; ready: boolean } & Liff)
  | ({
      connected: true;
      ready: boolean;
      botName: string;
      basicId: string;
      webhookPath: string;
      connectedAt: string;
      lastWebhookAt: string | null;
      friendCount: number;
      blockedCount: number;
    } & Liff);

/**
 * 公式 LINE 連携（段階1: つなぐ）。プロ本人が LINE Developers で発行した鍵を貼る。
 * 貼った鍵は暗号化して保存し、二度と画面には出さない。
 */
export default function LineConnect({ onConnectedChange }: { onConnectedChange?: (connected: boolean) => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [secret, setSecret] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    authedFetch("/api/pro/getLine").then(({ status: s, data }) => {
      if (s === 200) setStatus(data as unknown as Status);
      else setMessage({ ok: false, text: errorMessage(data) });
    });
  }, []);

  // サイドバーのグレー（つないでいないとき）を、つないだ・外したときにすぐ切り替える
  const connected = status?.connected;
  useEffect(() => {
    if (connected !== undefined) onConnectedChange?.(connected);
  }, [connected, onConnectedChange]);

  async function connect(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const { status: s, data } = await authedFetch("/api/pro/connectLine", { method: "POST", body: JSON.stringify({ channelSecret: secret, accessToken: token }) });
    setBusy(false);
    if (s === 200) {
      setStatus(data as unknown as Status);
      // 貼った鍵は画面からも消す
      setSecret("");
      setToken("");
      setEditing(false);
      setMessage({ ok: true, text: "つなぎました。下の「受け口の URL」を LINE Developers に登録してください。" });
    } else {
      setMessage({ ok: false, text: errorMessage(data) });
    }
  }

  async function disconnect() {
    if (!window.confirm("公式 LINE とのつなぎを外します。預かっている鍵を消し、友だち追加・ブロックの記録が止まります。よろしいですか？")) return;
    setBusy(true);
    const { status: s, data } = await authedFetch("/api/pro/disconnectLine", { method: "POST", body: "{}" });
    setBusy(false);
    if (s === 200) {
      setStatus(data as unknown as Status);
      setMessage({ ok: true, text: "つなぎを外しました。LINE Developers 側の Webhook も「オフ」にしてください。" });
    } else {
      setMessage({ ok: false, text: errorMessage(data) });
    }
  }

  if (!status) return message ? <p className="text-sm text-red-700">{message.text}</p> : <p className="text-sm text-gray-600">読み込んでいます…</p>;

  const webhookUrl = status.connected ? `${window.location.origin}${status.webhookPath}` : "";
  // 画面（スクリーンショット）には、うしろの英数字を4文字だけ出して伏せる。コピーは本物をまるごと
  const maskedWebhookUrl = status.connected ? webhookUrl.replace(/\/([0-9a-f]{4})[0-9a-f]+$/, "/$1••••••••") : "";

  return (
    <div className="flex flex-col gap-6 text-sm text-[#3d3d3d]">
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">公式 LINE とつなぐ</h2>
        <p>
          公式 LINE と雪ともをつなぐと、友だち追加・ブロックが雪ともに記録されます。これから、流入経路ごとの自動メッセージや全体配信をここで使えるようにしていきます。
        </p>
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed">
          <p className="font-bold">つなぐ前に確認してください</p>
          <ul className="list-disc pl-5">
            <li>Lステップ・エルメなど、Webhook を使うほかのツールとは同時に使えません（Webhook の URL は1つしか登録できないため）。つなぐと、それらのツールは動かなくなります。</li>
            <li>ほかのツールに入っている友だちの情報などは、雪ともには引き継げません。必要なものは先に保存してください。</li>
            <li>つなぐ前から友だちだった人は、その人が友だち追加し直すかブロックするまで、雪ともの一覧には出ません。</li>
          </ul>
        </div>
      </section>

      {status.connected && !editing ? (
        <section className="flex flex-col gap-3 rounded-lg border border-gray-200 p-4">
          <p className="font-bold text-green-700">つながっています</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-gray-500">公式 LINE</dt>
            <dd>
              {status.botName || "（名前なし）"} {status.basicId && <span className="text-gray-500">{status.basicId}</span>}
            </dd>
            <dt className="text-gray-500">つないだ日時</dt>
            <dd>{status.connectedAt}</dd>
            <dt className="text-gray-500">最後に届いた日時</dt>
            <dd>{status.lastWebhookAt ?? "まだ届いていません（受け口の URL の登録と「検証」をしてください）"}</dd>
            <dt className="text-gray-500">記録した友だち</dt>
            <dd>
              {status.friendCount}人（ブロック中 {status.blockedCount}人）
            </dd>
          </dl>
          <div className="flex flex-col gap-1">
            <p className="font-bold">受け口の URL（Webhook URL）</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="break-all rounded bg-gray-100 px-2 py-1 text-xs">{maskedWebhookUrl}</code>
              <button
                type="button"
                className={`rounded-full border border-[#1a3060] px-2.5 py-0.5 text-xs text-[#1a3060] ${focusRing}`}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(webhookUrl);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  } catch {
                    setCopied(false);
                  }
                }}
              >
                {copied ? "コピーしました" : "コピー"}
              </button>
            </div>
            <p className="text-xs text-gray-500">うしろの部分は伏せて表示しています。「コピー」を押すと、URL をまるごとコピーします。この URL は人に教えないでください。</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={busy} className={`rounded-lg border border-[#1a3060] px-4 py-2 text-sm font-bold text-[#1a3060] ${focusRing}`} onClick={() => setEditing(true)}>
              鍵を貼り直す
            </button>
            <button type="button" disabled={busy} className={`rounded-lg border border-red-300 px-4 py-2 text-sm font-bold text-red-700 ${focusRing}`} onClick={disconnect}>
              つなぎを外す
            </button>
          </div>
        </section>
      ) : (
        <form onSubmit={connect} className="flex flex-col gap-4 rounded-lg border border-gray-200 p-4" noValidate>
          {!status.ready && <p className="text-red-700">いまは LINE とつなげません（雪ともの設定がまだです）。運営までご連絡ください。</p>}
          <label className="flex flex-col gap-1">
            チャネルシークレット
            <input className={inputCls} value={secret} autoComplete="off" spellCheck={false} placeholder="英数字32文字" onChange={(e) => setSecret(e.target.value)} />
            <span className="text-xs text-gray-500">LINE Developers → チャネル → 「チャネル基本設定」にあります。</span>
          </label>
          <label className="flex flex-col gap-1">
            チャネルアクセストークン（長期）
            <textarea className={`${inputCls} min-h-24 py-2`} value={token} autoComplete="off" spellCheck={false} onChange={(e) => setToken(e.target.value)} />
            <span className="text-xs text-gray-500">LINE Developers → チャネル → 「Messaging API設定」のいちばん下で発行します。</span>
          </label>
          <p className="text-xs text-gray-500">貼った鍵は暗号化して保存し、この画面にはもう表示しません。</p>
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={busy || !status.ready || !secret.trim() || !token.trim()} className={btnPrimary}>
              {busy ? "確認しています…" : "つなぐ"}
            </button>
            {status.connected && (
              <button type="button" className={`text-sm underline ${focusRing}`} onClick={() => setEditing(false)}>
                やめる
              </button>
            )}
          </div>
        </form>
      )}

      {message && (
        <p role="status" className={`text-sm ${message.ok ? "text-green-700" : "text-red-700"}`}>
          {message.text}
        </p>
      )}

      {status.connected && !editing && (
        <LiffSetting
          key={status.liffId ?? ""}
          saved={status.liffId}
          endpointUrl={`${window.location.origin}${status.liffEndpointPath}`}
          onSaved={(next) => setStatus(next)}
        />
      )}

      <section className="flex flex-col gap-2 rounded-lg bg-[#f0f4fa] p-4 text-xs leading-relaxed">
        <p className="font-bold">つなぐ手順</p>
        <ol className="list-decimal pl-5">
          <li>LINE Official Account Manager の「設定 → Messaging API」で「Messaging API を利用する」を押し、プロバイダーを選びます。</li>
          <li>LINE Developers にログインし、その公式 LINE のチャネルを開きます。</li>
          <li>「チャネル基本設定」のチャネルシークレットと、「Messaging API設定」で発行したチャネルアクセストークン（長期）を、上に貼って「つなぐ」を押します。</li>
          <li>表示された「受け口の URL」を、「Messaging API設定 → Webhook URL」に貼って「検証」を押し、「Webhook の利用」をオンにします。</li>
          <li>「最後に届いた日時」に日時が出れば、つながっています。</li>
        </ol>
        <p>
          流入経路（LINE ログイン方式）を使うときは、同じプロバイダーに「LINE ログイン」のチャネルも作ります。その手順は、流入経路の機能ができたときにここに足します。
        </p>
      </section>
    </div>
  );
}

/**
 * LINE の中の申し込みページ（LIFF）。プロが自分の LINE ログインチャネルに LIFF を作り、その ID を貼る。
 * 貼ると、公開ページの申し込みは「LINE で申し込む」だけになる（フォームは出さない）。
 */
function LiffSetting({ saved, endpointUrl, onSaved }: { saved: string | null; endpointUrl: string; onSaved: (s: Status) => void }) {
  const [liffId, setLiffId] = useState(saved ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function save(value: string) {
    if (value === "" && !window.confirm("LINE の中の申し込みページを外します。公開ページの申し込みは、ウェブのフォームに戻ります。よろしいですか？")) return;
    setBusy(true);
    setMessage(null);
    const { status: s, data } = await authedFetch("/api/pro/saveLiff", { method: "POST", body: JSON.stringify({ liffId: value }) });
    setBusy(false);
    if (s === 200) {
      onSaved(data as unknown as Status);
      setMessage({ ok: true, text: value ? "保存しました。公開ページの申し込みは「LINE で申し込む」になりました。" : "外しました。公開ページの申し込みはフォームに戻りました。" });
    } else {
      setMessage({ ok: false, text: errorMessage(data) });
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-gray-200 p-4">
      <h3 className="font-bold">申し込みを LINE で受ける（LINE の中の申し込みページ）</h3>
      {saved ? (
        <p className="rounded bg-green-50 p-2 text-xs text-green-800">
          設定済みです。公開ページの申し込みは「LINE で申し込む」だけになり、申し込みは LINE の友だちと結び付いて記録されます。リッチメニューの「レッスンスケジュール」「ショップ」も、この申し込みページを開きます。
        </p>
      ) : (
        <p className="rounded bg-amber-50 p-2 text-xs">
          まだ設定していません。いまは公開ページのフォーム（名前・メール）で申し込みを受けています。設定すると、申し込みは必ず LINE を通るようになります。
        </p>
      )}
      <div className="flex flex-col gap-1">
        <p className="font-bold">エンドポイント URL（LIFF に登録する URL）</p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="break-all rounded bg-gray-100 px-2 py-1 text-xs">{endpointUrl}</code>
          <button
            type="button"
            className={`rounded-full border border-[#1a3060] px-2.5 py-0.5 text-xs text-[#1a3060] ${focusRing}`}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(endpointUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? "コピーしました" : "コピー"}
          </button>
        </div>
      </div>
      <label className="flex flex-col gap-1">
        LIFF ID
        <input
          className={inputCls}
          value={liffId}
          autoComplete="off"
          spellCheck={false}
          placeholder="1234567890-AbCdEfGh"
          onChange={(e) => setLiffId(e.target.value.trim())}
        />
        <span className="text-xs text-gray-500">LINE Developers → LINE ログインのチャネル →「LIFF」タブにあります。秘密の鍵ではありません。</span>
      </label>
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={busy || !liffId || liffId === saved} className={btnPrimary} onClick={() => void save(liffId)}>
          保存
        </button>
        {saved && (
          <button type="button" disabled={busy} className={`rounded-lg border border-red-300 px-4 py-2 text-sm font-bold text-red-700 ${focusRing}`} onClick={() => void save("")}>
            外す
          </button>
        )}
      </div>
      {message && (
        <p role="status" className={`text-sm ${message.ok ? "text-green-700" : "text-red-700"}`}>
          {message.text}
        </p>
      )}
      <div className="flex flex-col gap-1 rounded-lg bg-[#f0f4fa] p-3 text-xs leading-relaxed">
        <p className="font-bold">作り方</p>
        <ol className="list-decimal pl-5">
          <li>LINE Developers で、この公式 LINE（Messaging API のチャネル）と<strong>同じプロバイダー</strong>に「LINE ログイン」のチャネルを作ります（アプリタイプは「ウェブアプリ」）。別のプロバイダーだと、申し込んだ人と友だちが結び付きません。</li>
          <li>そのチャネルの「リンクされたボット」で、この公式 LINE を選びます（申し込みのときに友だち追加の画面を出すため）。</li>
          <li>「LIFF」タブで「追加」を押し、サイズは「Full」、エンドポイント URL に上の URL、Scope は「openid」と「profile」、「友だち追加オプション」は「On (Aggressive)」にします。</li>
          <li>できた LIFF ID を上に貼って「保存」を押します。</li>
          <li>チャネルの状態を「公開済み」にします（「開発中」のままだと、チャネルを作った人しか開けません）。</li>
        </ol>
      </div>
    </section>
  );
}
