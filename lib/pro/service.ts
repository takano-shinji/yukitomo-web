import "server-only";
import { cache } from "react";
import { db } from "./db";
import { isProduct, LESSON_COLORS, MAX_LESSON_IMAGES, PRODUCT_TYPE, type ApplyField, type ProCalendar, type ProCalendarSchedule, type ProFaq, type ProLesson, type ProPublicPage } from "./shared";
import { isOwnImageUrl } from "./blob";
import { skiAreaName } from "./skiAreas";
import { YOUTUBE_URL } from "./youtube";

/**
 * プロ機能のサーバー側の処理（Neon）。
 * 入力チェックとエラーの形は、以前の yukitomo_api（WebProController）と同じにしてある。
 * エラーは { errorCode, field? } と HTTP ステータスで返す。
 */

export type Result = { status: number; data: unknown };
const ok = (data: unknown): Result => ({ status: 200, data });
const inputError = (field: string): Result => ({ status: 400, data: { errorCode: "invalidInput", field } });
const error = (errorCode: string, status = 400): Result => ({ status, data: { errorCode } });

const RECEIVER_URL = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{10,200}\/exec$/;
const LINE_URL = /^https:\/\/(lin\.ee|line\.me|page\.line\.me)\/[A-Za-z0-9_@%/?=&.~-]{1,200}$/;
const VIDEO_URL = YOUTUBE_URL;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_APPLY_FIELDS = 20;
const MAX_LABEL_LEN = 50;
const MAX_CAPACITY = 9999;
const MAX_FAQ = 20;
const MAX_LESSONS = 50;
const MAX_IMAGES = MAX_LESSON_IMAGES;
const MAX_LIST_ITEMS = 10; // 特長・セット内容の行数
const MAX_LIST_ITEM_LEN = 100;
const COLOR_SET = new Set(LESSON_COLORS.map((c) => c.value));

// ---------------------------------------------------------------------------
// 小物
// ---------------------------------------------------------------------------

type Body = Record<string, unknown>;

function str(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t;
}
function tooLong(v: unknown, max: number): boolean {
  return typeof v === "string" && v.trim().length > max;
}
function positiveInt(v: unknown): number | null {
  const s = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : "";
  if (!/^[0-9]{1,9}$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}
/** 実在する日付か（2026-02-30 などをはじく） */
function isValidDate(s: string): boolean {
  if (!YMD.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}
function todayJst(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function asFields(v: unknown): ApplyField[] {
  return Array.isArray(v)
    ? v.filter((f) => f && typeof f.label === "string").map((f) => ({ label: f.label, required: Boolean(f.required) }))
    : [];
}
function asFaq(v: unknown): ProFaq[] {
  return Array.isArray(v) ? v.filter((f) => f && typeof f.q === "string" && typeof f.a === "string").map((f) => ({ q: f.q, a: f.a })) : [];
}

// ---------------------------------------------------------------------------
// プロ（ログイン中の人）
// ---------------------------------------------------------------------------

export type ProMe = { id: number; name: string };

/** ログインした Google のメールから、登録済みで有効なプロを探す。いなければ null */
export async function findProByEmail(email: string | null | undefined): Promise<ProMe | null> {
  const e = (email ?? "").trim().toLowerCase();
  if (!e) return null;
  const rows = await db()`SELECT id, display_name FROM pro_account WHERE google_email = ${e} AND is_active`;
  return rows[0] ? { id: rows[0].id as number, name: rows[0].display_name as string } : null;
}

// ---------------------------------------------------------------------------
// イベント
// ---------------------------------------------------------------------------

type EventRow = Record<string, unknown>;

/** イベントを読むときの共通の列（日付は文字列で返す。Date にするとずれるため） */
async function selectEvents(where: { proId: number; from?: string; to?: string; id?: number; openOnly?: boolean }): Promise<EventRow[]> {
  const sql = db();
  return sql`
    SELECT e.id, e.event_name, to_char(e.start_date, 'YYYY-MM-DD') AS start_date, to_char(e.end_date, 'YYYY-MM-DD') AS end_date,
           e.ski_area_id, e.free_ski_area_name, e.contact_address, e.is_open, e.comment, e.capacity,
           e.apply_fields, e.payment_type, e.payment_note,
           l.id AS lesson_id, l.title AS lesson_title, l.color AS lesson_color
    FROM pro_event e
    LEFT JOIN pro_lesson l ON l.id = e.lesson_id AND NOT l.deleted
    WHERE e.pro_id = ${where.proId}
      AND (${where.id ?? null}::int IS NULL OR e.id = ${where.id ?? null})
      AND (${where.to ?? null}::date IS NULL OR e.start_date <= ${where.to ?? null}::date)
      AND (${where.from ?? null}::date IS NULL OR e.end_date >= ${where.from ?? null}::date)
      AND (${where.openOnly ?? false} = false OR e.is_open)
    ORDER BY e.start_date, e.id`;
}

/** 管理画面・公開ページ共通のイベントの形（以前の WebProScheduleModel と同じ） */
function toSchedule(r: EventRow) {
  const s = {
    id: String(r.id),
    eventName: String(r.event_name),
    startDate: String(r.start_date),
    endDate: String(r.end_date),
    skiAreaId: r.ski_area_id == null ? undefined : String(r.ski_area_id),
    skiAreaName: skiAreaName(r.ski_area_id as number | null),
    freeSkiAreaName: (r.free_ski_area_name as string) ?? "",
    contactAddress: (r.contact_address as string) ?? "",
    isOpen: Boolean(r.is_open),
    comment: (r.comment as string) ?? "",
    capacity: r.capacity == null ? undefined : Number(r.capacity),
    lessonId: r.lesson_id == null ? undefined : String(r.lesson_id),
    lessonTitle: (r.lesson_title as string) ?? undefined,
    lessonColor: (r.lesson_color as string) ?? undefined,
    // 今シーズンはグループ（アプリ）とつながないので、いつも「誰でも」
    visibility: "event" as const,
    applyFields: asFields(r.apply_fields),
    paymentType: Number(r.payment_type ?? 0),
    paymentNote: (r.payment_note as string) ?? "",
  };
  return s;
}

type ParsedEvent = {
  eventName: string;
  start: string;
  end: string;
  skiAreaId: number;
  freeSkiAreaName: string | null;
  contactAddress: string | null;
  comment: string | null;
  isOpen: boolean;
  capacity: number | null;
  lessonId: number | null;
  applyFields: ApplyField[];
  paymentType: number;
  paymentNote: string | null;
};

async function validateEvent(proId: number, b: Body | null): Promise<ParsedEvent | Result> {
  if (!b || typeof b !== "object") return inputError("body");
  const eventName = str(b.eventName);
  if (!eventName || eventName.length > 255) return inputError("eventName");
  const start = typeof b.startDate === "string" ? b.startDate : "";
  if (!isValidDate(start)) return inputError("startDate");
  const end = typeof b.endDate === "string" ? b.endDate : "";
  if (!isValidDate(end)) return inputError("endDate");
  if (end < start) return error("invalidScheduleDate");

  const skiAreaId = positiveInt(b.skiAreaId);
  if (skiAreaId == null || !skiAreaName(skiAreaId)) return inputError("skiAreaId");
  if (tooLong(b.freeSkiAreaName, 255)) return inputError("freeSkiAreaName");
  if (tooLong(b.contactAddress, 255)) return inputError("contactAddress");
  if (tooLong(b.comment, 2000)) return inputError("comment");

  let capacity: number | null = null;
  if (b.capacity != null && b.capacity !== "") {
    if (typeof b.capacity !== "number" || !Number.isInteger(b.capacity) || b.capacity < 1 || b.capacity > MAX_CAPACITY) {
      return inputError("capacity");
    }
    capacity = b.capacity;
  }

  const paymentType = b.paymentType == null ? 0 : b.paymentType;
  if (typeof paymentType !== "number" || ![0, 1, 2].includes(paymentType)) return inputError("paymentType");
  if (tooLong(b.paymentNote, 255)) return inputError("paymentNote");

  const inFields = Array.isArray(b.applyFields) ? b.applyFields : b.applyFields == null ? [] : null;
  if (!inFields || inFields.length > MAX_APPLY_FIELDS) return inputError("applyFields");
  const labels = new Set<string>();
  const applyFields: ApplyField[] = [];
  for (const f of inFields) {
    const label = f && typeof f === "object" ? str((f as Body).label) : null;
    if (!label || label.length > MAX_LABEL_LEN || labels.has(label)) return inputError("applyFields");
    labels.add(label);
    applyFields.push({ label, required: Boolean((f as Body).required) });
  }

  let lessonId: number | null = null;
  if (str(b.lessonId)) {
    lessonId = positiveInt(b.lessonId);
    if (lessonId == null) return inputError("lessonId");
    const found = await db()`
      SELECT 1 FROM pro_lesson WHERE id = ${lessonId} AND pro_id = ${proId} AND NOT deleted AND coalesce(lesson_type, '') <> ${PRODUCT_TYPE}`;
    if (found.length === 0) return inputError("lessonId");
  }

  return {
    eventName,
    start,
    end,
    skiAreaId,
    freeSkiAreaName: str(b.freeSkiAreaName),
    contactAddress: str(b.contactAddress),
    comment: str(b.comment),
    isOpen: b.isOpen !== false,
    capacity,
    lessonId,
    applyFields,
    paymentType,
    paymentNote: str(b.paymentNote),
  };
}

async function getOwnEvent(proId: number, id: unknown): Promise<EventRow | null> {
  const eventId = positiveInt(id);
  if (eventId == null) return null;
  return (await selectEvents({ proId, id: eventId }))[0] ?? null;
}

// ---------------------------------------------------------------------------
// レッスン・ページ
// ---------------------------------------------------------------------------

async function lessonList(proId: number): Promise<ProLesson[]> {
  const rows = await db()`
    SELECT id, title, lesson_type, description, place, time_text, target, price_text, sort, color, reply_template,
           payment_method, payment_url, images, video_url, features, includes, sold_out
    FROM pro_lesson WHERE pro_id = ${proId} AND NOT deleted ORDER BY sort, id`;
  return rows.map((r) => ({
    id: String(r.id),
    title: r.title,
    lessonType: r.lesson_type ?? "",
    description: r.description ?? "",
    place: r.place ?? "",
    timeText: r.time_text ?? "",
    target: r.target ?? "",
    priceText: r.price_text ?? "",
    sort: r.sort,
    color: r.color ?? "",
    replyTemplate: r.reply_template ?? "",
    paymentMethod: r.payment_method ?? "",
    paymentUrl: r.payment_url ?? "",
    images: asStrings(r.images),
    videoUrl: r.video_url ?? "",
    features: asStrings(r.features),
    includes: asStrings(r.includes),
    soldOut: r.sold_out === true,
  }));
}

type ParsedLesson = {
  title: string;
  lessonType: string | null;
  description: string | null;
  place: string | null;
  timeText: string | null;
  target: string | null;
  priceText: string | null;
  sort: number;
  color: string | null;
  replyTemplate: string | null;
  paymentMethod: string | null;
  paymentUrl: string | null;
  images: string[];
  videoUrl: string | null;
  features: string[];
  includes: string[];
  soldOut: boolean;
};

function asStrings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

/** 文字列の配列として受け取る（空の行は捨てる）。形がおかしい・多すぎるときは null */
function stringList(v: unknown, maxItems: number, maxLen: number): string[] | null {
  if (v == null) return [];
  if (!Array.isArray(v)) return null;
  const list: string[] = [];
  for (const x of v) {
    if (typeof x !== "string") return null;
    const t = x.trim();
    if (t === "") continue;
    if (t.length > maxLen) return null;
    list.push(t);
  }
  return list.length > maxItems ? null : list;
}

/** 決済ページの URL として受け付けてよいか（https で、ちゃんとした URL の形） */
function isPaymentUrl(v: string): boolean {
  if (v.length > 500 || !/^https:\/\//.test(v)) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && u.hostname.includes(".");
  } catch {
    return false;
  }
}

function validateLesson(proId: number, b: Body | null): ParsedLesson | Result {
  if (!b || typeof b !== "object") return inputError("body");
  const title = str(b.title);
  if (!title || title.length > 255) return inputError("title");
  if (tooLong(b.lessonType, 50)) return inputError("lessonType");
  if (tooLong(b.description, 2000)) return inputError("description");
  if (tooLong(b.place, 255)) return inputError("place");
  if (tooLong(b.timeText, 255)) return inputError("timeText");
  if (tooLong(b.target, 255)) return inputError("target");
  if (tooLong(b.priceText, 1000)) return inputError("priceText");
  if (tooLong(b.replyTemplate, 2000)) return inputError("replyTemplate");
  const sort = b.sort == null ? 0 : b.sort;
  if (typeof sort !== "number" || !Number.isInteger(sort) || sort < 0 || sort > 999) return inputError("sort");
  const color = str(b.color)?.toLowerCase() ?? null;
  if (color && !COLOR_SET.has(color)) return inputError("color");
  // 画像は、そのプロがアップロードしたものだけ。重なりは1つにまとめる
  const images = stringList(b.images, MAX_IMAGES, 500);
  if (!images || images.some((u) => !isOwnImageUrl(proId, u))) return inputError("images");
  const uniqueImages = [...new Set(images)];
  const videoUrl = str(b.videoUrl);
  if (videoUrl && !VIDEO_URL.test(videoUrl)) return inputError("videoUrl");

  // 物販: 時間・場所・色・返信文は使わない。支払い方法と決済リンクを持つ
  const product = isProduct({ lessonType: str(b.lessonType) ?? "" });
  let paymentMethod: string | null = null;
  let paymentUrl: string | null = null;
  if (product) {
    // 支払い方法は今は「支払いリンク」だけなので、選ばせずに決める
    paymentMethod = "link";
    paymentUrl = str(b.paymentUrl);
    if (!paymentUrl || !isPaymentUrl(paymentUrl)) return inputError("paymentUrl");
    const features = stringList(b.features, MAX_LIST_ITEMS, MAX_LIST_ITEM_LEN);
    if (!features) return inputError("features");
    const includes = stringList(b.includes, MAX_LIST_ITEMS, MAX_LIST_ITEM_LEN);
    if (!includes) return inputError("includes");
    return {
      title,
      lessonType: str(b.lessonType),
      description: str(b.description),
      place: null,
      timeText: null,
      target: null,
      priceText: str(b.priceText),
      sort,
      color: null,
      replyTemplate: null,
      paymentMethod,
      paymentUrl,
      images: uniqueImages,
      videoUrl,
      features,
      includes,
      soldOut: b.soldOut === true,
    };
  }
  return {
    title,
    lessonType: str(b.lessonType),
    description: str(b.description),
    place: str(b.place),
    timeText: str(b.timeText),
    target: str(b.target),
    priceText: str(b.priceText),
    sort,
    color,
    replyTemplate: str(b.replyTemplate),
    paymentMethod: null,
    paymentUrl: null,
    images: uniqueImages,
    videoUrl,
    features: [],
    includes: [],
    soldOut: false,
  };
}

async function pageModel(proId: number) {
  const rows = await db()`
    SELECT activity_area, career, greeting, video_url, line_url, faq, default_reply_template FROM pro_account WHERE id = ${proId}`;
  const r = rows[0] ?? {};
  return {
    activityArea: r.activity_area ?? "",
    career: r.career ?? "",
    greeting: r.greeting ?? "",
    videoUrl: r.video_url ?? "",
    lineUrl: r.line_url ?? "",
    faq: asFaq(r.faq),
    defaultReplyTemplate: r.default_reply_template ?? "",
  };
}

// ---------------------------------------------------------------------------
// 管理画面の操作（/api/pro/<action>）
// ---------------------------------------------------------------------------

export const PRO_ACTIONS = {
  getSetting: "GET",
  updReceiverUrl: "POST",
  getScheduleList: "GET",
  getRecentScheduleList: "GET",
  getSchedule: "GET",
  regSchedule: "POST",
  updSchedule: "POST",
  delSchedule: "POST",
  getMyGroupList: "GET",
  openSchedule: "POST",
  getPage: "GET",
  updPage: "POST",
  getLessonList: "GET",
  regLesson: "POST",
  updLesson: "POST",
  delLesson: "POST",
} as const;
export type ProAction = keyof typeof PRO_ACTIONS;

export async function runProAction(proId: number, action: ProAction, query: URLSearchParams, body: Body | null): Promise<Result> {
  const sql = db();
  switch (action) {
    case "getSetting": {
      const rows = await sql`SELECT receiver_url FROM pro_account WHERE id = ${proId}`;
      return ok({ receiverUrl: rows[0]?.receiver_url ?? undefined });
    }
    case "updReceiverUrl": {
      const url = str(body?.receiverUrl);
      if (url && !RECEIVER_URL.test(url)) return inputError("receiverUrl");
      await sql`UPDATE pro_account SET receiver_url = ${url}, updated_at = now() WHERE id = ${proId}`;
      return ok({ receiverUrl: url ?? undefined });
    }
    case "getScheduleList": {
      const month = query.get("month") ?? "";
      if (!MONTH.test(month)) return inputError("month");
      const { from, to } = monthRange(month);
      return ok({ scheduleList: (await selectEvents({ proId, from, to })).map(toSchedule) });
    }
    case "getRecentScheduleList": {
      const all = await selectEvents({ proId });
      return ok({ scheduleList: all.slice(-50).reverse().map(toSchedule) });
    }
    case "getSchedule": {
      const r = await getOwnEvent(proId, query.get("id"));
      return r ? ok(toSchedule(r)) : error("invalidScheduleId");
    }
    case "regSchedule": {
      const p = await validateEvent(proId, body);
      if ("status" in p) return p;
      const rows = await sql`
        INSERT INTO pro_event (pro_id, event_name, start_date, end_date, ski_area_id, free_ski_area_name, contact_address,
                               is_open, comment, capacity, lesson_id, apply_fields, payment_type, payment_note)
        VALUES (${proId}, ${p.eventName}, ${p.start}, ${p.end}, ${p.skiAreaId}, ${p.freeSkiAreaName}, ${p.contactAddress},
                ${p.isOpen}, ${p.comment}, ${p.capacity}, ${p.lessonId}, ${JSON.stringify(p.applyFields)}::jsonb,
                ${p.paymentType}, ${p.paymentNote})
        RETURNING id`;
      const saved = await getOwnEvent(proId, rows[0].id);
      return ok(toSchedule(saved!));
    }
    case "updSchedule": {
      const current = await getOwnEvent(proId, body?.id);
      if (!current) return error("invalidScheduleId");
      const p = await validateEvent(proId, body);
      if ("status" in p) return p;
      await sql`
        UPDATE pro_event SET event_name = ${p.eventName}, start_date = ${p.start}, end_date = ${p.end}, ski_area_id = ${p.skiAreaId},
               free_ski_area_name = ${p.freeSkiAreaName}, contact_address = ${p.contactAddress}, is_open = ${p.isOpen},
               comment = ${p.comment}, capacity = ${p.capacity}, lesson_id = ${p.lessonId},
               apply_fields = ${JSON.stringify(p.applyFields)}::jsonb, payment_type = ${p.paymentType},
               payment_note = ${p.paymentNote}, updated_at = now()
        WHERE id = ${current.id as number} AND pro_id = ${proId}`;
      const saved = await getOwnEvent(proId, current.id);
      return ok(toSchedule(saved!));
    }
    case "delSchedule": {
      const current = await getOwnEvent(proId, query.get("id"));
      if (!current) return error("invalidScheduleId");
      await sql`DELETE FROM pro_event WHERE id = ${current.id as number} AND pro_id = ${proId}`;
      return ok({});
    }
    case "getMyGroupList":
      // 今シーズンはアプリのグループとつながない
      return ok({ groupList: [] });
    case "openSchedule": {
      // メンバー先行がないので、いつもすでに一般公開。今の状態をそのまま返す
      const current = await getOwnEvent(proId, query.get("id"));
      return current ? ok(toSchedule(current)) : error("invalidScheduleId");
    }
    case "getPage":
      return ok(await pageModel(proId));
    case "updPage": {
      const b = body;
      if (!b || typeof b !== "object") return inputError("body");
      if (tooLong(b.activityArea, 255)) return inputError("activityArea");
      if (tooLong(b.career, 2000)) return inputError("career");
      if (tooLong(b.greeting, 2000)) return inputError("greeting");
      if (tooLong(b.defaultReplyTemplate, 2000)) return inputError("defaultReplyTemplate");
      const videoUrl = str(b.videoUrl);
      if (videoUrl && !VIDEO_URL.test(videoUrl)) return inputError("videoUrl");
      const lineUrl = str(b.lineUrl);
      if (lineUrl && !LINE_URL.test(lineUrl)) return inputError("lineUrl");
      const inFaq = Array.isArray(b.faq) ? b.faq : b.faq == null ? [] : null;
      if (!inFaq || inFaq.length > MAX_FAQ) return inputError("faq");
      const faq: ProFaq[] = [];
      for (const f of inFaq) {
        const q = f && typeof f === "object" ? str((f as Body).q) : null;
        const a = f && typeof f === "object" ? str((f as Body).a) : null;
        if (!q && !a) continue;
        if (!q || !a || q.length > 100 || a.length > 1000) return inputError("faq");
        faq.push({ q, a });
      }
      await sql`
        UPDATE pro_account SET activity_area = ${str(b.activityArea)}, career = ${str(b.career)}, greeting = ${str(b.greeting)},
               video_url = ${videoUrl}, line_url = ${lineUrl}, faq = ${JSON.stringify(faq)}::jsonb,
               default_reply_template = ${str(b.defaultReplyTemplate)}, updated_at = now()
        WHERE id = ${proId}`;
      return ok(await pageModel(proId));
    }
    case "getLessonList":
      return ok({ lessonList: await lessonList(proId) });
    case "regLesson": {
      const count = await sql`SELECT count(*)::int AS n FROM pro_lesson WHERE pro_id = ${proId} AND NOT deleted`;
      if (count[0].n >= MAX_LESSONS) return inputError("lessonList");
      const p = validateLesson(proId, body);
      if ("status" in p) return p;
      await sql`
        INSERT INTO pro_lesson (pro_id, title, lesson_type, description, place, time_text, target, price_text, sort, color, reply_template,
                                payment_method, payment_url, images, video_url, features, includes, sold_out)
        VALUES (${proId}, ${p.title}, ${p.lessonType}, ${p.description}, ${p.place}, ${p.timeText}, ${p.target}, ${p.priceText},
                ${p.sort}, ${p.color}, ${p.replyTemplate}, ${p.paymentMethod}, ${p.paymentUrl},
                ${JSON.stringify(p.images)}::jsonb, ${p.videoUrl}, ${JSON.stringify(p.features)}::jsonb,
                ${JSON.stringify(p.includes)}::jsonb, ${p.soldOut})`;
      return ok({ lessonList: await lessonList(proId) });
    }
    case "updLesson": {
      const lessonId = positiveInt(body?.id);
      const found = lessonId == null ? [] : await sql`SELECT 1 FROM pro_lesson WHERE id = ${lessonId} AND pro_id = ${proId} AND NOT deleted`;
      if (found.length === 0) return inputError("id");
      const p = validateLesson(proId, body);
      if ("status" in p) return p;
      await sql`
        UPDATE pro_lesson SET title = ${p.title}, lesson_type = ${p.lessonType}, description = ${p.description}, place = ${p.place},
               time_text = ${p.timeText}, target = ${p.target}, price_text = ${p.priceText}, sort = ${p.sort}, color = ${p.color},
               reply_template = ${p.replyTemplate}, payment_method = ${p.paymentMethod}, payment_url = ${p.paymentUrl},
               images = ${JSON.stringify(p.images)}::jsonb, video_url = ${p.videoUrl}, features = ${JSON.stringify(p.features)}::jsonb,
               includes = ${JSON.stringify(p.includes)}::jsonb, sold_out = ${p.soldOut}, updated_at = now()
        WHERE id = ${lessonId} AND pro_id = ${proId}`;
      return ok({ lessonList: await lessonList(proId) });
    }
    case "delLesson": {
      const lessonId = positiveInt(query.get("id"));
      const found = lessonId == null ? [] : await sql`SELECT 1 FROM pro_lesson WHERE id = ${lessonId} AND pro_id = ${proId} AND NOT deleted`;
      if (found.length === 0) return inputError("id");
      await sql`UPDATE pro_lesson SET deleted = true, updated_at = now() WHERE id = ${lessonId} AND pro_id = ${proId}`;
      return ok({ lessonList: await lessonList(proId) });
    }
  }
}

// ---------------------------------------------------------------------------
// 公開ページ（ログイン不要）
// ---------------------------------------------------------------------------

async function activePro(proId: string) {
  const id = positiveInt(proId);
  if (id == null) return null;
  const rows = await db()`SELECT * FROM pro_account WHERE id = ${id} AND is_active`;
  return rows[0] ?? null;
}

/** プロの公開カレンダー（その月の公開イベント）。プロでない・形式が違うときは null */
export const getProCalendar = cache(async (proId: string, month: string): Promise<ProCalendar | null> => {
  if (!MONTH.test(month)) return null;
  const pro = await activePro(proId);
  if (!pro) return null;
  const { from, to } = monthRange(month);
  const rows = await selectEvents({ proId: pro.id, from, to, openOnly: true });
  const scheduleList: ProCalendarSchedule[] = rows.map((r) => {
    const s = toSchedule(r);
    return {
      id: s.id,
      eventName: s.eventName,
      startDate: s.startDate,
      endDate: s.endDate,
      skiAreaName: s.skiAreaName,
      freeSkiAreaName: s.freeSkiAreaName,
      contactAddress: s.contactAddress,
      comment: s.comment,
      capacity: s.capacity,
      lessonId: s.lessonId,
      lessonTitle: s.lessonTitle,
      lessonColor: s.lessonColor,
      applyFields: s.applyFields,
      paymentType: s.paymentType,
      paymentNote: s.paymentNote,
    };
  });
  return { accountName: pro.display_name, receiverUrl: pro.receiver_url ?? undefined, scheduleList };
});

/** プロの公開ページ（LP）。プロでなければ null */
export const getProPage = cache(async (proId: string): Promise<ProPublicPage | null> => {
  const pro = await activePro(proId);
  if (!pro) return null;
  const today = todayJst();
  const upcoming = await selectEvents({ proId: pro.id, from: today, to: addDays(today, 366), openOnly: true });
  const datesByLesson = new Map<string, { id: string; startDate: string; endDate: string }[]>();
  for (const e of upcoming) {
    if (e.lesson_id == null) continue;
    const key = String(e.lesson_id);
    const list = datesByLesson.get(key) ?? [];
    if (list.length < 5) list.push({ id: String(e.id), startDate: String(e.start_date), endDate: String(e.end_date) });
    datesByLesson.set(key, list);
  }
  const lessons = (await lessonList(pro.id)).map((l) => ({
    ...l,
    // 返信文は公開ページには出さない（受け取り口が送るときに使う）
    replyTemplate: undefined,
    nextDates: datesByLesson.get(l.id) ?? [],
  }));
  const blank = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v : undefined);
  return {
    accountId: String(pro.id),
    accountName: pro.display_name,
    thumbnailUrl: blank(pro.thumbnail_url),
    instagramUrl: blank(pro.instagram_url),
    facebookUrl: blank(pro.facebook_url),
    twitterUrl: blank(pro.twitter_url),
    youtubeUrl: blank(pro.youtube_url),
    tikTokUrl: blank(pro.tiktok_url),
    activityArea: pro.activity_area ?? "",
    career: pro.career ?? "",
    greeting: pro.greeting ?? "",
    videoUrl: blank(pro.video_url),
    lineUrl: blank(pro.line_url),
    receiverUrl: blank(pro.receiver_url),
    faq: asFaq(pro.faq),
    lessonList: lessons,
  };
});
