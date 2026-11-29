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
  if (code === "invalidAuth" || code === "firebaseProblem") return "ログインし直してください。";
  if (code === "network") return "通信できませんでした。接続を確認してください。";
  return "うまくいきませんでした。もう一度お試しください。";
}
