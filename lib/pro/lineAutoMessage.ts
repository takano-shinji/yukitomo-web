import "server-only";
import { db } from "./db";
import { DEFAULT_QUESTION_KEYWORD } from "./richMenu";

/**
 * 公式 LINE の自動メッセージ（管理画面「公式 LINE 連携 → 自動メッセージ」）。
 * - 初回のあいさつ: 友だち追加（ブロック解除も同じ知らせ）のときに返す
 * - キーワード自動メッセージ: キーワードで始まる／を含むメッセージに返す（上から順に見て、最初に合ったもの1つ）
 * どれも受け口（lib/pro/line.ts）から返信（Reply API）で送るので、送信数に数えない。メッセージの中身は保存しない。
 * LINE Official Account Manager の「あいさつメッセージ」「応答メッセージ」がオンだと2通になるので、画面で案内する。
 */

type Body = Record<string, unknown>;
type Result = { status: number; data: unknown };
const ok = (data: unknown): Result => ({ status: 200, data });
const inputError = (field: string): Result => ({ status: 400, data: { errorCode: "invalidInput", field } });

export const AUTO_MESSAGE_ACTIONS = {
  getAutoMessage: "GET",
  updGreeting: "POST",
  saveKeywordReply: "POST",
  delKeywordReply: "POST",
} as const;
export type AutoMessageAction = keyof typeof AUTO_MESSAGE_ACTIONS;

export const MAX_KEYWORD = 20;
export const MAX_REPLY_TEXT = 500;
export const MAX_KEYWORD_REPLIES = 30;
export const DEFAULT_GREETING =
  "友だち追加ありがとうございます！\nレッスンのスケジュールや申し込みは、下のメニューからご覧いただけます。\nご質問は「ご質問・ご相談」からお気軽にどうぞ。";
export const DEFAULT_QUESTION_REPLY = "ご質問ありがとうございます。内容を確認のうえ、ご返信いたします。少々お待ちくださいませ。";

export type KeywordMatch = "prefix" | "contains";
export type KeywordReply = { id: number; keyword: string; match: KeywordMatch; replyText: string; enabled: boolean };

/** そのキーワードの自動メッセージに合うか */
export function keywordMatches(rule: { keyword: string; match: KeywordMatch }, text: string): boolean {
  const t = text.trim();
  return rule.match === "contains" ? t.includes(rule.keyword) : t.startsWith(rule.keyword);
}

/**
 * はじめて使うときに、設定の行と「ご質問」のキーワード自動メッセージを1件作る（2回目からは何もしない）。
 * 初回のあいさつは、LINE 側のあいさつと2通にならないよう、はじめはオフ。
 */
export async function ensureAutoMessage(proId: number): Promise<void> {
  const sql = db();
  const created = await sql`
    INSERT INTO pro_line_auto_message (pro_id, greeting_text) VALUES (${proId}, ${DEFAULT_GREETING})
    ON CONFLICT (pro_id) DO NOTHING RETURNING pro_id`;
  if (created.length > 0) {
    await sql`
      INSERT INTO pro_line_keyword_reply (pro_id, keyword, match, reply_text)
      VALUES (${proId}, ${DEFAULT_QUESTION_KEYWORD}, 'prefix', ${DEFAULT_QUESTION_REPLY})`;
  }
}

async function keywordReplies(proId: number): Promise<KeywordReply[]> {
  const rows = await db()`SELECT id, keyword, match, reply_text, enabled FROM pro_line_keyword_reply WHERE pro_id = ${proId} ORDER BY id`;
  return rows.map((r) => ({
    id: Number(r.id),
    keyword: String(r.keyword),
    match: r.match === "contains" ? "contains" : "prefix",
    replyText: String(r.reply_text),
    enabled: Boolean(r.enabled),
  }));
}

async function model(proId: number) {
  await ensureAutoMessage(proId);
  const [g, list, ch] = await Promise.all([
    db()`SELECT greeting_enabled, greeting_text FROM pro_line_auto_message WHERE pro_id = ${proId}`,
    keywordReplies(proId),
    db()`SELECT 1 FROM pro_line_channel WHERE pro_id = ${proId}`,
  ]);
  return {
    connected: ch.length > 0,
    greeting: { enabled: Boolean(g[0]?.greeting_enabled), text: String(g[0]?.greeting_text ?? "") },
    keywordReplies: list,
  };
}

/** 受け口で使う: 初回のあいさつ（オフ・空なら null） */
export async function greetingFor(proId: number): Promise<string | null> {
  const rows = await db()`SELECT greeting_enabled, greeting_text FROM pro_line_auto_message WHERE pro_id = ${proId}`;
  const r = rows[0];
  return r?.greeting_enabled && String(r.greeting_text).trim() ? String(r.greeting_text) : null;
}

/** 受け口で使う: オンのキーワード自動メッセージ（上から順） */
export async function enabledKeywordReplies(proId: number): Promise<KeywordReply[]> {
  return (await keywordReplies(proId)).filter((r) => r.enabled);
}

/** リッチメニューの「ご質問・ご相談」で送られる文に、返すキーワード自動メッセージがあるか */
export async function hasReplyFor(proId: number, text: string): Promise<boolean> {
  return (await enabledKeywordReplies(proId)).some((r) => keywordMatches(r, text));
}

const oneLine = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export async function runAutoMessageAction(proId: number, action: AutoMessageAction, body: Body | null): Promise<Result> {
  const sql = db();
  const b = body ?? {};
  switch (action) {
    case "getAutoMessage":
      return ok(await model(proId));
    case "updGreeting": {
      if (typeof b.enabled !== "boolean") return inputError("greetingEnabled");
      if (typeof b.text !== "string" || b.text.trim().length > MAX_REPLY_TEXT) return inputError("greetingText");
      const text = b.text.trim();
      if (b.enabled && !text) return inputError("greetingText");
      await ensureAutoMessage(proId);
      await sql`UPDATE pro_line_auto_message SET greeting_enabled = ${b.enabled}, greeting_text = ${text}, updated_at = now() WHERE pro_id = ${proId}`;
      return ok(await model(proId));
    }
    case "saveKeywordReply": {
      // id があれば直す、なければ足す
      const keyword = oneLine(b.keyword);
      if (!keyword || keyword.length > MAX_KEYWORD || /[\r\n]/.test(keyword)) return inputError("keyword");
      if (b.match !== "prefix" && b.match !== "contains") return inputError("match");
      const replyText = typeof b.replyText === "string" ? b.replyText.trim() : "";
      if (!replyText || replyText.length > MAX_REPLY_TEXT) return inputError("replyText");
      const enabled = b.enabled !== false;
      await ensureAutoMessage(proId);
      if (b.id === undefined || b.id === null) {
        const n = await sql`SELECT count(*)::int AS n FROM pro_line_keyword_reply WHERE pro_id = ${proId}`;
        if (Number(n[0]?.n ?? 0) >= MAX_KEYWORD_REPLIES) return inputError("keywordReplies");
        await sql`
          INSERT INTO pro_line_keyword_reply (pro_id, keyword, match, reply_text, enabled)
          VALUES (${proId}, ${keyword}, ${b.match}, ${replyText}, ${enabled})`;
      } else {
        const id = Number(b.id);
        if (!Number.isSafeInteger(id) || id <= 0) return inputError("id");
        const done = await sql`
          UPDATE pro_line_keyword_reply SET keyword = ${keyword}, match = ${b.match}, reply_text = ${replyText}, enabled = ${enabled}, updated_at = now()
          WHERE id = ${id} AND pro_id = ${proId} RETURNING id`;
        if (done.length === 0) return inputError("id");
      }
      return ok(await model(proId));
    }
    case "delKeywordReply": {
      const id = Number(b.id);
      if (!Number.isSafeInteger(id) || id <= 0) return inputError("id");
      const done = await sql`DELETE FROM pro_line_keyword_reply WHERE id = ${id} AND pro_id = ${proId} RETURNING id`;
      if (done.length === 0) return inputError("id");
      return ok(await model(proId));
    }
  }
}
