import { cache } from "react";
import type { GroupSearchModel, WebGroupDetailModel } from "./types";

/** 接続先API。本番は Vercel の環境変数 API_BASE_URL で指定する（未設定なら検証環境）。 */
const API_BASE_URL = (process.env.API_BASE_URL ?? "https://stg.yukitomo.link").replace(/\/$/, "");
const APP_VERSION = "11.23.45";

const requestInit: RequestInit = {
  headers: { "App-Version": APP_VERSION },
  // 60秒キャッシュ。期限が切れても古い内容を先に返して、裏で取得し直す
  next: { revalidate: 60 },
};

export type WebMeModel = { accountId: string; accountName: string; isPro: boolean };
export type WebApiError = { errorCode: string; message?: string; field?: string };

/** プロ用 API（/web/pro/〜）で中継してよい操作。ここにないものは中継しない */
export const PRO_ACTIONS = {
  getSetting: "GET",
  getScheduleList: "GET",
  getRecentScheduleList: "GET",
  getSchedule: "GET",
  updReceiverUrl: "POST",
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

/**
 * /web/pro/〜 を呼ぶ（要ログイン・プロのみ）。ステータスと JSON をそのまま返す。
 * トークンはログにも保存にも残さない。
 */
export async function callProApi(
  idToken: string,
  action: ProAction,
  query: string,
  body?: string,
): Promise<{ status: number; data: unknown }> {
  const method = PRO_ACTIONS[action];
  try {
    const res = await fetch(`${API_BASE_URL}/web/pro/${action}${query ? `?${query}` : ""}`, {
      method,
      headers: {
        Authorization: `Bearer ${idToken}`,
        ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
      },
      body: method === "POST" ? (body ?? "{}") : undefined,
      cache: "no-store",
    });
    const text = await res.text();
    return { status: res.status, data: text ? JSON.parse(text) : {} };
  } catch {
    return { status: 502, data: { errorCode: "network" } };
  }
}

export type SkiArea = { id: string; name: string };

/**
 * レッスン（プラン）の色。原色に近い明るい色。サーバーの LESSON_COLORS と揃える。
 * text は、その色の上で読みやすい文字の色（明るい色は黒）。
 */
export const LESSON_COLORS: { value: string; name: string; text: string }[] = [
  { value: "#1a3060", name: "紺", text: "#ffffff" },
  { value: "#ff3b30", name: "赤", text: "#ffffff" },
  { value: "#ff9500", name: "オレンジ", text: "#1f1f1f" },
  { value: "#ffcc00", name: "黄", text: "#1f1f1f" },
  { value: "#34c759", name: "緑", text: "#1f1f1f" },
  { value: "#32ade6", name: "水色", text: "#1f1f1f" },
  { value: "#007aff", name: "青", text: "#ffffff" },
  { value: "#af52de", name: "紫", text: "#ffffff" },
  { value: "#ff2d55", name: "ピンク", text: "#ffffff" },
];
export const DEFAULT_LESSON_COLOR = "#1a3060";
/** 満員のときの色 */
export const FULL_COLOR = "#9aa0a6";

/** その色の上で読みやすい文字の色 */
export function lessonTextColor(color?: string): string {
  return LESSON_COLORS.find((c) => c.value === lessonColorOrDefault(color))?.text ?? "#ffffff";
}

/** 表示に使ってよい色か（決まった色だけ）。違えば既定の色 */
export function lessonColorOrDefault(color?: string): string {
  return color && LESSON_COLORS.some((c) => c.value === color) ? color : DEFAULT_LESSON_COLOR;
}

/** GET /master のスキー場一覧（App-Version だけで取れる）。1時間キャッシュ */
export async function getSkiAreas(): Promise<SkiArea[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/master`, {
      headers: { "App-Version": APP_VERSION },
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    const data: { homeSkiAreaList?: { id: string; name: string }[] } = await res.json();
    return (data.homeSkiAreaList ?? []).map((s) => ({ id: s.id, name: s.name }));
  } catch {
    return [];
  }
}

export type ProCalendarSchedule = {
  id: string;
  eventName: string;
  startDate: string;
  endDate: string;
  skiAreaName?: string;
  freeSkiAreaName: string;
  contactAddress: string;
  comment: string;
  capacity?: number;
  lessonId?: string;
  lessonTitle?: string;
  lessonColor?: string;
  applyFields: { label: string; required: boolean }[];
  paymentType: number;
  paymentNote: string;
};
export type ProCalendar = { accountName: string; receiverUrl?: string; scheduleList: ProCalendarSchedule[] };

/**
 * GET /web/getProCalendar（認証不要）。プロの公開イベント（その月）。
 * プロでない・存在しないアカウントは null。月の形式が違うときも null。
 */
export async function getProCalendar(accountId: string, month: string): Promise<ProCalendar | null> {
  try {
    const q = new URLSearchParams({ accountId, month });
    const res = await fetch(`${API_BASE_URL}/web/getProCalendar?${q.toString()}`, { next: { revalidate: 30 } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export type ProFaq = { q: string; a: string };
export type ProLesson = {
  id: string;
  title: string;
  lessonType: string;
  description: string;
  place: string;
  timeText: string;
  target: string;
  priceText: string;
  sort: number;
  /** カレンダーでの色（#rrggbb）。空なら既定の紺 */
  color: string;
  /** 申込後に送るメールの文面（管理画面だけ。公開ページには来ない） */
  replyTemplate?: string;
  /** 公開ページだけ: 今日以降の公開日程（最大5件） */
  nextDates?: { id: string; startDate: string; endDate: string }[];
};
export type ProPublicPage = {
  accountId: string;
  accountName: string;
  thumbnailUrl?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  twitterUrl?: string;
  youtubeUrl?: string;
  tikTokUrl?: string;
  activityArea: string;
  career: string;
  greeting: string;
  videoUrl?: string;
  lineUrl?: string;
  receiverUrl?: string;
  faq: ProFaq[];
  lessonList: ProLesson[];
};

/** GET /web/getProPage（認証不要）。プロの公開ページ（LP）の中身。プロでなければ null */
export async function getProPage(accountId: string): Promise<ProPublicPage | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/web/getProPage?accountId=${encodeURIComponent(accountId)}`, {
      next: { revalidate: 30 },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * GET /web/auth/me（要ログイン）。Firebase ID トークンでログイン中のアカウントを返す。
 * サーバー側はアプリ用のトークン（m_account.fb_token）を書き換えないので、ここでログインしてもアプリはログアウトされない。
 */
export async function fetchMe(idToken: string): Promise<{ ok: true; me: WebMeModel } | { ok: false; error: WebApiError }> {
  try {
    const res = await fetch(`${API_BASE_URL}/web/auth/me`, {
      headers: { Authorization: `Bearer ${idToken}` },
      cache: "no-store",
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data as WebApiError };
    return { ok: true, me: data as WebMeModel };
  } catch {
    return { ok: false, error: { errorCode: "network" } };
  }
}

/** GET /web/searchGroup（認証不要）。公開グループの一覧を返す。 */
export async function searchGroups(params?: {
  prefecture?: number;
  q?: string;
  limit?: number;
  offset?: number;
}): Promise<GroupSearchModel[]> {
  const query = new URLSearchParams();
  if (params?.prefecture != null) query.set("prefecture", String(params.prefecture));
  if (params?.q) query.set("q", params.q);
  query.set("limit", String(params?.limit ?? 100));
  query.set("offset", String(params?.offset ?? 0));

  try {
    const res = await fetch(`${API_BASE_URL}/web/searchGroup?${query.toString()}`, requestInit);
    if (!res.ok) return [];
    const data: { groupList: GroupSearchModel[] } = await res.json();
    return data.groupList;
  } catch {
    return [];
  }
}

/** GET /web/getGroup（認証不要）。非公開・削除済み・存在しないグループは null。 */
export const getGroup = cache(async (id: string): Promise<WebGroupDetailModel | null> => {
  try {
    const res = await fetch(`${API_BASE_URL}/web/getGroup?id=${encodeURIComponent(id)}`, requestInit);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
});

/** 公開グループを全件取得する（ページを順に辿る）。 */
export async function searchAllGroups(): Promise<GroupSearchModel[]> {
  const pageSize = 100;
  const maxPages = 50;
  const all: GroupSearchModel[] = [];
  for (let page = 0; page < maxPages; page++) {
    const batch = await searchGroups({ limit: pageSize, offset: page * pageSize });
    all.push(...batch);
    if (batch.length < pageSize) break;
  }
  return all;
}
