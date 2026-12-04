/**
 * 申込完了の画面に渡す「イベントの情報」。お客さんが入力した個人情報は入れない。
 * ブラウザの sessionStorage に一時的に置く（タブを閉じれば消える）。使えない環境では何もしない。
 */
export type ApplyDoneSummary = {
  accountName: string;
  eventName: string;
  period: string;
  place: string;
  payment: string;
  contact: string;
  /** オンラインのとき、受け付けたあとにサーバーから返ってくる会議の URL（Meet・Zoom・Teams） */
  meetUrl?: string;
  /** オンラインのループ設定の枠。参加用のリンクは、支払いの確認後にメールで届く */
  meetLater?: boolean;
};

const KEY = "yukitomo-pro-apply-done";

export function saveApplyDone(summary: ApplyDoneSummary): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(summary));
  } catch {
    // 保存できなくても完了画面は一般的な文面で出る
  }
}

let cached: { raw: string | null; value: ApplyDoneSummary | null } | null = null;

export function readApplyDone(): ApplyDoneSummary | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(KEY);
  } catch {
    raw = null;
  }
  // useSyncExternalStore は同じ値なら同じ参照を返す必要がある
  if (cached && cached.raw === raw) return cached.value;
  let value: ApplyDoneSummary | null = null;
  try {
    value = raw ? (JSON.parse(raw) as ApplyDoneSummary) : null;
  } catch {
    value = null;
  }
  cached = { raw, value };
  return value;
}
