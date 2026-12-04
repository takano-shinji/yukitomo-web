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

/**
 * 申込でいつも聞く項目（雪ともが申込者に連絡を取るための最小限）。
 * プロが作る「申込で聞く項目」には入れない（入っていても公開フォームでは二重に出さない）。
 * 電話番号はプロが項目に足したときだけ聞く。
 */
export const NAME_LABEL = "お名前";
export const EMAIL_LABEL = "メールアドレス";
export const PHONE_LABEL = "電話番号";
export const FIXED_LABELS = [NAME_LABEL, EMAIL_LABEL];
/** 申込で答えられる文字数（1項目） */
export const MAX_ANSWER_LEN = 200;

/** イベントの場所の種類 */
export type PlaceType = "ski" | "online";
/** オンラインの会議の URL の用意の仕方。auto = 雪ともが Google カレンダー経由で Meet を作る（準備中）、url = プロが貼る */
export type MeetMode = "auto" | "url";
/** 貼れる会議のサービス */
export type OnlineService = "Google Meet" | "Zoom" | "Teams";
/** 自動で Meet を作れるようになったら true にする（Google カレンダー連携のあと） */
export const AUTO_MEET_READY = false;
export const MAX_ONLINE_URL_LEN = 500;

/** 場所の表示（例: 志賀高原（○○ゲレンデ下）／オンライン（Zoom）） */
export function placeText(s: { placeType?: PlaceType; onlineService?: string; skiAreaName?: string; freeSkiAreaName?: string }): string {
  if (s.placeType === "online") return s.onlineService ? `オンライン（${s.onlineService}）` : "オンライン";
  return `${s.skiAreaName ?? ""}${s.freeSkiAreaName ? `（${s.freeSkiAreaName}）` : ""}`;
}

/**
 * 会議の URL を確かめて整える。Google Meet・Zoom・Teams のアドレスだけ受け付ける（ほかのサイトは null）。
 * Meet は末尾の ?authuser=… を外す。Zoom・Teams はパスワードなどが ? のあとに入るので残す
 */
export function normalizeOnlineUrl(v: unknown): { url: string; service: OnlineService } | null {
  if (typeof v !== "string") return null;
  const raw = v.trim();
  if (!raw || raw.length > MAX_ONLINE_URL_LEN || /\s/.test(raw)) return null;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase();
  if (host === "meet.google.com") {
    const m = /^\/([a-z]{3}-[a-z]{4}-[a-z]{3})\/?$/i.exec(u.pathname);
    return m ? { url: `https://meet.google.com/${m[1].toLowerCase()}`, service: "Google Meet" } : null;
  }
  if (host === "zoom.us" || host.endsWith(".zoom.us")) {
    // 会議の URL（/j/123…・/my/名前・/w/123…）だけ
    if (!/^\/(j|my|w)\/[A-Za-z0-9._-]+\/?$/.test(u.pathname)) return null;
    u.hash = "";
    return { url: u.toString(), service: "Zoom" };
  }
  if (host === "teams.microsoft.com" || host === "teams.live.com") {
    if (!/^\/(l\/meetup-join|meet)\//.test(u.pathname)) return null;
    u.hash = "";
    return { url: u.toString(), service: "Teams" };
  }
  return null;
}

/** 保存してある URL がどのサービスか（表示用）。分からなければ undefined */
export function onlineServiceOf(url: unknown): OnlineService | undefined {
  return normalizeOnlineUrl(url)?.service;
}

/** 公開ページで並び替えられるまとまり（基本情報は一番上、よくある質問は一番下で固定） */
export type ProSection = "lessons" | "calendar" | "products";
export const DEFAULT_SECTION_ORDER: ProSection[] = ["lessons", "calendar", "products"];
export const SECTION_LABELS: Record<ProSection, string> = { lessons: "レッスンメニュー", calendar: "カレンダー（スケジュール・申し込み）", products: "販売アイテム" };
/** 保存されている並び順を読む。3つがそろっていなければ、いつもの並びにする */
export function asSectionOrder(v: unknown): ProSection[] {
  if (!Array.isArray(v) || v.length !== DEFAULT_SECTION_ORDER.length) return [...DEFAULT_SECTION_ORDER];
  const set = new Set(v);
  return set.size === v.length && DEFAULT_SECTION_ORDER.every((k) => set.has(k)) ? (v as ProSection[]) : [...DEFAULT_SECTION_ORDER];
}

/** プロがページ情報で入れる SNS。公開ページとリッチメニューに出す */
export type SnsKey = "instagram" | "youtube" | "x" | "facebook" | "tiktok" | "note";
export const SNS_LIST: { key: SnsKey; label: string; hosts: string[]; placeholder: string }[] = [
  { key: "instagram", label: "Instagram", hosts: ["instagram.com"], placeholder: "https://www.instagram.com/…" },
  { key: "youtube", label: "YouTube", hosts: ["youtube.com", "youtu.be"], placeholder: "https://www.youtube.com/@…" },
  { key: "x", label: "X", hosts: ["x.com", "twitter.com"], placeholder: "https://x.com/…" },
  { key: "facebook", label: "Facebook", hosts: ["facebook.com", "fb.com"], placeholder: "https://www.facebook.com/…" },
  { key: "tiktok", label: "TikTok", hosts: ["tiktok.com"], placeholder: "https://www.tiktok.com/@…" },
  { key: "note", label: "note", hosts: ["note.com"], placeholder: "https://note.com/…" },
];
export const SNS_KEYS = SNS_LIST.map((s) => s.key);
/** リッチメニューに出せる SNS の数 */
export const MAX_MENU_SNS = 2;
export type SnsUrls = Record<SnsKey, string>;

/**
 * SNS の URL を確かめる。https で、そのサービスのドメイン（サブドメイン可）のものだけ通す。
 * 空なら ""、おかしければ null
 */
export function normalizeSnsUrl(key: SnsKey, v: unknown): string | null {
  if (v == null) return "";
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (s === "") return "";
  if (s.length > 300) return null;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase();
  const def = SNS_LIST.find((x) => x.key === key);
  if (!def || !def.hosts.some((h) => host === h || host.endsWith(`.${h}`))) return null;
  // ドメインだけ（アカウントがない）は受けない
  if (u.pathname === "/" || u.pathname === "") return null;
  return u.toString();
}

/** 保存されているリッチメニューの SNS を読む。知らないもの・重なり・多すぎは外す */
export function asMenuSns(v: unknown): SnsKey[] {
  if (!Array.isArray(v)) return [];
  const out: SnsKey[] = [];
  for (const k of v) if (SNS_KEYS.includes(k as SnsKey) && !out.includes(k as SnsKey)) out.push(k as SnsKey);
  return out.slice(0, MAX_MENU_SNS);
}

/** プロが作った項目のうち、いつも聞く2つを除いたもの */
export function customFields(fields: ApplyField[]): ApplyField[] {
  return fields.filter((f) => !FIXED_LABELS.includes(f.label.trim()));
}

/** 公開カレンダーのイベント */
export type ProCalendarSchedule = {
  id: string;
  eventName: string;
  startDate: string;
  endDate: string;
  skiAreaName?: string;
  freeSkiAreaName: string;
  /** 場所の種類。会議の URL は公開側には来ない */
  placeType: PlaceType;
  /** オンラインのとき、使う会議のサービス名（例: Zoom）。URL そのものは渡さない */
  onlineService?: OnlineService;
  contactAddress: string;
  comment: string;
  capacity?: number;
  lessonId?: string;
  lessonTitle?: string;
  lessonColor?: string;
  applyFields: ApplyField[];
  paymentType: number;
  paymentNote: string;
  /** 時間（"09:00"）。無ければ終日 */
  startTime?: string;
  endTime?: string;
  /** 申込数（キャンセルを除く）。数だけで、誰が申し込んだかは出さない */
  appliedCount: number;
};
/** ループ設定の枠1つ（公開用。残りの数だけで、誰が申し込んだかは出さない） */
export type ProLoopSlot = { date: string; start: string; end: string; remaining: number };
/** ループ設定（公開用）。startDate/endDate は期間、capacity は1枠の人数、slots はその月の枠 */
export type ProCalendarLoop = ProCalendarSchedule & { slots: ProLoopSlot[] };
export type ProCalendar = { accountName: string; scheduleList: ProCalendarSchedule[]; loopList?: ProCalendarLoop[] };

/** 日ごとの印。○ 空きあり / △ 残りわずか（その日の残りが1枠の人数の合計の2割以下）/ × 満席・受付なし */
export function dayMark(slots: { remaining: number }[], capacity: number): "○" | "△" | "×" {
  const left = slots.reduce((n, s) => n + s.remaining, 0);
  if (left === 0) return "×";
  return left <= slots.length * capacity * 0.2 ? "△" : "○";
}

/** 管理画面の申込者管理の1件 */
export type ProApplication = {
  id: string;
  name: string;
  email: string;
  phone: string;
  answers: Record<string, string>;
  status: "accepted" | "canceled";
  attendance: "" | "came" | "absent";
  memo: string;
  source: "web" | "manual" | "line";
  createdAt: string;
  /** 期限が来て中身を消したもの */
  purged: boolean;
  /** ループ設定の枠の申込のとき（日本時間） */
  slotDate?: string;
  slotStart?: string;
  slotEnd?: string;
  /** 入金を確認した日時（事前払い）。未確認なら空 */
  paidAt?: string;
};

/** 形式がこれのメニューは「商品」として扱う（時間・場所・日程なし、決済リンクで売る） */
export const PRODUCT_TYPE = "物販";

/** 画像は何枚まで載せられるか */
export const MAX_LESSON_IMAGES = 5;

export function isProduct(l: { lessonType?: string }): boolean {
  return (l.lessonType ?? "").trim() === PRODUCT_TYPE;
}

/** レッスンの受け付け方。schedule スケジュールから申し込み / line 公式 LINE で問い合わせ / both 両方 */
export type AcceptMode = "schedule" | "line" | "both";
export const ACCEPT_MODES: { key: AcceptMode; label: string; hint: string }[] = [
  { key: "schedule", label: "スケジュールから申し込み", hint: "「スケジュール追加」で作った日程に申し込んでもらいます" },
  { key: "line", label: "公式 LINE で問い合わせ", hint: "日程は相談して決めます。公開ページに「LINE で問い合わせる」ボタンが出ます" },
  { key: "both", label: "両方", hint: "日程への申し込みと、LINE での問い合わせの両方を受け付けます" },
];
export function asAcceptMode(v: unknown): AcceptMode {
  return v === "line" || v === "both" ? v : "schedule";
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
  /** 受け付け方（物販では使わない） */
  acceptMode?: AcceptMode;
  /** 公開ページに出すか（false は非公開） */
  isPublic?: boolean;
  /** 申込後に送るメールの文面（管理画面だけ。公開ページには来ない） */
  replyTemplate?: string;
  /** 公開ページだけ: 今日以降の公開日程（最大5件） */
  /** 近い日程。ループ設定の枠は loop: true（押すとその日の時間帯の一覧を開く） */
  nextDates?: { id: string; startDate: string; endDate: string; startTime?: string; loop?: boolean }[];
};

export type ProPublicPage = {
  accountId: string;
  accountName: string;
  /** 顔写真 */
  thumbnailUrl?: string;
  /** トップ画像（横長） */
  heroUrl?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  twitterUrl?: string;
  youtubeUrl?: string;
  tikTokUrl?: string;
  noteUrl?: string;
  activityArea: string;
  career: string;
  greeting: string;
  videoUrl?: string;
  lineUrl?: string;
  receiverUrl?: string;
  faq: ProFaq[];
  /** 公開ページの並び順 */
  sectionOrder: ProSection[];
  lessonList: ProLesson[];
};

/** 時間の表示（"09:00"〜"12:00" → "9:00〜12:00"）。無ければ空 */
export function timeRangeText(start?: string, end?: string): string {
  if (!start) return "";
  const t = (v: string) => v.replace(/^0(\d)/, "$1");
  return end ? `${t(start)}〜${t(end)}` : t(start);
}
