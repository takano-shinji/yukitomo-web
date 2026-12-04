import "server-only";
import { db } from "./db";
import { firstRoutes } from "./lineRoute";

/**
 * 顧客管理（管理画面「公式 LINE 連携 → 顧客管理」）。
 * - お客さんは LINE のユーザー ID で1人: 公式 LINE の友だち（pro_line_friend）と、LINE で申し込んだ人（pro_application.line_user_id）を合わせる
 * - LINE を通さない昔の申し込み（ID なし）は入れない（申込者管理で見る）
 * - 参加回数は、受付中の申し込みのうち、その日が過ぎたものの数（「来た」ボタンは使わない。取り消しは数えない）
 * - プロが付けるタグとメモだけを pro_line_customer に持ち、ほかはその場で数える
 * どの問い合わせも pro_id で絞る（ほかのプロのお客さんは見えない・書けない）。
 */

type Body = Record<string, unknown>;
type Result = { status: number; data: unknown };
const ok = (data: unknown): Result => ({ status: 200, data });
const inputError = (field: string): Result => ({ status: 400, data: { errorCode: "invalidInput", field } });

export const CUSTOMER_ACTIONS = {
  getCustomerList: "GET",
  updCustomer: "POST",
} as const;
export type CustomerAction = keyof typeof CUSTOMER_ACTIONS;

export const MAX_CUSTOMER_TAGS = 10;
export const MAX_CUSTOMER_TAG = 20;
export const MAX_CUSTOMER_MEMO = 1000;
/** 一覧に出す上限（多すぎて画面が重くならないように） */
const MAX_CUSTOMERS = 5000;
const USER_ID = /^U[0-9a-f]{32}$/;

export type FriendStatus = "friend" | "blocked" | "notFriend";
export type CustomerVisit = { from: string; to: string; title: string };
export type Customer = {
  lineUserId: string;
  displayName: string;
  name: string;
  phone: string;
  status: FriendStatus;
  followedAt: string | null;
  /** 参加回数（日が過ぎた申し込み） */
  visits: number;
  firstVisit: string | null;
  lastVisit: string | null;
  /** これからの予約（日付の早い順） */
  upcoming: CustomerVisit[];
  /** 受けたレッスン（メニュー名、なければイベント名）と回数 */
  lessons: { title: string; count: number }[];
  /** 流入経路（その経路から友だちになった。なければ空） */
  route: string;
  tags: string[];
  memo: string;
};

function todayJst(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
const ymd = (v: unknown): string | null => (v == null ? null : String(v).slice(0, 10));

function asTags(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

async function customerList(proId: number): Promise<{ connected: boolean; customers: Customer[] }> {
  const sql = db();
  const [channel, friends, apps, metas, routes] = await Promise.all([
    sql`SELECT 1 FROM pro_line_channel WHERE pro_id = ${proId}`,
    sql`SELECT line_user_id, display_name, followed_at, blocked_at FROM pro_line_friend WHERE pro_id = ${proId}`,
    // 日付は日本時間。ループ設定の枠は枠の日、それ以外はイベントの期間
    sql`
      SELECT a.line_user_id, a.name, a.phone, a.status, a.created_at,
             COALESCE(to_char(a.slot_start AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD'), to_char(e.start_date, 'YYYY-MM-DD')) AS day_from,
             COALESCE(to_char(a.slot_start AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD'), to_char(e.end_date, 'YYYY-MM-DD')) AS day_to,
             COALESCE(NULLIF(l.title, ''), e.event_name) AS title
      FROM pro_application a
      JOIN pro_event e ON e.id = a.event_id
      LEFT JOIN pro_lesson l ON l.id = e.lesson_id
      WHERE a.pro_id = ${proId} AND a.line_user_id IS NOT NULL AND a.purged_at IS NULL
      ORDER BY a.created_at`,
    sql`SELECT line_user_id, tags, memo FROM pro_line_customer WHERE pro_id = ${proId}`,
    firstRoutes(proId),
  ]);

  const today = todayJst();
  const map = new Map<string, Customer>();
  const get = (id: string): Customer => {
    let c = map.get(id);
    if (!c) {
      c = { lineUserId: id, displayName: "", name: "", phone: "", status: "notFriend", followedAt: null, visits: 0, firstVisit: null, lastVisit: null, upcoming: [], lessons: [], route: "", tags: [], memo: "" };
      map.set(id, c);
    }
    return c;
  };

  for (const f of friends) {
    const c = get(String(f.line_user_id));
    c.displayName = String(f.display_name ?? "");
    c.status = f.blocked_at ? "blocked" : "friend";
    c.followedAt = f.followed_at ? new Date(f.followed_at as string).toISOString() : null;
  }
  const lessonCount = new Map<string, Map<string, number>>();
  for (const a of apps) {
    const c = get(String(a.line_user_id));
    // 名前と電話は新しい申し込みのもの（古い順に並べているので上書きでよい）
    if (a.name) c.name = String(a.name);
    if (a.phone) c.phone = String(a.phone);
    if (a.status !== "accepted") continue;
    const from = ymd(a.day_from);
    const to = ymd(a.day_to) ?? from;
    if (!from || !to) continue;
    const title = String(a.title ?? "");
    if (to < today) {
      c.visits += 1;
      if (!c.firstVisit || from < c.firstVisit) c.firstVisit = from;
      if (!c.lastVisit || to > c.lastVisit) c.lastVisit = to;
      const m = lessonCount.get(c.lineUserId) ?? new Map<string, number>();
      m.set(title, (m.get(title) ?? 0) + 1);
      lessonCount.set(c.lineUserId, m);
    } else {
      c.upcoming.push({ from, to, title });
    }
  }
  for (const m of metas) {
    const id = String(m.line_user_id);
    const c = map.get(id);
    if (!c) continue; // 友だちでも申込者でもなくなった人（ふつうは起きない）は出さない
    c.tags = asTags(m.tags);
    c.memo = String(m.memo ?? "");
  }
  for (const c of map.values()) {
    c.route = routes.get(c.lineUserId) ?? "";
    c.upcoming.sort((x, y) => x.from.localeCompare(y.from));
    const m = lessonCount.get(c.lineUserId);
    c.lessons = m ? [...m.entries()].map(([title, count]) => ({ title, count })).sort((x, y) => y.count - x.count || x.title.localeCompare(y.title)) : [];
  }
  const customers = [...map.values()]
    .sort((x, y) => (y.lastVisit ?? "").localeCompare(x.lastVisit ?? "") || (y.followedAt ?? "").localeCompare(x.followedAt ?? ""))
    .slice(0, MAX_CUSTOMERS);
  return { connected: channel.length > 0, customers };
}

/** このプロのお客さん（友だちか、LINE で申し込んだ人）か */
async function isCustomer(proId: number, lineUserId: string): Promise<boolean> {
  const rows = await db()`
    SELECT 1 FROM pro_line_friend WHERE pro_id = ${proId} AND line_user_id = ${lineUserId}
    UNION ALL
    SELECT 1 FROM pro_application WHERE pro_id = ${proId} AND line_user_id = ${lineUserId} AND purged_at IS NULL
    LIMIT 1`;
  return rows.length > 0;
}

function parseTags(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length > MAX_CUSTOMER_TAGS) return null;
  const out: string[] = [];
  for (const x of v) {
    if (typeof x !== "string") return null;
    const t = x.replace(/[\r\n\t]/g, " ").trim();
    if (!t || t.length > MAX_CUSTOMER_TAG) return null;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

export async function runCustomerAction(proId: number, action: CustomerAction, body: Body | null): Promise<Result> {
  switch (action) {
    case "getCustomerList":
      return ok(await customerList(proId));
    case "updCustomer": {
      const b = body ?? {};
      const lineUserId = typeof b.lineUserId === "string" ? b.lineUserId : "";
      if (!USER_ID.test(lineUserId)) return inputError("lineUserId");
      const tags = parseTags(b.tags);
      if (!tags) return inputError("customerTags");
      if (b.memo != null && typeof b.memo !== "string") return inputError("customerMemo");
      const memo = typeof b.memo === "string" ? b.memo.trim() : "";
      if (memo.length > MAX_CUSTOMER_MEMO) return inputError("customerMemo");
      // 公式 LINE をつないでいない間は見るだけ
      const channel = await db()`SELECT 1 FROM pro_line_channel WHERE pro_id = ${proId}`;
      if (channel.length === 0) return { status: 400, data: { errorCode: "lineNotConnected" } };
      if (!(await isCustomer(proId, lineUserId))) return inputError("lineUserId");
      await db()`
        INSERT INTO pro_line_customer (pro_id, line_user_id, tags, memo)
        VALUES (${proId}, ${lineUserId}, ${JSON.stringify(tags)}::jsonb, ${memo || null})
        ON CONFLICT (pro_id, line_user_id) DO UPDATE SET tags = EXCLUDED.tags, memo = EXCLUDED.memo, updated_at = now()`;
      return ok({ lineUserId, tags, memo });
    }
  }
}
