export type ApplyField = { label: string; required: boolean };

/** /web/pro の WebProScheduleModel */
export type ProSchedule = {
  id: string;
  eventName: string;
  startDate: string;
  endDate: string;
  skiAreaId?: string;
  skiAreaName?: string;
  freeSkiAreaName: string;
  contactAddress: string;
  isOpen: boolean;
  comment: string;
  capacity?: number;
  lessonId?: string;
  lessonTitle?: string;
  lessonColor?: string;
  /** event: 誰でも / group: グループのメンバー先行 */
  visibility: "event" | "group";
  groupId?: string;
  groupName?: string;
  applyFields: ApplyField[];
  paymentType: number;
  paymentNote: string;
};

export const PAYMENT_LABELS: Record<number, string> = {
  0: "記載なし",
  1: "現地払い",
  2: "事前払い",
};

/** API の invalidInput の field を、画面の項目名に */
export const FIELD_LABELS: Record<string, string> = {
  eventName: "イベント名",
  startDate: "開始日",
  endDate: "終了日",
  skiAreaId: "スキー場",
  freeSkiAreaName: "スキー場名（自由入力）",
  contactAddress: "連絡先",
  comment: "詳細",
  capacity: "定員",
  applyFields: "申込で聞く項目",
  paymentType: "支払い",
  paymentNote: "支払いの補足",
  receiverUrl: "受け取り口の URL",
  month: "月",
  activityArea: "活動エリア",
  career: "経歴",
  greeting: "あいさつ",
  videoUrl: "動画の URL（YouTube）",
  lineUrl: "公式 LINE の URL",
  faq: "よくある質問",
  title: "レッスン名",
  lessonType: "形式",
  description: "内容",
  place: "場所",
  timeText: "時間",
  target: "対象",
  priceText: "金額",
  sort: "表示順",
  lessonList: "レッスンメニュー（50件まで）",
  id: "レッスン",
  lessonId: "レッスンメニュー",
  color: "色",
  visibility: "公開のしかた",
  groupId: "グループ（あなたがオーナーのグループ）",
  replyTemplate: "返信メールの文面",
  defaultReplyTemplate: "共通の返信メールの文面",
  paymentUrl: "決済ページの URL（https で始まるもの）",
  images: "画像（5枚まで）",
  features: "特長（10行まで、1行100文字まで）",
  includes: "セット内容（10行まで、1行100文字まで）",
};

export function errorMessage(data: Record<string, unknown>): string {
  const code = String(data.errorCode ?? "");
  if (code === "invalidInput") {
    const field = FIELD_LABELS[String(data.field ?? "")] ?? "入力";
    return `「${field}」を確認してください。`;
  }
  if (code === "invalidScheduleDate") return "終了日は開始日と同じか、それより後にしてください。";
  if (code === "invalidScheduleId") return "このイベントは見つかりませんでした。";
  if (code === "notProAccount") return "プロアカウントではありません。";
  if (code === "invalidAuth") return "ログインし直してください。";
  if (code === "imageTooLarge") return "画像が大きすぎます（4MB まで）。";
  if (code === "imageType") return "JPEG・PNG・WebP の画像を選んでください。";
  if (code === "uploadUnavailable") return "いまは画像をアップロードできません。運営にお知らせください。";
  if (code === "network") return "通信できませんでした。接続を確認してください。";
  return "うまくいきませんでした。もう一度お試しください。";
}
