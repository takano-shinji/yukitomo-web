// プロ機能の型と色。ブラウザとサーバーの両方から使う（データベースには触らない）

export type SkiArea = { id: string; name: string };
export type ApplyField = { label: string; required: boolean };
export type ProFaq = { q: string; a: string };

/**
 * レッスン（プラン）の色。原色に近い明るい色。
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

/** 公開カレンダーのイベント */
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
  applyFields: ApplyField[];
  paymentType: number;
  paymentNote: string;
};
export type ProCalendar = { accountName: string; receiverUrl?: string; scheduleList: ProCalendarSchedule[] };

/** 形式がこれのメニューは「商品」として扱う（時間・場所・日程なし、決済リンクで売る） */
export const PRODUCT_TYPE = "物販";

/** 画像は何枚まで載せられるか */
export const MAX_LESSON_IMAGES = 5;

export function isProduct(l: { lessonType?: string }): boolean {
  return (l.lessonType ?? "").trim() === PRODUCT_TYPE;
}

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
  /** 物販だけ: 支払い方法（"link" = 支払いリンク） */
  paymentMethod?: string;
  /** 物販だけ: 決済ページの URL */
  paymentUrl?: string;
  /** 画像の URL（最大5枚、1枚目が代表） */
  images?: string[];
  /** YouTube の URL */
  videoUrl?: string;
  /** 物販だけ: 特長（1行ずつ） */
  features?: string[];
  /** 物販だけ: セット内容（1行ずつ） */
  includes?: string[];
  /** 物販だけ: 売り切れ */
  soldOut?: boolean;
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
