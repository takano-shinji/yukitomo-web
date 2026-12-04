import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";
import { openSecret } from "./secretBox";
import { areaTarget, asHiddenItems, DEFAULT_QUESTION_KEYWORD, RICH_MENU_HEIGHT, RICH_MENU_WIDTH, richMenuAreas, type RichMenuArea, type RichMenuItemKey } from "./richMenu";
import { renderRichMenuImage } from "./richMenuImage";
import type { SnsKey } from "./shared";

/**
 * 公式 LINE のリッチメニューを雪ともが設定する（雪とも公式 LINE リッチメニュー）。
 *
 * LINE で全員に出るメニューの優先順位は「API で設定したメニュー」＞「LINE Official Account Manager で作ったメニュー」。
 * - 雪とも公式: 雪ともが API でメニューを作って全員に出す（オリジナルは消えず後ろに隠れる）
 * - オリジナル: 雪ともが作ったものを外す → LINE が Official Account Manager のメニューに戻す
 * 雪ともが作ったメニューには名前 OUR_NAME を付け、外すときはその名前のものだけ消す。
 * メニューの設定は送信数に数えない（無料）。
 */

const OUR_NAME = "yukitomo-official";
const CHAT_BAR_TEXT = "メニュー";
const API = "https://api.line.me";
const API_DATA = "https://api-data.line.me";

export type RichMenuMode = "yukitomo" | "original";
export const asRichMenuMode = (v: unknown): RichMenuMode => (v === "yukitomo" ? "yukitomo" : "original");

/** richMenuAreas に渡す材料（lib/pro/service.ts の richMenuModel が作る） */
export type RichMenuInput = { accountId: string; hasShop: boolean; menuSns: { key: SnsKey; url: string }[]; hidden: RichMenuItemKey[]; questionKeyword: string; liffId: string | null };

class LineApiError extends Error {
  constructor(public readonly code: "lineTokenInvalid" | "lineUnavailable") {
    super(code);
  }
}

async function call(token: string, method: string, url: string, body?: BodyInit, contentType = "application/json"): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { "Content-Type": contentType } : {}) },
      body,
      cache: "no-store",
    });
  } catch {
    throw new LineApiError("lineUnavailable");
  }
  if (res.status === 401 || res.status === 403) throw new LineApiError("lineTokenInvalid");
  // 全員向けメニューが設定されていないときの取得は 404
  if (res.status === 404) return null;
  if (!res.ok) throw new LineApiError("lineUnavailable");
  const text = await res.text();
  return text ? JSON.parse(text) : {};
}

/** 雪ともが作ったメニューの ID（名前で見分ける） */
async function ourMenuIds(token: string): Promise<string[]> {
  const j = (await call(token, "GET", `${API}/v2/bot/richmenu/list`)) as { richmenus?: { richMenuId?: unknown; name?: unknown }[] } | null;
  return (j?.richmenus ?? []).filter((m) => m.name === OUR_NAME && typeof m.richMenuId === "string").map((m) => m.richMenuId as string);
}

async function defaultMenuId(token: string): Promise<string | null> {
  const j = (await call(token, "GET", `${API}/v2/bot/user/all/richmenu`)) as { richMenuId?: unknown } | null;
  return typeof j?.richMenuId === "string" ? j.richMenuId : null;
}

/**
 * 雪ともが作ったメニューをすべて外して消す（keep は残す）。
 * 全員向けが雪ともの物なら、先に全員向けを外す（ほかのツールが設定したものには触らない）。
 */
async function removeOurMenus(token: string, keep?: string): Promise<void> {
  const ours = (await ourMenuIds(token)).filter((id) => id !== keep);
  if (ours.length === 0) return;
  const current = await defaultMenuId(token);
  if (current && ours.includes(current)) await call(token, "DELETE", `${API}/v2/bot/user/all/richmenu`);
  for (const id of ours) await call(token, "DELETE", `${API}/v2/bot/richmenu/${encodeURIComponent(id)}`);
}

/** LINE に送る押せる場所 */
function lineAreas(areas: RichMenuArea[], publicPageUrl: string) {
  return areas.map((a) => ({
    bounds: { x: a.x, y: a.y, width: a.w, height: a.h },
    action:
      a.action.type === "message"
        ? // 「ご質問・ご相談」: 押すとキーボードが開き、打つ欄にキーワードが入る（LINE 12.6.0 以降のスマホ）
          { type: "postback", label: a.title.slice(0, 20), data: "yukitomo=question", inputOption: "openKeyboard", fillInText: `${a.action.text}\n` }
        : { type: "uri", label: a.title.slice(0, 20), uri: areaTarget(a, publicPageUrl) },
  }));
}

type SyncResult = { ok: true } | { ok: false; errorCode: string };

async function saveResult(proId: number, r: { richMenuId: string | null; hash: string | null } | { errorCode: string }): Promise<void> {
  if ("errorCode" in r) {
    await db()`UPDATE pro_line_rich_menu SET last_error = ${r.errorCode}, updated_at = now() WHERE pro_id = ${proId}`;
  } else {
    await db()`
      UPDATE pro_line_rich_menu SET rich_menu_id = ${r.richMenuId}, applied_hash = ${r.hash}, applied_at = now(), last_error = NULL, updated_at = now()
      WHERE pro_id = ${proId}`;
  }
}

/**
 * 今の設定を LINE に反映する。
 * - 公式 LINE とつないでいなければ何もしない
 * - 雪とも公式: 中身（行き先のサイト・押せる場所・文字）が前と同じなら作り直さない（force で作り直す）
 * - オリジナル: 雪ともが作ったメニューを外して消す
 * origin は公開ページのサイト（https のときだけ。手元の http からは反映しない）。
 */
export async function syncRichMenu(proId: number, input: RichMenuInput, origin: string, force = false): Promise<SyncResult> {
  const sql = db();
  const rows = await sql`
    SELECT c.access_token, m.mode, m.rich_menu_id, m.applied_hash
    FROM pro_line_channel c LEFT JOIN pro_line_rich_menu m ON m.pro_id = c.pro_id
    WHERE c.pro_id = ${proId}`;
  const ch = rows[0];
  if (!ch) return { ok: false, errorCode: "lineNotConnected" };
  await sql`INSERT INTO pro_line_rich_menu (pro_id) VALUES (${proId}) ON CONFLICT (pro_id) DO NOTHING`;
  const token = openSecret(String(ch.access_token));
  if (!token) {
    await saveResult(proId, { errorCode: "tokenKeyMissing" });
    return { ok: false, errorCode: "tokenKeyMissing" };
  }
  const mode = asRichMenuMode(ch.mode);
  const areas = mode === "yukitomo" ? richMenuAreas(input) : [];

  try {
    // オリジナル、または全部の項目を消したとき: 雪ともの物を外す
    if (areas.length === 0) {
      if (!force && ch.rich_menu_id == null && ch.applied_hash === `none:${mode}`) return { ok: true };
      await removeOurMenus(token);
      await saveResult(proId, { richMenuId: null, hash: `none:${mode}` });
      return { ok: true };
    }

    if (!/^https:\/\/[^/]+$/.test(origin)) {
      await saveResult(proId, { errorCode: "richMenuHttpsOnly" });
      return { ok: false, errorCode: "richMenuHttpsOnly" };
    }
    const publicPageUrl = `${origin}/pros/${input.accountId}`;
    const body = {
      size: { width: RICH_MENU_WIDTH, height: RICH_MENU_HEIGHT },
      selected: true,
      name: OUR_NAME,
      chatBarText: CHAT_BAR_TEXT,
      areas: lineAreas(areas, publicPageUrl),
    };
    const hash = createHash("sha256")
      .update(JSON.stringify({ body, titles: areas.map((a) => [a.key, a.title, a.sub]) }))
      .digest("hex");
    if (!force && ch.rich_menu_id && ch.applied_hash === hash) return { ok: true };

    const image = await renderRichMenuImage(areas);
    if (!image) {
      await saveResult(proId, { errorCode: "fontUnavailable" });
      return { ok: false, errorCode: "fontUnavailable" };
    }
    const png = await image.arrayBuffer();

    const created = (await call(token, "POST", `${API}/v2/bot/richmenu`, JSON.stringify(body))) as { richMenuId?: unknown } | null;
    const newId = typeof created?.richMenuId === "string" ? created.richMenuId : null;
    if (!newId) throw new LineApiError("lineUnavailable");
    try {
      await call(token, "POST", `${API_DATA}/v2/bot/richmenu/${encodeURIComponent(newId)}/content`, png, "image/png");
      await call(token, "POST", `${API}/v2/bot/user/all/richmenu/${encodeURIComponent(newId)}`);
    } catch (e) {
      // 途中で失敗したら、作りかけのメニューを消す（前のメニューはそのまま）
      await call(token, "DELETE", `${API}/v2/bot/richmenu/${encodeURIComponent(newId)}`).catch(() => undefined);
      throw e;
    }
    // 新しいものに切り替えてから、前のもの（と、取り残しがあればそれも）を消す
    await removeOurMenus(token, newId);
    await saveResult(proId, { richMenuId: newId, hash });
    return { ok: true };
  } catch (e) {
    const errorCode = e instanceof LineApiError ? e.code : "lineUnavailable";
    await saveResult(proId, { errorCode });
    return { ok: false, errorCode };
  }
}

/** つなぎを外す前に、雪ともが作ったメニューを LINE から外す（失敗しても外すのは止めない） */
export async function removeRichMenuBeforeDisconnect(proId: number): Promise<void> {
  const rows = await db()`SELECT access_token FROM pro_line_channel WHERE pro_id = ${proId}`;
  const token = rows[0] ? openSecret(String(rows[0].access_token)) : null;
  if (token) await removeOurMenus(token).catch(() => undefined);
  await db()`UPDATE pro_line_rich_menu SET mode = 'original', rich_menu_id = NULL, applied_hash = NULL, updated_at = now() WHERE pro_id = ${proId}`;
}

/** 管理画面に出す、リッチメニューの設定と反映の状態 */
export async function richMenuSettings(proId: number) {
  const rows = await db()`
    SELECT m.mode, m.hidden, m.last_error, m.question_keyword,
           to_char(m.applied_at AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI') AS applied_at,
           (c.pro_id IS NOT NULL) AS connected
    FROM (SELECT ${proId}::int AS pro_id) p
    LEFT JOIN pro_line_rich_menu m ON m.pro_id = p.pro_id
    LEFT JOIN pro_line_channel c ON c.pro_id = p.pro_id`;
  const r = rows[0] ?? {};
  return {
    mode: asRichMenuMode(r.mode),
    hidden: asHiddenItems(r.hidden),
    connected: Boolean(r.connected),
    appliedAt: (r.applied_at as string | null) ?? null,
    lastError: (r.last_error as string | null) ?? null,
    questionKeyword: (r.question_keyword as string | null) || DEFAULT_QUESTION_KEYWORD,
  };
}

/** 設定を保存する（中身の確認は呼ぶ側で済ませる） */
export async function saveRichMenuSettings(
  proId: number,
  s: { mode?: RichMenuMode; hidden?: RichMenuItemKey[]; questionKeyword?: string },
): Promise<void> {
  await db()`
    INSERT INTO pro_line_rich_menu (pro_id, mode, hidden, question_keyword)
    VALUES (${proId}, ${s.mode ?? "original"}, ${JSON.stringify(s.hidden ?? [])}::jsonb, ${s.questionKeyword ?? null})
    ON CONFLICT (pro_id) DO UPDATE SET
      mode = COALESCE(${s.mode ?? null}, pro_line_rich_menu.mode),
      hidden = COALESCE(${s.hidden ? JSON.stringify(s.hidden) : null}::jsonb, pro_line_rich_menu.hidden),
      question_keyword = COALESCE(${s.questionKeyword ?? null}, pro_line_rich_menu.question_keyword),
      updated_at = now()`;
}
