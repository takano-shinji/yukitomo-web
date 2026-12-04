import "server-only";
import { randomUUID } from "node:crypto";
import { cache } from "react";
import { db } from "./db";
import { asMenuSns, MAX_MENU_SNS, normalizeSnsUrl, SNS_LIST, type SnsKey, type SnsUrls, asAcceptMode, type AcceptMode, asSectionOrder, customFields, AUTO_MEET_READY, normalizeOnlineUrl, onlineServiceOf, type MeetMode, type PlaceType, isProduct, LESSON_COLORS, MAX_LESSON_IMAGES, PRODUCT_TYPE, type ApplyField, type ProCalendar, type ProCalendarSchedule, type ProFaq, type ProLesson, type ProPublicPage } from "./shared";
import { APPLICATION_ACTIONS, runApplicationAction, type ApplicationAction } from "./application";
import { LINE_ACTIONS, runLineAction, type LineAction } from "./line";
import { lineApplyLiffId } from "./lineLogin";
import { asRichMenuMode, richMenuSettings, saveRichMenuSettings, syncRichMenu, type RichMenuInput } from "./lineRichMenu";
import { isHiddenItemList, MAX_QUESTION_KEYWORD } from "./richMenu";
import { AUTO_MESSAGE_ACTIONS, hasReplyFor, runAutoMessageAction, type AutoMessageAction } from "./lineAutoMessage";
import { CUSTOMER_ACTIONS, runCustomerAction, type CustomerAction } from "./lineCustomer";
import { ROUTE_ACTIONS, runRouteAction, type RouteAction } from "./lineRoute";
import { isOwnImageUrl } from "./blob";
import { NO_END_DATE, parseLoopRule, type LoopRule } from "./loopRule";
import { loopAvailability, loopSlotDetails, type LoopEventInput } from "./loopSlots";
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
const MAX_MULTI_DATES = 60; // 複数選択で一度に作れる日の数
const MAX_DAYS_OFF = 200; // 今日以降の休みの日の数
const HHMM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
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
/**
 * kind: "normal" は日時を決める・複数選択だけ、"loop" はループ設定だけ。省くと両方。
 * （ループ設定は期間が長いので、月のカレンダーなどには出さず別に扱う）
 */
async function selectEvents(where: {
  proId: number;
  from?: string;
  to?: string;
  id?: number;
  ids?: number[];
  openOnly?: boolean;
  kind?: "normal" | "loop";
}): Promise<EventRow[]> {
  const sql = db();
  return sql`
    SELECT e.id, e.event_name, to_char(e.start_date, 'YYYY-MM-DD') AS start_date, to_char(e.end_date, 'YYYY-MM-DD') AS end_date,
           e.ski_area_id, e.free_ski_area_name, e.place_type, e.meet_url, e.meet_mode, e.contact_address, e.is_open, e.comment, e.capacity,
           e.apply_fields, e.payment_type, e.payment_note,
           e.schedule_type, to_char(e.start_time, 'HH24:MI') AS start_time, to_char(e.end_time, 'HH24:MI') AS end_time,
           e.series_id::text AS series_id, e.loop_rule,
           (SELECT count(*)::int FROM pro_application a WHERE a.event_id = e.id AND a.status = 'accepted') AS applied_count,
           l.id AS lesson_id, l.title AS lesson_title, l.color AS lesson_color
    FROM pro_event e
    LEFT JOIN pro_lesson l ON l.id = e.lesson_id AND NOT l.deleted
    WHERE e.pro_id = ${where.proId}
      AND (${where.id ?? null}::int IS NULL OR e.id = ${where.id ?? null})
      AND (${where.ids ?? null}::int[] IS NULL OR e.id = ANY(${where.ids ?? null}::int[]))
      AND (${where.to ?? null}::date IS NULL OR e.start_date <= ${where.to ?? null}::date)
      AND (${where.from ?? null}::date IS NULL OR e.end_date >= ${where.from ?? null}::date)
      AND (${where.openOnly ?? false} = false OR e.is_open)
      AND (${where.kind ?? null}::text IS NULL OR (e.schedule_type = 'loop') = (${where.kind ?? null}::text = 'loop'))
    ORDER BY e.start_date, e.start_time NULLS FIRST, e.id`;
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
    /** 場所の種類（スキー場／オンライン） */
    placeType: (r.place_type === "online" ? "online" : "ski") as PlaceType,
    /** オンラインの会議の URL（Meet・Zoom・Teams）。管理画面だけで使い、公開ページには渡さない */
    meetUrl: (r.meet_url as string) ?? "",
    /** 会議の URL の用意の仕方（auto = 自動で発行、url = 貼る） */
    meetMode: (r.meet_mode === "auto" ? "auto" : "url") as MeetMode,
    /** 会議のサービス名（表示用） */
    onlineService: r.place_type === "online" ? onlineServiceOf(r.meet_url) : undefined,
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
    scheduleType: (r.schedule_type as string) ?? "single",
    startTime: (r.start_time as string) ?? undefined,
    endTime: (r.end_time as string) ?? undefined,
    seriesId: (r.series_id as string) ?? undefined,
    /** 申込数（キャンセルを除く） */
    appliedCount: Number(r.applied_count ?? 0),
    /** ループ設定のルール（ループのときだけ） */
    loopRule: r.schedule_type === "loop" && r.loop_rule ? (r.loop_rule as LoopRule) : undefined,
  };
  return s;
}

type ParsedEvent = {
  eventName: string;
  start: string;
  end: string;
  skiAreaId: number | null;
  freeSkiAreaName: string | null;
  placeType: PlaceType;
  meetUrl: string | null;
  meetMode: MeetMode;
  contactAddress: string | null;
  comment: string | null;
  isOpen: boolean;
  capacity: number | null;
  lessonId: number | null;
  applyFields: ApplyField[];
  paymentType: number;
  paymentNote: string | null;
  startTime: string | null;
  endTime: string | null;
  loopRule: LoopRule | null;
};

/** keepLessonId: 編集のとき、もともとつながっているレッスン（非公開でもそのままなら受け付ける） */
async function validateEvent(proId: number, b: Body | null, keepLessonId: number | null = null, loop = false): Promise<ParsedEvent | Result> {
  if (!b || typeof b !== "object") return inputError("body");
  const eventName = str(b.eventName);
  if (!eventName || eventName.length > 255) return inputError("eventName");
  const start = typeof b.startDate === "string" ? b.startDate : "";
  if (!isValidDate(start)) return inputError(loop ? "loopFrom" : "startDate");
  // ループ設定は期間の終わりを空にできる（終わりなし）
  const end = loop && !str(b.endDate) ? NO_END_DATE : typeof b.endDate === "string" ? b.endDate : "";
  if (!isValidDate(end)) return inputError(loop ? "loopUntil" : "endDate");
  if (end < start) return error("invalidScheduleDate");

  // ループ設定: ルールを確かめる。時間はルールの中に持つ。1枠の人数（定員）は必ず入れる
  let loopRule: LoopRule | null = null;
  if (loop) {
    const r = parseLoopRule(b.loopRule);
    if ("field" in r) return inputError(r.field);
    loopRule = r;
    if (b.capacity == null || b.capacity === "") return inputError("loopCapacity");
  }

  // 時間（任意）。入れるなら開始と終了の両方、終了は開始より後
  const startTime = loop ? null : str(b.startTime);
  const endTime = loop ? null : str(b.endTime);
  if (startTime && !HHMM.test(startTime)) return inputError("startTime");
  if (endTime && !HHMM.test(endTime)) return inputError("endTime");
  if (Boolean(startTime) !== Boolean(endTime)) return inputError(startTime ? "endTime" : "startTime");
  if (startTime && endTime && endTime <= startTime) return error("invalidScheduleTime");

  // 場所: スキー場なら一覧から選んだもの、オンラインなら会議の URL（Meet・Zoom・Teams）
  const placeType: PlaceType = b.placeType === "online" ? "online" : "ski";
  if (b.placeType != null && b.placeType !== "ski" && b.placeType !== "online") return inputError("placeType");
  let skiAreaId: number | null = null;
  let meetUrl: string | null = null;
  let meetMode: MeetMode = "url";
  if (placeType === "online") {
    if (b.meetMode != null && b.meetMode !== "auto" && b.meetMode !== "url") return inputError("meetMode");
    meetMode = b.meetMode === "auto" ? "auto" : "url";
    if (meetMode === "auto") {
      // 自動で発行は、Google カレンダー連携ができてから
      if (!AUTO_MEET_READY) return error("autoMeetNotReady");
    } else {
      meetUrl = normalizeOnlineUrl(b.meetUrl)?.url ?? null;
      if (!meetUrl) return inputError("meetUrl");
    }
  } else {
    skiAreaId = positiveInt(b.skiAreaId);
    if (skiAreaId == null || !skiAreaName(skiAreaId)) return inputError("skiAreaId");
  }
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
  // オンラインは現地で払えないので、事前払いか記載なしだけ
  if (placeType === "online" && paymentType === 1) return error("onlineOnsitePayment");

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
  // お名前・メールアドレスはいつも聞くので、項目には持たない

  let lessonId: number | null = null;
  if (str(b.lessonId)) {
    lessonId = positiveInt(b.lessonId);
    if (lessonId == null) return inputError("lessonId");
    const found = await db()`
      SELECT is_public, accept_mode FROM pro_lesson WHERE id = ${lessonId} AND pro_id = ${proId} AND NOT deleted AND coalesce(lesson_type, '') <> ${PRODUCT_TYPE}`;
    if (found.length === 0) return inputError("lessonId");
    // 非公開のレッスンには日程を作れない
    if (found[0].is_public === false && lessonId !== keepLessonId) return error("privateLesson");
    // 「公式 LINE で問い合わせ」だけのレッスンにも日程を作れない（もともと付いていた予定の編集は除く）
    if (found[0].accept_mode === "line" && lessonId !== keepLessonId) return error("lineOnlyLesson");
  }

  return {
    eventName,
    start,
    end,
    skiAreaId,
    freeSkiAreaName: placeType === "online" ? null : str(b.freeSkiAreaName),
    placeType,
    meetUrl,
    meetMode,
    contactAddress: str(b.contactAddress),
    comment: str(b.comment),
    isOpen: b.isOpen !== false,
    capacity,
    lessonId,
    applyFields: customFields(applyFields),
    paymentType,
    paymentNote: str(b.paymentNote),
    startTime,
    endTime,
    loopRule,
  };
}

/** 複数選択の日の一覧（今日以降・重なりなし・上限まで）。並べ替えて返す。おかしければ null */
function parseMultiDates(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_MULTI_DATES) return null;
  const today = todayJst();
  const set = new Set<string>();
  for (const d of v) {
    if (typeof d !== "string" || !isValidDate(d) || d < today) return null;
    set.add(d);
  }
  return [...set].sort();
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
           payment_method, payment_url, images, video_url, features, includes, sold_out, is_public, accept_mode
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
    isPublic: r.is_public !== false,
    acceptMode: asAcceptMode(r.accept_mode),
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
  color: string | null;
  replyTemplate: string | null;
  paymentMethod: string | null;
  paymentUrl: string | null;
  images: string[];
  videoUrl: string | null;
  features: string[];
  includes: string[];
  soldOut: boolean;
  acceptMode: AcceptMode;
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
  const color = str(b.color)?.toLowerCase() ?? null;
  if (color && !COLOR_SET.has(color)) return inputError("color");
  // 画像は、そのプロがアップロードしたものだけ。重なりは1つにまとめる
  const images = stringList(b.images, MAX_IMAGES, 500);
  if (!images || images.some((u) => !isOwnImageUrl(proId, u))) return inputError("images");
  const uniqueImages = [...new Set(images)];
  const videoUrl = str(b.videoUrl);
  if (videoUrl && !VIDEO_URL.test(videoUrl)) return inputError("videoUrl");

  if (b.acceptMode != null && b.acceptMode !== "schedule" && b.acceptMode !== "line" && b.acceptMode !== "both") return inputError("acceptMode");
  const acceptMode = asAcceptMode(b.acceptMode);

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
      color: null,
      replyTemplate: null,
      paymentMethod,
      paymentUrl,
      images: uniqueImages,
      videoUrl,
      features,
      includes,
      soldOut: b.soldOut === true,
      acceptMode: "schedule",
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
    color,
    replyTemplate: str(b.replyTemplate),
    paymentMethod: null,
    paymentUrl: null,
    images: uniqueImages,
    videoUrl,
    features: [],
    includes: [],
    soldOut: false,
    acceptMode,
  };
}

/** ページ情報に公式 LINE の URL が入っているか（LINE で問い合わせを受けるメニューに要る） */
async function hasLineUrl(proId: number): Promise<boolean> {
  const rows = await db()`SELECT line_url FROM pro_account WHERE id = ${proId}`;
  return typeof rows[0]?.line_url === "string" && rows[0].line_url.trim() !== "";
}

/** SNS ごとの pro_account の列 */
const SNS_COLUMN: Record<SnsKey, string> = {
  instagram: "instagram_url",
  youtube: "youtube_url",
  x: "twitter_url",
  facebook: "facebook_url",
  tiktok: "tiktok_url",
  note: "note_url",
};

async function pageModel(proId: number) {
  const rows = await db()`
    SELECT activity_area, career, greeting, video_url, line_url, faq, default_reply_template, thumbnail_url, hero_url, section_order,
           instagram_url, youtube_url, twitter_url, facebook_url, tiktok_url, note_url, menu_sns
    FROM pro_account WHERE id = ${proId}`;
  const r = rows[0] ?? {};
  const sns = Object.fromEntries(SNS_LIST.map((x) => [x.key, String(r[SNS_COLUMN[x.key]] ?? "")])) as SnsUrls;
  return {
    sns,
    // URL が空になった SNS はメニューに出さない
    menuSns: asMenuSns(r.menu_sns).filter((k) => sns[k] !== ""),
    thumbnailUrl: r.thumbnail_url ?? "",
    heroUrl: r.hero_url ?? "",
    activityArea: r.activity_area ?? "",
    career: r.career ?? "",
    greeting: r.greeting ?? "",
    videoUrl: r.video_url ?? "",
    lineUrl: r.line_url ?? "",
    faq: asFaq(r.faq),
    defaultReplyTemplate: r.default_reply_template ?? "",
    sectionOrder: asSectionOrder(r.section_order),
  };
}

/**
 * 公式 LINE のリッチメニューの材料。公開ページに出ているものだけで決める
 * （ショップの段は、公開していて支払いの URL がある販売アイテムが1つ以上あるとき）
 */
export async function richMenuModel(proId: number) {
  const [page, lessons, rows, settings, liffId] = await Promise.all([
    pageModel(proId),
    lessonList(proId),
    db()`SELECT display_name FROM pro_account WHERE id = ${proId}`,
    richMenuSettings(proId),
    lineApplyLiffId(proId),
  ]);
  const hasShop = lessons.some((l) => isProduct(l) && l.isPublic && typeof l.paymentUrl === "string" && /^https:\/\//.test(l.paymentUrl));
  return {
    accountId: String(proId),
    accountName: String(rows[0]?.display_name ?? ""),
    hasShop,
    menuSns: page.menuSns.map((key) => ({ key, url: page.sns[key] })),
    /** URL が入っている SNS（メニューに出す候補） */
    snsOptions: SNS_LIST.filter((x) => page.sns[x.key] !== "").map((x) => ({ key: x.key, label: x.label })),
    ...settings,
    /** 申し込みを LINE で受けるプロ: スケジュールとショップは LINE の中のページ */
    liffId,
    /** 「ご質問・ご相談」で送られる文に返すキーワード自動メッセージがあるか（なければ画面で案内する） */
    questionHasReply: await hasReplyFor(proId, `${settings.questionKeyword}\n`),
  } satisfies RichMenuInput & Record<string, unknown>;
}

/** 今の設定で公式 LINE のリッチメニューを反映する（つないでいなければ何もしない） */
export async function syncProRichMenu(proId: number, origin: string, force = false) {
  return syncRichMenu(proId, await richMenuModel(proId), origin, force);
}

/** 保存したあとに、リッチメニューの反映が要るかもしれない操作（ページ情報・販売アイテム） */
export const RICH_MENU_SOURCE_ACTIONS: readonly string[] = ["updPage", "regLesson", "updLesson", "delLesson", "pubLesson", "saveLiff"];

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
  getRichMenu: "GET",
  updRichMenu: "POST",
  applyRichMenu: "POST",
  getLessonList: "GET",
  regLesson: "POST",
  updLesson: "POST",
  delLesson: "POST",
  pubLesson: "POST",
  sortLesson: "POST",
  getLoopList: "GET",
  getLoopSlotList: "GET",
  getDayOffList: "GET",
  addDayOff: "POST",
  delDayOff: "POST",
  // 申込者管理（lib/pro/application.ts）
  ...APPLICATION_ACTIONS,
  // 公式 LINE 連携（lib/pro/line.ts）
  ...LINE_ACTIONS,
  // 公式 LINE の自動メッセージ（lib/pro/lineAutoMessage.ts）
  ...AUTO_MESSAGE_ACTIONS,
  // 顧客管理（lib/pro/lineCustomer.ts）
  ...CUSTOMER_ACTIONS,
  // 流入経路（lib/pro/lineRoute.ts）
  ...ROUTE_ACTIONS,
} as const;
export type ProAction = keyof typeof PRO_ACTIONS;

/** origin: 今開いているサイト（https://…）。公式 LINE のリッチメニューの行き先に使う */
export async function runProAction(proId: number, action: ProAction, query: URLSearchParams, body: Body | null, origin = ""): Promise<Result> {
  if (Object.hasOwn(APPLICATION_ACTIONS, action)) {
    return runApplicationAction(proId, action as ApplicationAction, query, body);
  }
  if (Object.hasOwn(LINE_ACTIONS, action)) {
    return runLineAction(proId, action as LineAction, body);
  }
  if (Object.hasOwn(AUTO_MESSAGE_ACTIONS, action)) {
    return runAutoMessageAction(proId, action as AutoMessageAction, body);
  }
  if (Object.hasOwn(CUSTOMER_ACTIONS, action)) {
    return runCustomerAction(proId, action as CustomerAction, body);
  }
  if (Object.hasOwn(ROUTE_ACTIONS, action)) {
    return runRouteAction(proId, action as RouteAction, body);
  }
  const sql = db();
  switch (action as Exclude<ProAction, ApplicationAction | LineAction | AutoMessageAction | CustomerAction | RouteAction>) {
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
      return ok({ scheduleList: (await selectEvents({ proId, from, to, kind: "normal" })).map(toSchedule) });
    }
    case "getLoopList": {
      // ループ設定（期間が今日以降まで続くもの）
      return ok({ scheduleList: (await selectEvents({ proId, from: todayJst(), kind: "loop" })).map(toSchedule) });
    }
    case "getLoopSlotList": {
      // 管理画面: ループ設定の枠と予約（from〜to、両端を含む。最大62日）。予約者の名前はプロ本人にだけ返す
      const from = query.get("from") ?? "";
      const to = query.get("to") ?? "";
      if (!isValidDate(from) || !isValidDate(to) || from > to || to > addDays(from, 62)) return inputError("range");
      const loopRows = await selectEvents({ proId, from, to, kind: "loop" });
      const details = await loopSlotDetails(proId, loopInputs(loopRows), from, to);
      const today = todayJst();
      const names = await sql`
        SELECT event_id, to_char(slot_start AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD"T"HH24:MI') AS k, name
        FROM pro_application
        WHERE pro_id = ${proId} AND status = 'accepted' AND slot_start IS NOT NULL
          AND slot_start >= ${`${from}T00:00:00+09:00`}::timestamptz AND slot_start < ${`${addDays(to, 1)}T00:00:00+09:00`}::timestamptz
        ORDER BY created_at, id`;
      const nameMap = new Map<string, string[]>();
      for (const r of names) {
        const key = `${r.event_id}|${r.k}`;
        nameMap.set(key, [...(nameMap.get(key) ?? []), String(r.name)]);
      }
      const slotList = loopRows.flatMap((r) =>
        (details.get(Number(r.id)) ?? [])
          // 申込があった枠はいつも出す。ない枠は、今日以降で休みの日でないものだけ
          .filter((x) => x.total > 0 || (x.date >= today && !x.dayOff))
          .map((x) => ({ eventId: String(r.id), ...x, names: nameMap.get(`${r.id}|${x.date}T${x.start}`) ?? [] })),
      );
      return ok({ loopList: loopRows.map(toSchedule), slotList });
    }
    case "getDayOffList": {
      const rows = await sql`
        SELECT to_char(day, 'YYYY-MM-DD') AS day FROM pro_day_off WHERE pro_id = ${proId} AND day >= ${todayJst()}::date ORDER BY day`;
      return ok({ dayOffList: rows.map((r) => String(r.day)) });
    }
    case "addDayOff": {
      const day = typeof body?.day === "string" ? body.day : "";
      if (!isValidDate(day) || day < todayJst() || day > addDays(todayJst(), 730)) return inputError("day");
      const count = await sql`SELECT count(*)::int AS n FROM pro_day_off WHERE pro_id = ${proId} AND day >= ${todayJst()}::date`;
      if (count[0].n >= MAX_DAYS_OFF) return inputError("dayOffList");
      await sql`INSERT INTO pro_day_off (pro_id, day) VALUES (${proId}, ${day}::date) ON CONFLICT DO NOTHING`;
      return runProAction(proId, "getDayOffList", query, null);
    }
    case "delDayOff": {
      const day = query.get("day") ?? "";
      if (!isValidDate(day)) return inputError("day");
      await sql`DELETE FROM pro_day_off WHERE pro_id = ${proId} AND day = ${day}::date`;
      return runProAction(proId, "getDayOffList", query, null);
    }
    case "getRecentScheduleList": {
      // 複製の元に選ぶ一覧。同じイベント名（前後の空白は無視）は1行にまとめ、
      // 一番最近作った・直した回を代表にする。回数と最後の日にちも添える。最近さわった順に最大50種類
      const groups = await sql`
        SELECT id, n, to_char(last_date, 'YYYY-MM-DD') AS last_date FROM (
          SELECT id, updated_at,
                 row_number() OVER (PARTITION BY trim(event_name) ORDER BY updated_at DESC, id DESC) AS rn,
                 count(*) OVER (PARTITION BY trim(event_name))::int AS n,
                 max(start_date) OVER (PARTITION BY trim(event_name)) AS last_date
          FROM pro_event WHERE pro_id = ${proId} AND schedule_type <> 'loop'
        ) g
        WHERE rn = 1
        ORDER BY updated_at DESC, id DESC
        LIMIT 50`;
      if (groups.length === 0) return ok({ scheduleList: [] });
      const rows = await selectEvents({ proId, ids: groups.map((g) => Number(g.id)) });
      const byId = new Map(rows.map((r) => [Number(r.id), r]));
      const scheduleList = groups.flatMap((g) => {
        const r = byId.get(Number(g.id));
        return r ? [{ ...toSchedule(r), useCount: Number(g.n), lastDate: String(g.last_date) }] : [];
      });
      return ok({ scheduleList });
    }
    case "getSchedule": {
      const r = await getOwnEvent(proId, query.get("id"));
      return r ? ok(toSchedule(r)) : error("invalidScheduleId");
    }
    case "regSchedule": {
      const scheduleType = body?.scheduleType === "multi" ? "multi" : body?.scheduleType === "loop" ? "loop" : "single";
      if (scheduleType === "loop") {
        // ループ設定: ルールを1件だけ保存する（枠はその場で計算）
        const p = await validateEvent(proId, body, null, true);
        if ("status" in p) return p;
        const rows = await sql`
          INSERT INTO pro_event (pro_id, event_name, start_date, end_date, ski_area_id, free_ski_area_name, place_type, meet_url, meet_mode, contact_address,
                                 is_open, comment, capacity, lesson_id, apply_fields, payment_type, payment_note,
                                 schedule_type, loop_rule)
          VALUES (${proId}, ${p.eventName}, ${p.start}, ${p.end}, ${p.skiAreaId}, ${p.freeSkiAreaName}, ${p.placeType}, ${p.meetUrl}, ${p.meetMode}, ${p.contactAddress},
                  ${p.isOpen}, ${p.comment}, ${p.capacity}, ${p.lessonId}, ${JSON.stringify(p.applyFields)}::jsonb,
                  ${p.paymentType}, ${p.paymentNote}, 'loop', ${JSON.stringify(p.loopRule)}::jsonb)
          RETURNING id`;
        const saved = await getOwnEvent(proId, rows[0].id);
        return ok({ ...toSchedule(saved!), createdCount: 1 });
      }
      if (scheduleType === "multi") {
        // 複数選択: 選んだ日ごとに、同じ中身のイベントを1件ずつ作る（まとまりの印を付ける）
        const dates = parseMultiDates(body?.dates);
        if (!dates) return inputError("dates");
        const p = await validateEvent(proId, { ...body, startDate: dates[0], endDate: dates[0] });
        if ("status" in p) return p;
        const seriesId = randomUUID();
        const rows = await sql`
          INSERT INTO pro_event (pro_id, event_name, start_date, end_date, ski_area_id, free_ski_area_name, place_type, meet_url, meet_mode, contact_address,
                                 is_open, comment, capacity, lesson_id, apply_fields, payment_type, payment_note,
                                 schedule_type, start_time, end_time, series_id)
          SELECT ${proId}, ${p.eventName}, d, d, ${p.skiAreaId}, ${p.freeSkiAreaName}, ${p.placeType}, ${p.meetUrl}, ${p.meetMode}, ${p.contactAddress},
                 ${p.isOpen}, ${p.comment}, ${p.capacity}, ${p.lessonId}, ${JSON.stringify(p.applyFields)}::jsonb,
                 ${p.paymentType}, ${p.paymentNote}, 'multi', ${p.startTime}::time, ${p.endTime}::time, ${seriesId}::uuid
          FROM unnest(${dates}::date[]) AS d
          ORDER BY d
          RETURNING id`;
        const first = await getOwnEvent(proId, rows[0].id);
        return ok({ ...toSchedule(first!), createdCount: rows.length });
      }
      const p = await validateEvent(proId, body);
      if ("status" in p) return p;
      const rows = await sql`
        INSERT INTO pro_event (pro_id, event_name, start_date, end_date, ski_area_id, free_ski_area_name, place_type, meet_url, meet_mode, contact_address,
                               is_open, comment, capacity, lesson_id, apply_fields, payment_type, payment_note,
                               schedule_type, start_time, end_time)
        VALUES (${proId}, ${p.eventName}, ${p.start}, ${p.end}, ${p.skiAreaId}, ${p.freeSkiAreaName}, ${p.placeType}, ${p.meetUrl}, ${p.meetMode}, ${p.contactAddress},
                ${p.isOpen}, ${p.comment}, ${p.capacity}, ${p.lessonId}, ${JSON.stringify(p.applyFields)}::jsonb,
                ${p.paymentType}, ${p.paymentNote}, 'single', ${p.startTime}::time, ${p.endTime}::time)
        RETURNING id`;
      const saved = await getOwnEvent(proId, rows[0].id);
      return ok({ ...toSchedule(saved!), createdCount: 1 });
    }
    case "updSchedule": {
      const current = await getOwnEvent(proId, body?.id);
      if (!current) return error("invalidScheduleId");
      if (current.schedule_type === "loop") {
        // ループ設定のルールを変える。すでに入っている予約は消さない
        const p = await validateEvent(proId, body, current.lesson_id == null ? null : Number(current.lesson_id), true);
        if ("status" in p) return p;
        await sql`
          UPDATE pro_event SET event_name = ${p.eventName}, start_date = ${p.start}, end_date = ${p.end}, ski_area_id = ${p.skiAreaId},
                 free_ski_area_name = ${p.freeSkiAreaName}, place_type = ${p.placeType}, meet_url = ${p.meetUrl}, meet_mode = ${p.meetMode}, contact_address = ${p.contactAddress}, is_open = ${p.isOpen},
                 comment = ${p.comment}, capacity = ${p.capacity}, lesson_id = ${p.lessonId},
                 apply_fields = ${JSON.stringify(p.applyFields)}::jsonb, payment_type = ${p.paymentType},
                 payment_note = ${p.paymentNote}, loop_rule = ${JSON.stringify(p.loopRule)}::jsonb, updated_at = now()
          WHERE id = ${current.id as number} AND pro_id = ${proId}`;
        const saved = await getOwnEvent(proId, current.id);
        return ok(toSchedule(saved!));
      }
      const seriesId = (current.series_id as string | null) ?? null;
      if (body?.applyToSeries === true && seriesId) {
        // まとまり全部（今日以降と、この日）: 日にち以外の中身をそろえる
        const p = await validateEvent(
          proId,
          { ...body, startDate: current.start_date, endDate: current.end_date },
          current.lesson_id == null ? null : Number(current.lesson_id),
        );
        if ("status" in p) return p;
        await sql`
          UPDATE pro_event SET event_name = ${p.eventName}, ski_area_id = ${p.skiAreaId},
                 free_ski_area_name = ${p.freeSkiAreaName}, place_type = ${p.placeType}, meet_url = ${p.meetUrl}, meet_mode = ${p.meetMode}, contact_address = ${p.contactAddress}, is_open = ${p.isOpen},
                 comment = ${p.comment}, capacity = ${p.capacity}, lesson_id = ${p.lessonId},
                 apply_fields = ${JSON.stringify(p.applyFields)}::jsonb, payment_type = ${p.paymentType},
                 payment_note = ${p.paymentNote}, start_time = ${p.startTime}::time, end_time = ${p.endTime}::time, updated_at = now()
          WHERE pro_id = ${proId} AND series_id = ${seriesId}::uuid AND (end_date >= ${todayJst()}::date OR id = ${current.id as number})`;
        const saved = await getOwnEvent(proId, current.id);
        return ok(toSchedule(saved!));
      }
      const p = await validateEvent(proId, body, current.lesson_id == null ? null : Number(current.lesson_id));
      if ("status" in p) return p;
      await sql`
        UPDATE pro_event SET event_name = ${p.eventName}, start_date = ${p.start}, end_date = ${p.end}, ski_area_id = ${p.skiAreaId},
               free_ski_area_name = ${p.freeSkiAreaName}, place_type = ${p.placeType}, meet_url = ${p.meetUrl}, meet_mode = ${p.meetMode}, contact_address = ${p.contactAddress}, is_open = ${p.isOpen},
               comment = ${p.comment}, capacity = ${p.capacity}, lesson_id = ${p.lessonId},
               apply_fields = ${JSON.stringify(p.applyFields)}::jsonb, payment_type = ${p.paymentType},
               payment_note = ${p.paymentNote}, start_time = ${p.startTime}::time, end_time = ${p.endTime}::time, updated_at = now()
        WHERE id = ${current.id as number} AND pro_id = ${proId}`;
      const saved = await getOwnEvent(proId, current.id);
      return ok(toSchedule(saved!));
    }
    case "delSchedule": {
      const current = await getOwnEvent(proId, query.get("id"));
      if (!current) return error("invalidScheduleId");
      const seriesId = (current.series_id as string | null) ?? null;
      if (query.get("series") === "1" && seriesId) {
        // まとまり全部（今日以降と、この日）を消す。過ぎた日の記録は残す
        const rows = await sql`
          DELETE FROM pro_event
          WHERE pro_id = ${proId} AND series_id = ${seriesId}::uuid AND (end_date >= ${todayJst()}::date OR id = ${current.id as number})
          RETURNING id`;
        return ok({ deletedCount: rows.length });
      }
      await sql`DELETE FROM pro_event WHERE id = ${current.id as number} AND pro_id = ${proId}`;
      return ok({ deletedCount: 1 });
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
    case "getRichMenu":
      return ok(await richMenuModel(proId));
    case "updRichMenu": {
      // 使うメニュー（雪とも公式／オリジナル）・出さない項目・メニューに出す SNS。送られてきたものだけ変える
      const b = body ?? {};
      if (b.mode !== undefined && b.mode !== "yukitomo" && b.mode !== "original") return inputError("mode");
      if (b.hidden !== undefined && !isHiddenItemList(b.hidden)) return inputError("hidden");
      if (b.menuSns !== undefined) {
        const page = await pageModel(proId);
        const v = b.menuSns;
        if (!Array.isArray(v) || asMenuSns(v).length !== v.length || v.some((k) => page.sns[k as SnsKey] === "")) return inputError("menuSns");
        await sql`UPDATE pro_account SET menu_sns = ${JSON.stringify(v)}::jsonb, updated_at = now() WHERE id = ${proId}`;
      }
      // 「ご質問」のキーワード（1〜20文字、改行なし）。返す文は自動メッセージで決める
      let questionKeyword: string | undefined;
      if (b.questionKeyword !== undefined) {
        const v = typeof b.questionKeyword === "string" ? b.questionKeyword.trim() : "";
        if (!v || v.length > MAX_QUESTION_KEYWORD || /[\r\n]/.test(v)) return inputError("questionKeyword");
        questionKeyword = v;
      }
      await saveRichMenuSettings(proId, {
        mode: b.mode === undefined ? undefined : asRichMenuMode(b.mode),
        hidden: b.hidden === undefined ? undefined : (b.hidden as Parameters<typeof saveRichMenuSettings>[1]["hidden"]),
        questionKeyword,
      });
      const sync = await syncProRichMenu(proId, origin);
      return ok({ ...(await richMenuModel(proId)), sync });
    }
    case "applyRichMenu": {
      const sync = await syncProRichMenu(proId, origin, true);
      return ok({ ...(await richMenuModel(proId)), sync });
    }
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
      // 顔写真・トップ画像: 送られてこない／今と同じならそのまま（運営が入れた外の URL も残す）。
      // 変えるときは、空（消す）か、そのプロがアップロードした画像だけ
      const now = (await sql`SELECT thumbnail_url, hero_url FROM pro_account WHERE id = ${proId}`)[0] ?? {};
      const pickImage = (v: unknown, current: string | null): string | null | undefined => {
        if (v === undefined) return current;
        if (typeof v !== "string") return undefined;
        const u = v.trim();
        if (u === (current ?? "")) return current;
        if (u === "") return null;
        return u.length <= 500 && isOwnImageUrl(proId, u) ? u : undefined;
      };
      const thumbnailUrl = pickImage(b.thumbnailUrl, now.thumbnail_url ?? null);
      if (thumbnailUrl === undefined) return inputError("thumbnailUrl");
      const heroUrl = pickImage(b.heroUrl, now.hero_url ?? null);
      if (heroUrl === undefined) return inputError("heroUrl");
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
      // SNS: 送られてこなければそのまま。送られてきたら、そのサービスの https の URL だけ
      const current = await pageModel(proId);
      let sns: SnsUrls = current.sns;
      if (b.sns !== undefined) {
        if (!b.sns || typeof b.sns !== "object" || Array.isArray(b.sns)) return inputError("sns");
        const inSns = b.sns as Body;
        const next = { ...sns };
        for (const x of SNS_LIST) {
          const v = normalizeSnsUrl(x.key, inSns[x.key]);
          if (v == null) return inputError(`sns.${x.key}`);
          next[x.key] = v;
        }
        sns = next;
      }
      // リッチメニューの SNS: 2つまで、URL が入っているものだけ
      let menuSns: SnsKey[] = current.menuSns;
      if (b.menuSns !== undefined) {
        const v = b.menuSns;
        if (!Array.isArray(v) || asMenuSns(v).length !== v.length || v.some((k) => sns[k as SnsKey] === "")) return inputError("menuSns");
        menuSns = v as SnsKey[];
      }
      menuSns = menuSns.filter((k) => sns[k] !== "");
      // 新しく URL を入れた SNS は、メニューに出している SNS が2つ未満なら自動で出す（出す・出さないはリッチメニューの画面で変えられる）
      if (b.menuSns === undefined) {
        for (const x of SNS_LIST) {
          if (menuSns.length >= MAX_MENU_SNS) break;
          if (current.sns[x.key] === "" && sns[x.key] !== "" && !menuSns.includes(x.key)) menuSns.push(x.key);
        }
      }
      const nul = (v: string) => (v === "" ? null : v);
      // 並び順: 送られてこなければそのまま。送られてきたら3つがそろっているものだけ
      let sectionOrder: string | null = null;
      if (b.sectionOrder !== undefined) {
        const v = b.sectionOrder;
        if (!Array.isArray(v) || asSectionOrder(v) !== v) return inputError("sectionOrder");
        sectionOrder = JSON.stringify(v);
      }
      await sql`
        UPDATE pro_account SET activity_area = ${str(b.activityArea)}, career = ${str(b.career)}, greeting = ${str(b.greeting)},
               video_url = ${videoUrl}, line_url = ${lineUrl}, faq = ${JSON.stringify(faq)}::jsonb,
               default_reply_template = ${str(b.defaultReplyTemplate)}, thumbnail_url = ${thumbnailUrl}, hero_url = ${heroUrl},
               section_order = COALESCE(${sectionOrder}::jsonb, section_order),
               instagram_url = ${nul(sns.instagram)}, youtube_url = ${nul(sns.youtube)}, twitter_url = ${nul(sns.x)},
               facebook_url = ${nul(sns.facebook)}, tiktok_url = ${nul(sns.tiktok)}, note_url = ${nul(sns.note)},
               menu_sns = ${JSON.stringify(menuSns)}::jsonb,
               updated_at = now()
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
      if (p.acceptMode !== "schedule" && !(await hasLineUrl(proId))) return error("noLineUrl");
      await sql`
        INSERT INTO pro_lesson (pro_id, title, lesson_type, description, place, time_text, target, price_text, sort, color, reply_template,
                                payment_method, payment_url, images, video_url, features, includes, sold_out, is_public, accept_mode)
        VALUES (${proId}, ${p.title}, ${p.lessonType}, ${p.description}, ${p.place}, ${p.timeText}, ${p.target}, ${p.priceText},
                (SELECT coalesce(max(sort), 0) + 10 FROM pro_lesson WHERE pro_id = ${proId} AND NOT deleted),
                ${p.color}, ${p.replyTemplate}, ${p.paymentMethod}, ${p.paymentUrl},
                ${JSON.stringify(p.images)}::jsonb, ${p.videoUrl}, ${JSON.stringify(p.features)}::jsonb,
                ${JSON.stringify(p.includes)}::jsonb, ${p.soldOut}, ${body?.isPublic !== false}, ${p.acceptMode})`;
      return ok({ lessonList: await lessonList(proId) });
    }
    case "updLesson": {
      const lessonId = positiveInt(body?.id);
      const found = lessonId == null ? [] : await sql`SELECT 1 FROM pro_lesson WHERE id = ${lessonId} AND pro_id = ${proId} AND NOT deleted`;
      if (found.length === 0) return inputError("id");
      const p = validateLesson(proId, body);
      if ("status" in p) return p;
      if (p.acceptMode !== "schedule" && !(await hasLineUrl(proId))) return error("noLineUrl");
      await sql`
        UPDATE pro_lesson SET title = ${p.title}, lesson_type = ${p.lessonType}, description = ${p.description}, place = ${p.place},
               time_text = ${p.timeText}, target = ${p.target}, price_text = ${p.priceText}, color = ${p.color},
               reply_template = ${p.replyTemplate}, payment_method = ${p.paymentMethod}, payment_url = ${p.paymentUrl},
               images = ${JSON.stringify(p.images)}::jsonb, video_url = ${p.videoUrl}, features = ${JSON.stringify(p.features)}::jsonb,
               includes = ${JSON.stringify(p.includes)}::jsonb, sold_out = ${p.soldOut}, accept_mode = ${p.acceptMode}, updated_at = now()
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
    case "pubLesson": {
      // 公開・非公開だけを切り替える（ほかの項目は触らない）
      const lessonId = positiveInt(body?.id);
      if (typeof body?.isPublic !== "boolean") return inputError("isPublic");
      const found = lessonId == null ? [] : await sql`SELECT 1 FROM pro_lesson WHERE id = ${lessonId} AND pro_id = ${proId} AND NOT deleted`;
      if (found.length === 0) return inputError("id");
      if (body.isPublic === false) {
        // 今日以降の日程が残っているうちは非公開にできない（先にスケジュールから消してもらう）
        const future = await sql`
          SELECT count(*)::int AS n FROM pro_event WHERE pro_id = ${proId} AND lesson_id = ${lessonId} AND end_date >= ${todayJst()}::date`;
        if (future[0].n > 0) return { status: 400, data: { errorCode: "lessonHasSchedule", count: future[0].n } };
      }
      await sql`UPDATE pro_lesson SET is_public = ${body.isPublic}, updated_at = now() WHERE id = ${lessonId} AND pro_id = ${proId}`;
      return ok({ lessonList: await lessonList(proId) });
    }
    case "sortLesson": {
      // 並び順の保存。レッスン（kind=lesson）か販売アイテム（kind=product）の片方について、
      // 今あるもの全部の id を上から順に受け取り、10, 20, 30… と振り直す（もう片方は触らない）
      const kind = body?.kind;
      if (kind !== "lesson" && kind !== "product") return inputError("kind");
      const raw = body?.ids;
      if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_LESSONS) return inputError("ids");
      const ids = raw.map(positiveInt);
      if (ids.some((v) => v == null) || new Set(ids).size !== ids.length) return inputError("ids");
      const current = await sql`
        SELECT id FROM pro_lesson
        WHERE pro_id = ${proId} AND NOT deleted AND (trim(coalesce(lesson_type, '')) = ${PRODUCT_TYPE}) = ${kind === "product"}`;
      const mine = new Set(current.map((r) => Number(r.id)));
      // 別の画面で足し引きされていたら、並びが食い違うので受け付けない（読み直してもらう）
      if (mine.size !== ids.length || ids.some((v) => !mine.has(v as number))) return inputError("ids");
      await sql`
        UPDATE pro_lesson AS l SET sort = o.n * 10, updated_at = now()
        FROM unnest(${ids}::int[]) WITH ORDINALITY AS o(id, n)
        WHERE l.id = o.id AND l.pro_id = ${proId}`;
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
/** 公開してよい項目だけにしたイベント（会議の URL・返信文などは入れない） */
function toPublic(r: EventRow): ProCalendarSchedule {
  const s = toSchedule(r);
  return {
    id: s.id,
    eventName: s.eventName,
    startDate: s.startDate,
    endDate: s.endDate,
    skiAreaName: s.skiAreaName,
    freeSkiAreaName: s.freeSkiAreaName,
    // 会議の URL は出さない（申し込みが受け付けられた人にだけ返す）。サービス名だけ
    placeType: s.placeType,
    onlineService: s.onlineService,
    contactAddress: s.contactAddress,
    comment: s.comment,
    capacity: s.capacity,
    lessonId: s.lessonId,
    lessonTitle: s.lessonTitle,
    lessonColor: s.lessonColor,
    applyFields: s.applyFields,
    paymentType: s.paymentType,
    paymentNote: s.paymentNote,
    startTime: s.startTime,
    endTime: s.endTime,
    appliedCount: s.appliedCount,
  };
}

/** ループ設定の行を、枠の計算に渡す形に（ルールが壊れているものは外す） */
function loopInputs(rows: EventRow[]): LoopEventInput[] {
  return rows.flatMap((r) => {
    const rule = toSchedule(r).loopRule;
    return rule ? [{ id: Number(r.id), startDate: String(r.start_date), endDate: String(r.end_date), capacity: Number(r.capacity ?? 1), rule }] : [];
  });
}

/** プロの公開カレンダー（1か月分）。プロでなければ null */
export const getProCalendar = cache(async (proId: string, month: string): Promise<ProCalendar | null> => {
  if (!MONTH.test(month)) return null;
  const pro = await activePro(proId);
  if (!pro) return null;
  const { from, to } = monthRange(month);
  const [rows, loopRows] = await Promise.all([
    selectEvents({ proId: pro.id, from, to, openOnly: true, kind: "normal" }),
    selectEvents({ proId: pro.id, from, to, openOnly: true, kind: "loop" }),
  ]);
  // ループ設定は、その月の枠と残りの数（申込者の情報は入れない）
  const slots = await loopAvailability(pro.id, loopInputs(loopRows), from, to);
  const loopList = loopRows.flatMap((r) => {
    const list = slots.get(Number(r.id)) ?? [];
    return list.length > 0 ? [{ ...toPublic(r), slots: list }] : [];
  });
  return { accountName: pro.display_name, scheduleList: rows.map(toPublic), loopList };
});

/** レッスン紹介の「次の日程」に、ループ設定の枠を何日先まで探すか */
const NEXT_LOOP_DAYS = 60;

/** プロの公開ページ（LP）。プロでなければ null */
export const getProPage = cache(async (proId: string): Promise<ProPublicPage | null> => {
  const pro = await activePro(proId);
  if (!pro) return null;
  const today = todayJst();
  const [upcoming, loopRows] = await Promise.all([
    selectEvents({ proId: pro.id, from: today, to: addDays(today, 366), openOnly: true, kind: "normal" }),
    selectEvents({ proId: pro.id, from: today, to: addDays(today, NEXT_LOOP_DAYS), openOnly: true, kind: "loop" }),
  ]);
  type NextDate = NonNullable<ProLesson["nextDates"]>[number];
  const datesByLesson = new Map<string, NextDate[]>();
  const push = (lessonId: unknown, d: NextDate) => {
    if (lessonId == null) return;
    const key = String(lessonId);
    datesByLesson.set(key, [...(datesByLesson.get(key) ?? []), d]);
  };
  for (const e of upcoming) {
    push(e.lesson_id, { id: String(e.id), startDate: String(e.start_date), endDate: String(e.end_date), startTime: (e.start_time as string) ?? undefined });
  }
  // ループ設定は、空きのある枠を日ごとに1つ（その日の一番早い空き）
  const loopSlots = await loopAvailability(pro.id, loopInputs(loopRows), today, addDays(today, NEXT_LOOP_DAYS));
  for (const r of loopRows) {
    const seen = new Set<string>();
    for (const slot of loopSlots.get(Number(r.id)) ?? []) {
      if (slot.remaining === 0 || seen.has(slot.date)) continue;
      seen.add(slot.date);
      push(r.lesson_id, { id: String(r.id), startDate: slot.date, endDate: slot.date, startTime: slot.start, loop: true });
    }
  }
  // 近い順に5つまで
  for (const [key, list] of datesByLesson) {
    list.sort((a, b) => `${a.startDate}${a.startTime ?? ""}`.localeCompare(`${b.startDate}${b.startTime ?? ""}`));
    datesByLesson.set(key, list.slice(0, 5));
  }
  // 非公開にしたものは出さない
  const lessons = (await lessonList(pro.id)).filter((l) => l.isPublic).map((l) => ({
    ...l,
    // 返信文は公開ページには出さない
    replyTemplate: undefined,
    nextDates: datesByLesson.get(l.id) ?? [],
  }));
  const blank = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v : undefined);
  return {
    accountId: String(pro.id),
    accountName: pro.display_name,
    thumbnailUrl: blank(pro.thumbnail_url),
    heroUrl: blank(pro.hero_url),
    instagramUrl: blank(pro.instagram_url),
    facebookUrl: blank(pro.facebook_url),
    twitterUrl: blank(pro.twitter_url),
    youtubeUrl: blank(pro.youtube_url),
    tikTokUrl: blank(pro.tiktok_url),
    noteUrl: blank(pro.note_url),
    activityArea: pro.activity_area ?? "",
    career: pro.career ?? "",
    greeting: pro.greeting ?? "",
    videoUrl: blank(pro.video_url),
    lineUrl: blank(pro.line_url),
    receiverUrl: blank(pro.receiver_url),
    faq: asFaq(pro.faq),
    sectionOrder: asSectionOrder(pro.section_order),
    lessonList: lessons,
  };
});
