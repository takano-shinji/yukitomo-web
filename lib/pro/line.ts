import "server-only";
import { after } from "next/server";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { openSecret, sealSecret, secretBoxReady } from "./secretBox";
import { removeRichMenuBeforeDisconnect } from "./lineRichMenu";
import { enabledKeywordReplies, keywordMatches, type KeywordReply } from "./lineAutoMessage";
import { LIFF_ID, saveLiffId, savedLiffId } from "./lineLogin";
import { markRouteMessageSent, matchRouteAfterFollow } from "./lineRoute";

/**
 * 公式 LINE 連携（段階1: つなぐ）。
 * - プロが自分の Messaging API チャネルのシークレットとアクセストークンを貼る → 暗号化して保存
 * - 受け口（Webhook）で友だち追加・ブロックを記録する
 * 使う LINE の API は「ボットの情報」「プロフィール」「返信（自動メッセージ）」。返信は送信数に数えない。
 */

type Body = Record<string, unknown>;
type LineResult = { status: number; data: unknown };
const ok = (data: unknown): LineResult => ({ status: 200, data });
const inputError = (field: string): LineResult => ({ status: 400, data: { errorCode: "invalidInput", field } });
const error = (errorCode: string, status = 400): LineResult => ({ status, data: { errorCode } });

export const LINE_ACTIONS = {
  getLine: "GET",
  connectLine: "POST",
  disconnectLine: "POST",
  saveLiff: "POST",
} as const;
export type LineAction = keyof typeof LINE_ACTIONS;

const CHANNEL_SECRET = /^[0-9a-f]{32}$/;
/** 長期のチャネルアクセストークン（英数字と + / = 。長さに幅を持たせる） */
const ACCESS_TOKEN = /^[A-Za-z0-9+/=]{100,400}$/;
const LINE_API = "https://api.line.me";

/** LINE の「ボットの情報」。トークンが本物かの確認にも使う */
async function botInfo(token: string): Promise<{ userId: string; basicId?: string; displayName?: string } | "invalid" | "error"> {
  try {
    const res = await fetch(`${LINE_API}/v2/bot/info`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (res.status === 401 || res.status === 403) return "invalid";
    if (!res.ok) return "error";
    const j = (await res.json()) as Body;
    if (typeof j.userId !== "string") return "error";
    return { userId: j.userId, basicId: typeof j.basicId === "string" ? j.basicId : undefined, displayName: typeof j.displayName === "string" ? j.displayName : undefined };
  } catch {
    return "error";
  }
}

async function friendCounts(proId: number) {
  const rows = await db()`
    SELECT count(*) FILTER (WHERE blocked_at IS NULL AND followed_at IS NOT NULL)::int AS friends,
           count(*) FILTER (WHERE blocked_at IS NOT NULL)::int AS blocked
    FROM pro_line_friend WHERE pro_id = ${proId}`;
  return { friendCount: Number(rows[0]?.friends ?? 0), blockedCount: Number(rows[0]?.blocked ?? 0) };
}

/** 管理画面に出す状態。鍵そのものは返さない */
async function lineStatus(proId: number) {
  const rows = await db()`
    SELECT webhook_key, bot_basic_id, bot_name,
           to_char(connected_at AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI') AS connected_at,
           to_char(last_webhook_at AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI') AS last_webhook_at
    FROM pro_line_channel WHERE pro_id = ${proId}`;
  const r = rows[0];
  // LINE の中の申し込みページ: 貼ってある LIFF の ID と、LIFF の「エンドポイント URL」に入れるページ（前半は管理画面で今のサイトの URL を付ける）
  const liff = { liffId: await savedLiffId(proId), liffEndpointPath: `/pros/${proId}/line` };
  if (!r) return { connected: false, ready: secretBoxReady(), ...liff };
  return {
    connected: true,
    ...liff,
    ready: secretBoxReady(),
    botName: r.bot_name ?? "",
    basicId: r.bot_basic_id ?? "",
    /** 受け口の URL のうしろ（/api/line/webhook/<これ>）。前半は管理画面で今のサイトの URL を付ける */
    webhookPath: `/api/line/webhook/${r.webhook_key}`,
    connectedAt: r.connected_at,
    lastWebhookAt: r.last_webhook_at ?? null,
    ...(await friendCounts(proId)),
  };
}

export async function runLineAction(proId: number, action: LineAction, body: Body | null): Promise<LineResult> {
  const sql = db();
  switch (action) {
    case "getLine":
      return ok(await lineStatus(proId));
    case "saveLiff": {
      // 空なら外す（申し込みはウェブのフォームに戻る）
      const v = typeof body?.liffId === "string" ? body.liffId.trim() : "";
      if (v !== "" && !LIFF_ID.test(v)) return inputError("liffId");
      await saveLiffId(proId, v || null);
      return ok(await lineStatus(proId));
    }
    case "connectLine": {
      if (!secretBoxReady()) return error("tokenKeyMissing", 503);
      const secret = typeof body?.channelSecret === "string" ? body.channelSecret.trim() : "";
      const token = typeof body?.accessToken === "string" ? body.accessToken.trim() : "";
      if (!CHANNEL_SECRET.test(secret)) return inputError("channelSecret");
      if (!ACCESS_TOKEN.test(token)) return inputError("accessToken");
      const info = await botInfo(token);
      if (info === "invalid") return error("lineTokenInvalid");
      if (info === "error") return error("lineUnavailable", 502);
      // ほかのプロがすでにつないでいる公式 LINE は受けない（同じ公式 LINE は1人のプロだけ）
      const taken = await sql`SELECT 1 FROM pro_line_channel WHERE bot_user_id = ${info.userId} AND pro_id <> ${proId}`;
      if (taken.length > 0) return error("lineAlreadyLinked", 409);
      // つなぎ直しでも受け口の URL は変えない（LINE 側の設定をやり直さなくてよいように）
      const webhookKey = randomBytes(24).toString("hex");
      // 別の公式 LINE につなぎ替えたら、前の公式 LINE に作ったメニューの記録は使えないので、オリジナルに戻しておく
      const before = await sql`SELECT bot_user_id FROM pro_line_channel WHERE pro_id = ${proId}`;
      if (before[0] && before[0].bot_user_id !== info.userId) {
        await sql`UPDATE pro_line_rich_menu SET mode = 'original', rich_menu_id = NULL, applied_hash = NULL, updated_at = now() WHERE pro_id = ${proId}`;
      }
      await sql`
        INSERT INTO pro_line_channel (pro_id, webhook_key, bot_user_id, bot_basic_id, bot_name, channel_secret, access_token)
        VALUES (${proId}, ${webhookKey}, ${info.userId}, ${info.basicId ?? null}, ${info.displayName ?? null}, ${sealSecret(secret)}, ${sealSecret(token)})
        ON CONFLICT (pro_id) DO UPDATE SET
          bot_user_id = EXCLUDED.bot_user_id, bot_basic_id = EXCLUDED.bot_basic_id, bot_name = EXCLUDED.bot_name,
          channel_secret = EXCLUDED.channel_secret, access_token = EXCLUDED.access_token, connected_at = now()`;
      return ok(await lineStatus(proId));
    }
    case "disconnectLine":
      // 雪ともが作ったリッチメニューを LINE から外してから、鍵を消す。友だちの記録は残す（つなぎ直したときに使う）
      await removeRichMenuBeforeDisconnect(proId);
      await sql`DELETE FROM pro_line_channel WHERE pro_id = ${proId}`;
      return ok(await lineStatus(proId));
  }
}

// ---------------------------------------------------------------------------
// 受け口（Webhook）
// ---------------------------------------------------------------------------

/** LINE の署名（x-line-signature）を確かめる。本文はそのままの文字列で比べる */
export function validLineSignature(channelSecret: string, rawBody: string, signature: string | null): boolean {
  if (!signature) return false;
  const expected = createHmac("sha256", channelSecret).update(rawBody, "utf8").digest();
  let given: Buffer;
  try {
    given = Buffer.from(signature, "base64");
  } catch {
    return false;
  }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function displayName(token: string, userId: string): Promise<string | null> {
  try {
    const res = await fetch(`${LINE_API}/v2/bot/profile/${encodeURIComponent(userId)}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!res.ok) return null;
    const j = (await res.json()) as Body;
    return typeof j.displayName === "string" ? j.displayName.slice(0, 100) : null;
  } catch {
    return null;
  }
}

const USER_ID = /^U[0-9a-f]{32}$/;

/** 返信（Reply API）。失敗しても受け口の返事は 200 のまま（LINE に送り直させない） */
async function replyText(token: string, replyToken: string, text: string): Promise<boolean> {
  try {
    const res = await fetch(`${LINE_API}/v2/bot/message/reply`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ replyToken, messages: [{ type: "text", text }] }),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * 受け口に届いたものを処理する。返すのは HTTP ステータスだけ（LINE へは中身を返さない）。
 * - 受け口の文字列が知らない／署名が合わない／宛先の公式 LINE が違う → 401（何もしない）
 * - 友だち追加（follow）→ 記録（ブロック解除も同じ）、ブロック（unfollow）→ ブロックの日時
 * - 友だち追加の直前に流入経路の URL を開いていたら、その経路の文を返信（lib/pro/lineRoute.ts）
 * 初回のあいさつは雪ともからは送らない（LINE Official Account Manager の「あいさつメッセージ」に任せる。2通にならないように）
 * - 文字のメッセージ → キーワード自動メッセージに合えば返信
 */
export async function handleLineWebhook(webhookKey: string, rawBody: string, signature: string | null): Promise<number> {
  if (!/^[0-9a-f]{48}$/.test(webhookKey)) return 404;
  const sql = db();
  const rows = await sql`SELECT pro_id, bot_user_id, channel_secret, access_token FROM pro_line_channel WHERE webhook_key = ${webhookKey}`;
  const ch = rows[0];
  if (!ch) return 404;
  const secret = openSecret(String(ch.channel_secret));
  if (!secret || !validLineSignature(secret, rawBody, signature)) return 401;

  let payload: Body;
  try {
    payload = JSON.parse(rawBody) as Body;
  } catch {
    return 400;
  }
  if (payload.destination !== ch.bot_user_id) return 401;
  const proId = Number(ch.pro_id);
  await sql`UPDATE pro_line_channel SET last_webhook_at = now() WHERE pro_id = ${proId}`;

  const events = Array.isArray(payload.events) ? (payload.events as Body[]) : [];
  let rules: KeywordReply[] | undefined;
  for (const ev of events) {
    const source = ev.source as Body | undefined;
    const userId = source?.type === "user" && typeof source.userId === "string" && USER_ID.test(source.userId) ? source.userId : null;
    if (!userId) continue;
    if (ev.type === "follow") {
      const token = openSecret(String(ch.access_token));
      const name = token ? await displayName(token, userId) : null;
      await sql`
        INSERT INTO pro_line_friend (pro_id, line_user_id, display_name, followed_at)
        VALUES (${proId}, ${userId}, ${name}, now())
        ON CONFLICT (pro_id, line_user_id) DO UPDATE SET
          display_name = COALESCE(EXCLUDED.display_name, pro_line_friend.display_name),
          followed_at = now(), blocked_at = NULL, updated_at = now()`;
      // 流入経路: 直前に経路の URL を開いていたら、その経路の文を返信で送る（経路の記録を少し待つので、LINE への返事のあとでやる）
      const replyToken = typeof ev.replyToken === "string" ? ev.replyToken : null;
      if (token && replyToken) {
        after(async () => {
          try {
            const hit = await matchRouteAfterFollow(proId, userId);
            if (hit && (await replyText(token, replyToken, hit.text))) await markRouteMessageSent(hit.visitId);
          } catch {
            console.error("line route message failed");
          }
        });
      }
    } else if (ev.type === "message") {
      // キーワード自動メッセージ: 文字のメッセージで、上から順に見て最初に合ったものを返信する。中身は保存しない
      const msg = ev.message as Body | undefined;
      const replyToken = typeof ev.replyToken === "string" ? ev.replyToken : null;
      if (msg?.type !== "text" || typeof msg.text !== "string" || !replyToken) continue;
      rules ??= await enabledKeywordReplies(proId);
      const hit = rules.find((r) => keywordMatches(r, msg.text as string));
      if (!hit) continue;
      const token = openSecret(String(ch.access_token));
      if (token) await replyText(token, replyToken, hit.replyText);
    } else if (ev.type === "unfollow") {
      await sql`
        INSERT INTO pro_line_friend (pro_id, line_user_id, blocked_at)
        VALUES (${proId}, ${userId}, now())
        ON CONFLICT (pro_id, line_user_id) DO UPDATE SET blocked_at = now(), updated_at = now()`;
    }
  }
  return 200;
}
