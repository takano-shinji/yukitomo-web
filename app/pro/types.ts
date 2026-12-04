import type { MeetMode, PlaceType } from "@/lib/pro/shared";
import type { LoopRule } from "@/lib/pro/loopRule";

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
  /** 場所の種類（スキー場／オンライン） */
  placeType: PlaceType;
  /** オンラインの会議の URL（Meet・Zoom・Teams。管理画面だけ） */
  meetUrl: string;
  /** 会議の URL の用意の仕方 */
  meetMode: MeetMode;
  /** 会議のサービス名 */
  onlineService?: string;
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
  /** single: 日時を決める / multi: 複数選択 / loop: ループ設定 */
  scheduleType?: "single" | "multi" | "loop";
  /** 時間（"09:00"）。無ければ終日 */
  startTime?: string;
  endTime?: string;
  /** 複数選択で一緒に作ったものに同じ値 */
  seriesId?: string;
  /** 登録の返事だけ: 作った件数 */
  createdCount?: number;
  /** 複製の一覧だけ: 同じ名前のイベントが何回あるか */
  useCount?: number;
  /** 複製の一覧だけ: 同じ名前のイベントの一番新しい日にち */
  lastDate?: string;
  /** 申込数（キャンセルを除く） */
  appliedCount?: number;
  /** ループ設定のルール（ループのときだけ） */
  loopRule?: LoopRule;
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
  placeType: "場所",
  meetUrl: "会議の URL（Google Meet・Zoom・Teams のもの）",
  meetMode: "会議の URL の用意の仕方",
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
  timeText: "所要時間",
  target: "対象",
  priceText: "金額",
  sort: "表示順",
  ids: "並び順",
  thumbnailUrl: "顔写真",
  heroUrl: "トップ画像",
  sectionOrder: "公開ページの並び順",
  lessonList: "レッスンと販売アイテム（合わせて50件まで）",
  id: "レッスン・アイテム",
  lessonId: "レッスン",
  color: "色",
  visibility: "公開のしかた",
  groupId: "グループ（あなたがオーナーのグループ）",
  replyTemplate: "返信メールの文面",
  defaultReplyTemplate: "共通の返信メールの文面",
  paymentUrl: "決済ページの URL（https で始まるもの）",
  images: "画像（5枚まで）",
  dates: "日にち（今日以降で60日まで）",
  startTime: "開始時刻",
  endTime: "終了時刻",
  isPublic: "公開・非公開",
  features: "特長（10行まで、1行100文字まで）",
  includes: "セット内容（10行まで、1行100文字まで）",
  name: "お名前（100文字まで）",
  email: "メールアドレス",
  phone: "電話番号（数字とハイフン）",
  memo: "メモ（1000文字まで）",
  answers: "回答",
  attendance: "出欠",
  status: "状態",
  applicationId: "申込",
  loopRule: "ループ設定",
  loopFreq: "くり返し",
  loopWeekdays: "曜日",
  loopNthWeeks: "第何週か",
  loopTimes: "受け付ける時間帯（1枠以上取れる長さで、重ならないように）",
  loopSlotMinutes: "1枠の長さ",
  loopBufferMinutes: "前後の空き時間",
  loopShowDays: "何日先まで受け付けるか（1〜365日）",
  loopDeadlineHours: "締め切り",
  loopFrom: "期間の始まり",
  loopUntil: "期間の終わり",
  loopCapacity: "1枠の人数",
  day: "休みの日（今日から2年先まで）",
  dayOffList: "休みの日（200日まで）",
  slot: "枠（日にちと時間）",
  acceptMode: "受け付け方",
  sns: "SNS",
  "sns.instagram": "Instagram の URL",
  "sns.youtube": "YouTube の URL",
  "sns.x": "X の URL",
  "sns.facebook": "Facebook の URL",
  "sns.tiktok": "TikTok の URL",
  "sns.note": "note の URL",
  menuSns: "リッチメニューに出す SNS",
  mode: "使うメニュー",
  hidden: "表示する項目",
  questionKeyword: "キーワード",
  keyword: "キーワード",
  match: "合い方",
  replyText: "返す文",
  keywordReplies: "キーワード自動メッセージ（30件まで）",
  channelSecret: "チャネルシークレット",
  accessToken: "チャネルアクセストークン",
  liffId: "LIFF ID",
  customerTags: "タグ",
  customerMemo: "メモ",
  lineUserId: "お客さん",
  routeName: "経路の名前",
  routeMessage: "送る文",
  routes: "流入経路（50件まで）",
  paid: "入金の確認",
  range: "表示する期間",
};

/** 管理画面のループ設定の枠1つ（予約者の名前つき。プロ本人だけが見る） */
export type AdminLoopSlot = {
  eventId: string;
  date: string;
  start: string;
  end: string;
  /** 確定した申込数 */
  booked: number;
  /** キャンセルも含めた申込の数 */
  total: number;
  /** ほかの予定・予約と重なっている */
  blocked: boolean;
  /** 締め切りを過ぎた */
  closed: boolean;
  /** 「何日先まで」より先で、まだ公開ページに出ていない */
  later: boolean;
  dayOff: boolean;
  names: string[];
};

export function errorMessage(data: Record<string, unknown>): string {
  const code = String(data.errorCode ?? "");
  if (code === "invalidInput") {
    const field = FIELD_LABELS[String(data.field ?? "")] ?? "入力";
    return `「${field}」を確認してください。`;
  }
  if (code === "invalidScheduleDate") return "終了日は開始日と同じか、それより後にしてください。";
  if (code === "invalidScheduleTime") return "終了時刻は開始時刻より後にしてください。";
  if (code === "autoMeetNotReady") return "「自動で発行」はまだ使えません。「その他（URL を貼る）」を選んでください。";
  if (code === "onlineOnsitePayment") return "オンラインは現地払いにできません。事前払いか記載なしを選んでください。";
  if (code === "invalidScheduleId") return "このイベントは見つかりませんでした。";
  if (code === "tokenKeyMissing") return "いまは LINE とつなげません（雪ともの設定がまだです）。運営までご連絡ください。";
  if (code === "lineTokenInvalid") return "チャネルアクセストークンが正しくないようです。LINE Developers で発行し直したものを貼ってください。";
  if (code === "lineUnavailable") return "LINE に確認できませんでした。少し待ってからもう一度お試しください。";
  if (code === "lineNotConnected") return "公式 LINE とつながっていません。「LINE とつなぐ」でつないでください。";
  if (code === "richMenuHttpsOnly") return "この画面（https ではないサイト）からは LINE に反映できません。公開しているサイトの管理画面から反映してください。";
  if (code === "fontUnavailable") return "メニューの画像を作れませんでした。少し待ってから「今すぐ反映」を押してください。";
  if (code === "lineAlreadyLinked") return "この公式 LINE は、ほかのアカウントでつながっています。運営までご連絡ください。";
  if (code === "notProAccount") return "プロアカウントではありません。";
  if (code === "invalidAuth") return "ログインし直してください。";
  if (code === "privateLesson") return "非公開のレッスンには日程を作れません。レッスンメニューで公開にするか、別のレッスンを選んでください。";
  if (code === "lessonHasSchedule") {
    return `今日以降の日程が ${Number(data.count) || 1} 件あるため、非公開にできません。スケジュールで日程を削除してから切り替えてください。`;
  }
  if (code === "noLineUrl") return "LINE で問い合わせを受けるには、先に「ページ情報」で公式 LINE の URL を入れてください。";
  if (code === "lineOnlyLesson") return "このレッスンは「公式 LINE で問い合わせ」だけで受け付ける設定です。日程を作るときは、レッスンメニューで受け付け方を変えてください。";
  if (code === "slotUnavailable") return "この枠には入れられません（1枠の人数に達しているか、ほかの予約と時間が重なっています）。";
  if (code === "applicationFull") return "定員に達しているため受付にできません。定員を増やすか、ほかの申込をキャンセルにしてください。";
  if (code === "imageTooLarge") return "画像が大きすぎます（4MB まで）。";
  if (code === "imageType") return "JPEG・PNG・WebP の画像を選んでください。";
  if (code === "uploadUnavailable") return "いまは画像をアップロードできません。運営にお知らせください。";
  if (code === "network") return "通信できませんでした。接続を確認してください。";
  return "うまくいきませんでした。もう一度お試しください。";
}
