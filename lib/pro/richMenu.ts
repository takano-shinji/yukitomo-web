/**
 * 公式 LINE のリッチメニュー（大きいサイズ 2500×1686）の区切り。
 * 画像を描くとき（app/api/pro-rich-menu）と、管理画面に出す「押せる場所の位置」の両方でこれを使い、ずれないようにする。
 *
 * 形（表示スイッチで消した項目は詰める。段の中が空なら段ごとなし）:
 *   1段目 レッスンスケジュール（販売アイテムがあれば 左: スケジュール ／ 右: ショップ）
 *   2段目 初めての方へ ／ ご質問
 *   3段目 SNS（1つなら横いっぱい、2つなら半分ずつ）
 */
import { SNS_LIST, type SnsKey } from "./shared";

export const RICH_MENU_WIDTH = 2500;
export const RICH_MENU_HEIGHT = 1686;
/**
 * 「ご質問・ご相談」のキーワード（はじめの値）。
 * 雪とも公式のメニューでは、押すとキーボードが開き、打つ欄にこのキーワードが入る。
 * 返す文は「自動メッセージ」のキーワード自動メッセージで決める（lib/pro/lineAutoMessage.ts）。
 * 自分で貼るときは「テキストを送る」でこのキーワードを送る設定にする。
 */
export const DEFAULT_QUESTION_KEYWORD = "ご質問";
export const MAX_QUESTION_KEYWORD = 20;

export type RichMenuAreaKey = "schedule" | "shop" | "about" | "question" | SnsKey;
export type RichMenuArea = {
  key: RichMenuAreaKey;
  title: string;
  sub: string;
  /** 押したときに開く先。question はトークに文字を送る */
  action: { type: "uri"; path: string } | { type: "uri"; url: string } | { type: "message"; text: string };
  x: number;
  y: number;
  w: number;
  h: number;
};

/** 公開ページの中の行き先（/pros/<id> からの続き） */
const PATHS = { schedule: "#schedule", shop: "#shop", about: "" } as const;

/** 表示スイッチで消せる項目（SNS は「メニューに出す SNS」で選ぶ） */
export const RICH_MENU_ITEMS = [
  { key: "schedule", label: "レッスンスケジュール" },
  { key: "shop", label: "ショップ" },
  { key: "about", label: "初めての方へ" },
  { key: "question", label: "ご質問・ご相談" },
] as const;
export type RichMenuItemKey = (typeof RICH_MENU_ITEMS)[number]["key"];
const ITEM_KEYS: readonly string[] = RICH_MENU_ITEMS.map((x) => x.key);

/** 消している項目の一覧（DB の jsonb から）。知らないものは捨てる */
export function asHiddenItems(v: unknown): RichMenuItemKey[] {
  if (!Array.isArray(v)) return [];
  return RICH_MENU_ITEMS.map((x) => x.key).filter((k) => v.includes(k));
}
export function isHiddenItemList(v: unknown): v is RichMenuItemKey[] {
  return Array.isArray(v) && v.length <= ITEM_KEYS.length && v.every((k) => typeof k === "string" && ITEM_KEYS.includes(k)) && new Set(v).size === v.length;
}

/** 段の高さの割合（3段そろったときの px。合計 1686） */
const ROW_WEIGHTS = [740, 560, 386];

type Cell = Omit<RichMenuArea, "x" | "y" | "w" | "h">;

/**
 * 押せる場所の一覧。出す項目だけを段ごとに並べ、空いた段は詰める（高さは残った段で分け直す）。
 * すべて消していれば空の配列（メニューなし）。
 */
export function richMenuAreas(input: {
  hasShop: boolean;
  menuSns: { key: SnsKey; url: string }[];
  hidden?: readonly string[];
  questionKeyword?: string;
  /** 申し込みを LINE で受けるプロ: スケジュールとショップは LINE の中のページ（LIFF）を開く */
  liffId?: string | null;
}): RichMenuArea[] {
  const hidden = new Set(input.hidden ?? []);
  const liff = (q: string) => `https://liff.line.me/${input.liffId}${q}`;
  const show = (k: RichMenuItemKey) => !hidden.has(k);
  const W = RICH_MENU_WIDTH;

  const top: Cell[] = [];
  if (show("schedule"))
    top.push({ key: "schedule", title: "レッスンスケジュール", sub: "日程を見て申し込む", action: input.liffId ? { type: "uri", url: liff("") } : { type: "uri", path: PATHS.schedule } });
  if (input.hasShop && show("shop"))
    top.push({ key: "shop", title: "ショップ", sub: "販売アイテムを見る", action: input.liffId ? { type: "uri", url: liff("?view=shop") } : { type: "uri", path: PATHS.shop } });
  const middle: Cell[] = [];
  if (show("about")) middle.push({ key: "about", title: "初めての方へ", sub: "プロフィール・レッスン内容", action: { type: "uri", path: PATHS.about } });
  if (show("question")) middle.push({ key: "question", title: "ご質問・ご相談", sub: "トークで気軽に相談", action: { type: "message", text: input.questionKeyword || DEFAULT_QUESTION_KEYWORD } });
  const bottom: Cell[] = input.menuSns.slice(0, 2).map((s) => ({
    key: s.key,
    title: SNS_LIST.find((x) => x.key === s.key)?.label ?? s.key,
    sub: "",
    action: { type: "uri", url: s.url },
  }));

  const rows = [top, middle, bottom].map((cells, i) => ({ cells, weight: ROW_WEIGHTS[i] })).filter((r) => r.cells.length > 0);
  const total = rows.reduce((n, r) => n + r.weight, 0);
  const out: RichMenuArea[] = [];
  let acc = 0;
  rows.forEach((r) => {
    // 端数は足し上げてから丸め、最後の段がちょうど下の端に届くようにする
    const y = Math.round((acc / total) * RICH_MENU_HEIGHT);
    acc += r.weight;
    const h = Math.round((acc / total) * RICH_MENU_HEIGHT) - y;
    const n = r.cells.length;
    r.cells.forEach((c, i) => {
      const x = Math.round((W * i) / n);
      out.push({ ...c, x, y, w: Math.round((W * (i + 1)) / n) - x, h });
    });
  });
  return out;
}

/** 押したときの行き先を文字にする（公開ページの URL を組み立てる） */
export function areaTarget(area: RichMenuArea, publicPageUrl: string): string {
  const a = area.action;
  if (a.type === "message") return a.text;
  return "url" in a ? a.url : `${publicPageUrl}${a.path}`;
}
