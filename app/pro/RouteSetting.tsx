"use client";

import { useEffect, useState } from "react";
import { focusRing } from "@/app/shop/ui";
import { authedFetch } from "./session";
import { errorMessage } from "./types";
import LineNotConnected from "./LineNotConnected";

type Route = { id: number; name: string; url: string | null; message: string; messageEnabled: boolean; friends: number; opens: number };
type Model = { connected: boolean; liffReady: boolean; routes: Route[] };
type Draft = { id?: number; name: string; message: string; messageEnabled: boolean };

const MAX_ROUTES = 50;
const MAX_NAME = 30;
const MAX_MESSAGE = 500;

const inputCls = `min-h-11 w-full rounded-lg border border-gray-300 px-3 ${focusRing}`;
const textareaCls = `min-h-28 w-full rounded-lg border border-gray-300 px-3 py-2 ${focusRing}`;
const btnSave = `rounded-lg bg-[#1a3060] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40 ${focusRing}`;
const btnSub = `rounded-lg border border-[#1a3060] px-4 py-2 text-sm font-bold text-[#1a3060] disabled:opacity-40 ${focusRing}`;

/** ファイル名に使えない文字を外す */
const fileName = (name: string) => `${name.replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 40) || "route"}_QR.png`;

async function downloadQr(url: string, name: string) {
  const QRCode = (await import("qrcode")).default;
  const dataUrl = await QRCode.toDataURL(url, { width: 1024, margin: 2, errorCorrectionLevel: "M" });
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = fileName(name);
  a.click();
}

/**
 * 流入経路（lib/pro/lineRoute.ts）。経路ごとの URL から来て友だちになった人に、決めた文を返信で送る。
 * URL は LINE の中のページ（LIFF）を通るので、LIFF を設定していないと作れない。
 */
export default function RouteSetting({ onGoConnect }: { onGoConnect?: () => void }) {
  const [model, setModel] = useState<Model | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [copied, setCopied] = useState<number | null>(null);

  useEffect(() => {
    authedFetch("/api/pro/getRouteList").then(({ status, data }) => {
      if (status === 200) setModel(data as unknown as Model);
      else setError(errorMessage(data));
    });
  }, []);

  if (error) return <p className="text-sm text-red-700">{error}</p>;
  if (!model) return <p className="text-sm text-gray-600">読み込んでいます…</p>;

  async function send(action: string, body: unknown, okText: string): Promise<boolean> {
    setBusy(true);
    setMessage(null);
    const { status, data } = await authedFetch(`/api/pro/${action}`, { method: "POST", body: JSON.stringify(body) });
    setBusy(false);
    if (status !== 200) {
      setMessage({ ok: false, text: errorMessage(data) });
      return false;
    }
    setModel(data as unknown as Model);
    setMessage({ ok: true, text: okText });
    return true;
  }
  async function copy(r: Route) {
    if (!r.url) return;
    try {
      await navigator.clipboard.writeText(r.url);
      setCopied(r.id);
      setTimeout(() => setCopied((c) => (c === r.id ? null : c)), 2000);
    } catch {
      setMessage({ ok: false, text: "コピーできませんでした。URL を選んでコピーしてください。" });
    }
  }
  const usable = model.connected && model.liffReady;

  return (
    <div className="flex flex-col gap-6 text-sm text-[#3d3d3d]">
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">流入経路</h2>
        <p>
          経路（チラシ・Instagram など）ごとに URL を作り、そこから友だちになった人に決めた文を自動で送ります。返信の仕組みで送るので、LINE の送信数には数えません（無料）。どの経路から来たかは顧客管理で見られます。
        </p>
        {!model.connected && <LineNotConnected onGoConnect={onGoConnect} />}
        {model.connected && !model.liffReady && (
          <div className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed">
            <p className="font-bold">先に LIFF の設定が要ります</p>
            <p>経路の URL は LINE の中のページ（LIFF）を通ります。「LINE とつなぐ」の「LINE で申し込むページ（LIFF）」を設定してください。</p>
            {onGoConnect && (
              <button type="button" className={`self-start ${btnSub}`} onClick={onGoConnect}>
                LINE とつなぐへ
              </button>
            )}
          </div>
        )}
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs leading-relaxed text-gray-700">
          <p className="font-bold">届くのは、その URL から新しく友だちになった人だけです</p>
          <p>すでに友だちの人が開いても文は送りません（送ると送信数に数えるため）。開いた記録だけ残ります。LINE 側の「あいさつメッセージ」も届くので、友だちになった人には2通届きます。</p>
        </div>
        {message && (
          <p role="status" className={`text-xs ${message.ok ? "text-green-700" : "text-red-700"}`}>
            {message.text}
          </p>
        )}
      </section>

      <fieldset disabled={!usable} className={`flex flex-col gap-3 ${usable ? "" : "opacity-50"}`}>
        {model.routes.length === 0 && <p className="text-gray-500">まだ経路がありません。</p>}
        <ul className="flex flex-col gap-3">
          {model.routes.map((r) =>
            draft?.id === r.id ? (
              <li key={r.id}>
                <RouteForm
                  draft={draft}
                  busy={busy}
                  onChange={setDraft}
                  onCancel={() => setDraft(null)}
                  onSave={async () => {
                    if (await send("saveRoute", draft, "保存しました。")) setDraft(null);
                  }}
                  onDelete={async () => {
                    if (!window.confirm(`経路「${r.name}」を削除します。この URL から来ても記録されなくなります（これまでの記録は顧客管理に残ります）。よろしいですか？`)) return;
                    if (await send("delRoute", { id: r.id }, "削除しました。")) setDraft(null);
                  }}
                />
              </li>
            ) : (
              <li key={r.id} className="flex flex-col gap-2 rounded-lg border border-gray-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">{r.name}</p>
                    <p className="text-xs text-gray-600">
                      友だちになった人 <span className="font-bold text-[#3d3d3d]">{r.friends}</span>人 ・ 開かれた回数 {r.opens}回
                    </p>
                  </div>
                  <button type="button" disabled={busy || draft != null} className={`text-sm underline disabled:opacity-40 ${focusRing}`} onClick={() => setDraft({ id: r.id, name: r.name, message: r.message, messageEnabled: r.messageEnabled })}>
                    直す
                  </button>
                </div>
                {r.url ? (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input readOnly aria-label={`「${r.name}」の URL`} className={`${inputCls} min-h-10 flex-1 bg-gray-50 font-mono text-xs`} value={r.url} onFocus={(e) => e.currentTarget.select()} />
                    <div className="flex gap-2">
                      <button type="button" className={btnSub} onClick={() => void copy(r)}>
                        {copied === r.id ? "コピーしました" : "URL をコピー"}
                      </button>
                      <button type="button" className={btnSub} onClick={() => void downloadQr(r.url as string, r.name)}>
                        QR をダウンロード
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-gray-500">LIFF を設定すると URL ができます。</p>
                )}
                <div className={`rounded-lg p-3 text-xs ${r.messageEnabled ? "bg-green-50" : "bg-gray-50 text-gray-500"}`}>
                  <p className="mb-1 font-bold">{r.messageEnabled ? "友だちになった人に送る文（オン）" : "文は送らない（オフ）"}</p>
                  {r.message ? <p className="whitespace-pre-wrap">{r.message}</p> : <p>（文がありません）</p>}
                </div>
              </li>
            ),
          )}
        </ul>
        {draft != null && draft.id === undefined ? (
          <RouteForm
            draft={draft}
            busy={busy}
            onChange={setDraft}
            onCancel={() => setDraft(null)}
            onSave={async () => {
              if (await send("saveRoute", draft, "経路を足しました。URL をコピーして使ってください。")) setDraft(null);
            }}
          />
        ) : (
          <button
            type="button"
            disabled={busy || draft != null || model.routes.length >= MAX_ROUTES}
            className={`self-start ${btnSub}`}
            onClick={() => setDraft({ name: "", message: "", messageEnabled: true })}
          >
            ＋ 経路を足す
          </button>
        )}
        {model.routes.length >= MAX_ROUTES && <p className="text-xs text-gray-500">{MAX_ROUTES}件まで作れます。</p>}
      </fieldset>
    </div>
  );
}

function RouteForm({
  draft,
  busy,
  onChange,
  onCancel,
  onSave,
  onDelete,
}: {
  draft: Draft;
  busy: boolean;
  onChange: (d: Draft) => void;
  onCancel: () => void;
  onSave: () => void;
  onDelete?: () => void;
}) {
  const valid = draft.name.trim() !== "" && (!draft.messageEnabled || draft.message.trim() !== "");
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-[#1a3060] p-4">
      <label className="flex flex-col gap-1">
        経路の名前
        <input
          className={inputCls}
          value={draft.name}
          maxLength={MAX_NAME}
          placeholder="例: チラシ 12月"
          onChange={(e) => onChange({ ...draft, name: e.target.value.replace(/[\r\n]/g, "") })}
        />
        <span className="text-xs text-gray-500">お客さんには見えません。{MAX_NAME}文字まで。</span>
      </label>
      <label className="flex flex-col gap-1">
        友だちになった人に送る文
        <textarea
          className={textareaCls}
          value={draft.message}
          maxLength={MAX_MESSAGE}
          placeholder="例: チラシを見て友だち追加してくれてありがとうございます！初回レッスンは 1,000 円引きです。"
          onChange={(e) => onChange({ ...draft, message: e.target.value })}
        />
        <span className="text-xs text-gray-500">{MAX_MESSAGE}文字まで。</span>
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" className="h-5 w-5" checked={draft.messageEnabled} onChange={(e) => onChange({ ...draft, messageEnabled: e.target.checked })} />
        文を送る（オフにすると、どの経路から来たかの記録だけします）
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || !valid} className={btnSave} onClick={onSave}>
          保存
        </button>
        <button type="button" disabled={busy} className={`text-sm underline ${focusRing}`} onClick={onCancel}>
          やめる
        </button>
        {onDelete && (
          <button type="button" disabled={busy} className={`ml-auto text-sm text-red-700 underline ${focusRing}`} onClick={onDelete}>
            削除
          </button>
        )}
      </div>
    </div>
  );
}
