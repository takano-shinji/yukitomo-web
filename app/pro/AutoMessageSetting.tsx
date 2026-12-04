"use client";

import { useEffect, useState } from "react";
import { focusRing } from "@/app/shop/ui";
import { authedFetch } from "./session";
import { errorMessage } from "./types";

type Match = "prefix" | "contains";
type KeywordReply = { id: number; keyword: string; match: Match; replyText: string; enabled: boolean };
type Model = { connected: boolean; greeting: { enabled: boolean; text: string }; keywordReplies: KeywordReply[] };
type Draft = { id?: number; keyword: string; match: Match; replyText: string; enabled: boolean };

const MAX_KEYWORD = 20;
const MAX_REPLY_TEXT = 500;
const MAX_KEYWORD_REPLIES = 30;
const MATCH_LABEL: Record<Match, string> = { prefix: "で始まる", contains: "を含む" };

const inputCls = `min-h-11 w-full rounded-lg border border-gray-300 px-3 ${focusRing}`;
const textareaCls = `min-h-28 w-full rounded-lg border border-gray-300 px-3 py-2 ${focusRing}`;
const btnSave = `rounded-lg bg-[#1a3060] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40 ${focusRing}`;
const btnSub = `rounded-lg border border-[#1a3060] px-4 py-2 text-sm font-bold text-[#1a3060] disabled:opacity-40 ${focusRing}`;

/**
 * 公式 LINE の自動メッセージ（lib/pro/lineAutoMessage.ts）。
 * - 初回のあいさつ（友だち追加のとき）
 * - キーワード自動メッセージ
 * どちらも返信の仕組みで送るので、送信数に数えない。
 */
export default function AutoMessageSetting() {
  const [model, setModel] = useState<Model | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  /** 直している（または足している）キーワード自動メッセージ */
  const [draft, setDraft] = useState<Draft | null>(null);

  useEffect(() => {
    authedFetch("/api/pro/getAutoMessage").then(({ status, data }) => {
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

  return (
    <div className="flex flex-col gap-6 text-sm text-[#3d3d3d]">
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">自動メッセージ</h2>
        <p>公式 LINE で、お客さんに自動で返すメッセージです。返信の仕組みで送るので、LINE の送信数には数えません（無料）。</p>
        {!model.connected && (
          <p className="rounded bg-amber-50 p-2 text-xs">自動メッセージは、「LINE とつなぐ」で公式 LINE とつないでいる間だけ送られます。設定は先にしておけます。</p>
        )}
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed">
          <p className="font-bold">2通にならないように</p>
          <p>
            LINE Official Account Manager の「あいさつメッセージ」や「応答メッセージ（キーワード応答）」がオンのままだと、雪ともと LINE の両方から返事が出ます。ここで設定するものは、LINE 側ではオフにしてください。
          </p>
        </div>
        {message && (
          <p role="status" className={`text-xs ${message.ok ? "text-green-700" : "text-red-700"}`}>
            {message.text}
          </p>
        )}
      </section>

      <Greeting
        key={`${model.greeting.enabled}|${model.greeting.text}`}
        saved={model.greeting}
        busy={busy}
        onSave={(g) => void send("updGreeting", g, g.enabled ? "初回のあいさつを保存しました。" : "初回のあいさつをオフにしました。")}
      />

      <section className="flex flex-col gap-3 rounded-lg border border-gray-200 p-4">
        <h3 className="font-bold">キーワード自動メッセージ</h3>
        <p className="text-xs text-gray-600">
          お客さんから届いたメッセージがキーワードに合ったら、決めた文を返します。上から順に見て、最初に合ったもの1つだけを返します。
        </p>
        {model.keywordReplies.length === 0 && <p className="text-xs text-gray-500">まだありません。</p>}
        <ul className="flex flex-col gap-2">
          {model.keywordReplies.map((r) =>
            draft?.id === r.id ? (
              <li key={r.id}>
                <KeywordForm
                  draft={draft}
                  busy={busy}
                  onChange={setDraft}
                  onCancel={() => setDraft(null)}
                  onSave={async () => {
                    if (await send("saveKeywordReply", draft, "保存しました。")) setDraft(null);
                  }}
                  onDelete={async () => {
                    if (!window.confirm(`キーワード「${r.keyword}」の自動メッセージを削除します。よろしいですか？`)) return;
                    if (await send("delKeywordReply", { id: r.id }, "削除しました。")) setDraft(null);
                  }}
                />
              </li>
            ) : (
              <li key={r.id} className={`flex flex-col gap-1 rounded-lg border border-gray-200 p-3 ${r.enabled ? "" : "bg-gray-50"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className={r.enabled ? "" : "text-gray-400"}>
                    <span className="font-bold">「{r.keyword}」</span>
                    <span>{MATCH_LABEL[r.match]}とき</span>
                  </p>
                  <div className="flex items-center gap-3">
                    <button type="button" disabled={busy || draft != null} className={`text-sm underline disabled:opacity-40 ${focusRing}`} onClick={() => setDraft({ ...r })}>
                      直す
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={r.enabled}
                      aria-label={`「${r.keyword}」の自動メッセージ`}
                      disabled={busy || draft != null}
                      onClick={() =>
                        void send("saveKeywordReply", { ...r, enabled: !r.enabled }, r.enabled ? `「${r.keyword}」をオフにしました。` : `「${r.keyword}」をオンにしました。`)
                      }
                      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40 ${r.enabled ? "bg-[#06C755]" : "bg-gray-300"} ${focusRing}`}
                    >
                      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${r.enabled ? "left-[1.375rem]" : "left-0.5"}`} />
                    </button>
                  </div>
                </div>
                <p className={`whitespace-pre-wrap text-xs ${r.enabled ? "text-gray-700" : "text-gray-400"}`}>{r.replyText}</p>
              </li>
            ),
          )}
        </ul>
        {draft != null && draft.id === undefined ? (
          <KeywordForm
            draft={draft}
            busy={busy}
            onChange={setDraft}
            onCancel={() => setDraft(null)}
            onSave={async () => {
              if (await send("saveKeywordReply", draft, "足しました。")) setDraft(null);
            }}
          />
        ) : (
          <button
            type="button"
            disabled={busy || draft != null || model.keywordReplies.length >= MAX_KEYWORD_REPLIES}
            className={`self-start ${btnSub}`}
            onClick={() => setDraft({ keyword: "", match: "prefix", replyText: "", enabled: true })}
          >
            ＋ キーワードを足す
          </button>
        )}
        {model.keywordReplies.length >= MAX_KEYWORD_REPLIES && <p className="text-xs text-gray-500">{MAX_KEYWORD_REPLIES}件まで登録できます。</p>}
      </section>
    </div>
  );
}

function Greeting({ saved, busy, onSave }: { saved: Model["greeting"]; busy: boolean; onSave: (g: { enabled: boolean; text: string }) => void }) {
  const [enabled, setEnabled] = useState(saved.enabled);
  const [text, setText] = useState(saved.text);
  const changed = enabled !== saved.enabled || text.trim() !== saved.text;
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-gray-200 p-4">
      <h3 className="font-bold">初回のあいさつ</h3>
      <p className="text-xs text-gray-600">友だち追加されたとき（ブロックを解除されたときも）に送ります。</p>
      <label className="inline-flex items-center gap-2 self-start">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        初回のあいさつを送る
      </label>
      <label className="flex flex-col gap-1">
        送る文
        <textarea className={textareaCls} value={text} maxLength={MAX_REPLY_TEXT} onChange={(e) => setText(e.target.value)} />
        <span className="text-xs text-gray-500">{MAX_REPLY_TEXT}文字まで。</span>
      </label>
      <button type="button" disabled={busy || !changed || (enabled && !text.trim())} className={`self-start ${btnSave}`} onClick={() => onSave({ enabled, text: text.trim() })}>
        保存
      </button>
    </section>
  );
}

function KeywordForm({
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
  const valid = draft.keyword.trim() !== "" && draft.replyText.trim() !== "";
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-[#1a3060] p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-1">
          キーワード
          <input
            className={inputCls}
            value={draft.keyword}
            maxLength={MAX_KEYWORD}
            placeholder="例: ご質問"
            onChange={(e) => onChange({ ...draft, keyword: e.target.value.replace(/[\r\n]/g, "") })}
          />
        </label>
        <label className="flex flex-col gap-1 sm:w-40">
          合い方
          <select className={inputCls} value={draft.match} onChange={(e) => onChange({ ...draft, match: e.target.value === "contains" ? "contains" : "prefix" })}>
            <option value="prefix">で始まる</option>
            <option value="contains">を含む</option>
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1">
        返す文
        <textarea className={textareaCls} value={draft.replyText} maxLength={MAX_REPLY_TEXT} onChange={(e) => onChange({ ...draft, replyText: e.target.value })} />
        <span className="text-xs text-gray-500">{MAX_REPLY_TEXT}文字まで。</span>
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
