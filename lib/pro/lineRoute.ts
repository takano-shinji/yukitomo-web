import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { lineApplyLiffId, liffUrl, verifyLiffIdToken } from "./lineLogin";

/**
 * 流入経路（管理画面「公式 LINE 連携 → 流入経路」）。Lステップの「流入経路分析」と同じ考え方。
 * 1. プロが経路（名前と返す文）を作る → URL は LIFF に ?route=<route_key> を付けたもの
 * 2. お客さんが URL を開く → LIFF のページで ID トークンを確かめ、「この人がこの経路を開いた」を残す（recordRouteVisit）
 * 3. 友だち追加の知らせが受け口に届いたら、直前に開いた経路を探し（少し待つ。知らせの方が先に届くことが多い）、
 *    その経路の文を返信で送る（matchRouteAfterFollow → 受け口が返信 → markRouteMessageSent）。返信なので送信数に数えない
 * - すでに友だちの人は友だち追加が起きないので、記録だけ（文は送らない）
 * - 「流入経路」はその経路から友だちになった（follow_matched_at がある）いちばん古い記録
 * 経路を消しても行は残す（顧客管理で名前を出すため）。消した経路の URL は記録しない。
 */

type Body = Record<string, unknown>;
type Result = { status: number; data: unknown };
const ok = (data: unknown): Result => ({ status: 200, data });
const inputError = (field: string): Result => ({ status: 400, data: { errorCode: "invalidInput", field } });

export const ROUTE_ACTIONS = {
  getRouteList: "GET",
  saveRoute: "POST",
  delRoute: "POST",
} as const;
export type RouteAction = keyof typeof ROUTE_ACTIONS;

export const MAX_ROUTES = 50;
export const MAX_ROUTE_NAME = 30;
export const MAX_ROUTE_MESSAGE = 500;
export const ROUTE_KEY = /^[a-z0-9]{8}$/;
/** 経路を開いてから、友だち追加までにかかってよい時間 */
const MATCH_WINDOW_MINUTES = 10;

function newRouteKey(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(randomBytes(8), (b) => chars[b % chars.length]).join("");
}

async function model(proId: number) {
  const sql = db();
  const [channel, liffId, routes] = await Promise.all([
    sql`SELECT bot_basic_id FROM pro_line_channel WHERE pro_id = ${proId}`,
    lineApplyLiffId(proId),
    sql`
      SELECT r.id, r.route_key, r.name, r.message, r.message_enabled,
             (SELECT count(DISTINCT v.line_user_id)::int FROM pro_line_route_visit v WHERE v.route_id = r.id AND v.follow_matched_at IS NOT NULL) AS friends,
             (SELECT count(*)::int FROM pro_line_route_visit v WHERE v.route_id = r.id) AS opens
      FROM pro_line_route r WHERE r.pro_id = ${proId} AND NOT r.deleted ORDER BY r.id`,
  ]);
  return {
    connected: channel.length > 0,
    /** LIFF がないと URL を作れない */
    liffReady: liffId != null,
    routes: routes.map((r) => ({
      id: Number(r.id),
      name: String(r.name),
      url: liffId ? liffUrl(liffId, `?route=${r.route_key}`) : null,
      message: String(r.message ?? ""),
      messageEnabled: Boolean(r.message_enabled),
      /** この経路から友だちになった人 */
      friends: Number(r.friends ?? 0),
      /** URL が開かれた回数（すでに友だちの人も含む） */
      opens: Number(r.opens ?? 0),
    })),
  };
}

const oneLine = (v: unknown) => (typeof v === "string" ? v.replace(/[\r\n\t]/g, " ").trim() : "");

export async function runRouteAction(proId: number, action: RouteAction, body: Body | null): Promise<Result> {
  const sql = db();
  const b = body ?? {};
  switch (action) {
    case "getRouteList":
      return ok(await model(proId));
    case "saveRoute": {
      const channel = await sql`SELECT 1 FROM pro_line_channel WHERE pro_id = ${proId}`;
      if (channel.length === 0) return { status: 400, data: { errorCode: "lineNotConnected" } };
      const name = oneLine(b.name);
      if (!name || name.length > MAX_ROUTE_NAME) return inputError("routeName");
      const message = typeof b.message === "string" ? b.message.trim() : "";
      if (message.length > MAX_ROUTE_MESSAGE) return inputError("routeMessage");
      const enabled = b.messageEnabled !== false;
      if (enabled && !message) return inputError("routeMessage");
      if (b.id === undefined || b.id === null) {
        const n = await sql`SELECT count(*)::int AS n FROM pro_line_route WHERE pro_id = ${proId} AND NOT deleted`;
        if (Number(n[0]?.n ?? 0) >= MAX_ROUTES) return inputError("routes");
        await sql`
          INSERT INTO pro_line_route (pro_id, route_key, name, message, message_enabled)
          VALUES (${proId}, ${newRouteKey()}, ${name}, ${message}, ${enabled})`;
      } else {
        const id = Number(b.id);
        if (!Number.isSafeInteger(id) || id <= 0) return inputError("id");
        const done = await sql`
          UPDATE pro_line_route SET name = ${name}, message = ${message}, message_enabled = ${enabled}, updated_at = now()
          WHERE id = ${id} AND pro_id = ${proId} AND NOT deleted RETURNING id`;
        if (done.length === 0) return inputError("id");
      }
      return ok(await model(proId));
    }
    case "delRoute": {
      const id = Number(b.id);
      if (!Number.isSafeInteger(id) || id <= 0) return inputError("id");
      const done = await sql`UPDATE pro_line_route SET deleted = true, updated_at = now() WHERE id = ${id} AND pro_id = ${proId} AND NOT deleted RETURNING id`;
      if (done.length === 0) return inputError("id");
      return ok(await model(proId));
    }
  }
}

/**
 * LIFF のページから: 経路の URL を開いた人を記録する。
 * 返すのは、トーク画面・友だち追加の画面を開くための公式 LINE の ID（@xxxx）。
 */
export async function recordRouteVisit(
  proId: number,
  idToken: unknown,
  routeKey: unknown,
): Promise<{ ok: true; basicId: string } | { ok: false; error: "lineNotReady" | "lineAuth" | "busy" | "noRoute" }> {
  const liffId = await lineApplyLiffId(proId);
  if (!liffId) return { ok: false, error: "lineNotReady" };
  const who = await verifyLiffIdToken(idToken, liffId);
  if (who === "invalid") return { ok: false, error: "lineAuth" };
  if (who === "unavailable") return { ok: false, error: "busy" };
  const sql = db();
  const ch = await sql`SELECT bot_basic_id FROM pro_line_channel WHERE pro_id = ${proId}`;
  const basicId = String(ch[0]?.bot_basic_id ?? "");
  const key = typeof routeKey === "string" && ROUTE_KEY.test(routeKey) ? routeKey : null;
  const route = key ? await sql`SELECT id FROM pro_line_route WHERE pro_id = ${proId} AND route_key = ${key} AND NOT deleted` : [];
  // 消した経路や知らない経路でも、トーク画面には進めるようにする（記録はしない）
  if (route.length === 0) return { ok: true, basicId };
  // 同じ人が何度も開いたときに記録が増えすぎないよう、1分以内の同じ経路はまとめる
  await sql`
    INSERT INTO pro_line_route_visit (pro_id, route_id, line_user_id)
    SELECT ${proId}, ${route[0].id}, ${who.userId}
    WHERE NOT EXISTS (
      SELECT 1 FROM pro_line_route_visit WHERE pro_id = ${proId} AND route_id = ${route[0].id} AND line_user_id = ${who.userId}
        AND visited_at > now() - interval '1 minute')`;
  return { ok: true, basicId };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * 友だち追加の知らせのあと: 直前にその人が開いた経路を探して、その経路から友だちになったことにする。
 * 知らせの方が先に届くことが多いので、少しずつ待つ（返信の印は短い時間しか使えないので、長くは待たない）。
 * 返す文があれば { visitId, text }（同じ人に同じ経路の文はもう送っていない、オンのときだけ）。
 */
export async function matchRouteAfterFollow(proId: number, lineUserId: string, waitMs = 8000): Promise<{ visitId: number; text: string } | null> {
  const sql = db();
  const until = Date.now() + waitMs;
  for (;;) {
    const rows = await sql`
      UPDATE pro_line_route_visit SET follow_matched_at = now()
      WHERE id = (
        SELECT id FROM pro_line_route_visit
        WHERE pro_id = ${proId} AND line_user_id = ${lineUserId} AND follow_matched_at IS NULL
          AND visited_at > now() - make_interval(mins => ${MATCH_WINDOW_MINUTES})
        ORDER BY visited_at DESC LIMIT 1)
      RETURNING id, route_id`;
    if (rows.length > 0) {
      const visitId = Number(rows[0].id);
      const routeId = Number(rows[0].route_id);
      const r = await sql`
        SELECT r.message, r.message_enabled,
               EXISTS (SELECT 1 FROM pro_line_route_visit v WHERE v.route_id = r.id AND v.line_user_id = ${lineUserId} AND v.message_sent_at IS NOT NULL) AS sent
        FROM pro_line_route r WHERE r.id = ${routeId} AND r.pro_id = ${proId} AND NOT r.deleted`;
      const route = r[0];
      if (!route || !route.message_enabled || route.sent || !String(route.message ?? "").trim()) return null;
      return { visitId, text: String(route.message) };
    }
    if (Date.now() >= until) return null;
    await sleep(1000);
  }
}

export async function markRouteMessageSent(visitId: number): Promise<void> {
  await db()`UPDATE pro_line_route_visit SET message_sent_at = now() WHERE id = ${visitId}`;
}

/** 顧客管理用: お客さんごとの流入経路（その経路から友だちになった、いちばん古い記録） */
export async function firstRoutes(proId: number): Promise<Map<string, string>> {
  const rows = await db()`
    SELECT DISTINCT ON (v.line_user_id) v.line_user_id, r.name
    FROM pro_line_route_visit v JOIN pro_line_route r ON r.id = v.route_id
    WHERE v.pro_id = ${proId} AND v.follow_matched_at IS NOT NULL
    ORDER BY v.line_user_id, v.visited_at`;
  return new Map(rows.map((r) => [String(r.line_user_id), String(r.name)]));
}
