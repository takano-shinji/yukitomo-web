import "server-only";
import { db } from "./db";

/**
 * LINE の中の申し込みページ（LIFF）。
 * - プロは自分の公式 LINE と同じプロバイダーに LINE ログインのチャネルを作り、LIFF を足して、その ID を雪ともに貼る
 *   （LINE のユーザー ID はプロバイダーごとに違うので、雪ともの共通の LIFF では公式 LINE の友だちと結び付かない）
 * - 公式 LINE をつないでいて LIFF もあるプロは、申し込みを必ず LINE で受ける（公開ページのフォームは出さない）
 * - 「誰か」は、画面から届いた ID トークンを LINE に問い合わせて確かめる。画面から来たユーザー ID をそのまま信じない
 */

/** LIFF の ID: <LINE ログインのチャネル ID（数字10桁）>-<英数字8文字> */
export const LIFF_ID = /^([0-9]{10})-[A-Za-z0-9]{8}$/;

export const liffUrl = (liffId: string, query = "") => `https://liff.line.me/${liffId}${query}`;

/** 申し込みを LINE で受けるプロなら LIFF の ID（公式 LINE をつないでいて、LIFF も貼ってあるとき） */
export async function lineApplyLiffId(proId: number): Promise<string | null> {
  const rows = await db()`
    SELECT l.liff_id FROM pro_line_liff l JOIN pro_line_channel c ON c.pro_id = l.pro_id
    WHERE l.pro_id = ${proId}`;
  const id = rows[0]?.liff_id;
  return typeof id === "string" && LIFF_ID.test(id) ? id : null;
}

/** 管理画面用: 貼ってある LIFF の ID（つないでいなくても返す） */
export async function savedLiffId(proId: number): Promise<string | null> {
  const rows = await db()`SELECT liff_id FROM pro_line_liff WHERE pro_id = ${proId}`;
  return (rows[0]?.liff_id as string | undefined) ?? null;
}

export async function saveLiffId(proId: number, liffId: string | null): Promise<void> {
  if (liffId == null) {
    await db()`DELETE FROM pro_line_liff WHERE pro_id = ${proId}`;
    return;
  }
  await db()`
    INSERT INTO pro_line_liff (pro_id, liff_id) VALUES (${proId}, ${liffId})
    ON CONFLICT (pro_id) DO UPDATE SET liff_id = EXCLUDED.liff_id, updated_at = now()`;
}

const USER_ID = /^U[0-9a-f]{32}$/;

/**
 * LIFF の ID トークンを LINE に問い合わせて、本人の LINE ユーザー ID を返す。
 * トークンが別のチャネル向け・期限切れ・偽物なら "invalid"、LINE に届かなければ "unavailable"。
 */
export async function verifyLiffIdToken(idToken: unknown, liffId: string): Promise<{ userId: string } | "invalid" | "unavailable"> {
  if (typeof idToken !== "string" || idToken.length < 20 || idToken.length > 4000) return "invalid";
  const channelId = LIFF_ID.exec(liffId)?.[1];
  if (!channelId) return "invalid";
  let res: Response;
  try {
    res = await fetch("https://api.line.me/oauth2/v2.1/verify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ id_token: idToken, client_id: channelId }),
      cache: "no-store",
    });
  } catch {
    return "unavailable";
  }
  if (res.status === 400) return "invalid";
  if (!res.ok) return "unavailable";
  const j = (await res.json().catch(() => null)) as { sub?: unknown; aud?: unknown; exp?: unknown } | null;
  if (!j || j.aud !== channelId || typeof j.sub !== "string" || !USER_ID.test(j.sub)) return "invalid";
  if (typeof j.exp === "number" && j.exp * 1000 < Date.now()) return "invalid";
  return { userId: j.sub };
}

/** 2回目からの申し込みで、前回入れた名前と電話番号を出す（本人にだけ） */
export async function lastApplicant(proId: number, lineUserId: string): Promise<{ name: string; phone: string }> {
  const rows = await db()`
    SELECT name, phone FROM pro_application
    WHERE pro_id = ${proId} AND line_user_id = ${lineUserId} AND purged_at IS NULL
    ORDER BY created_at DESC LIMIT 1`;
  return { name: String(rows[0]?.name ?? ""), phone: String(rows[0]?.phone ?? "") };
}
