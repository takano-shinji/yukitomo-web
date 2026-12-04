/**
 * 公式 LINE のリッチメニュー（大きいサイズ 2500×1686）の区切り。
 * 画像を描くとき（app/api/pro-rich-menu）と、管理画面に出す「押せる場所の位置」の両方でこれを使い、ずれないようにする。
 *
 * 形:
 *   1段目 レッスンスケジュール（販売アイテムがあれば 左: スケジュール ／ 右: ショップ）
 *   2段目 初めての方へ ／ ご質問
 *   3段目 SNS（1つなら横いっぱい、2つなら半分ずつ。0なら段ごとなし）
 */
import { SNS_LIST, type SnsKey } from "./shared";

export const RICH_MENU_WIDTH = 2500;
export const RICH_MENU_HEIGHT = 1686;
/** 「ご質問」を押したときにトークへ送る文字（LINE 側の自動応答のキーワードにする） */
export const QUESTION_TEXT = "質問したい";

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

export function richMenuAreas(input: { hasShop: boolean; menuSns: { key: SnsKey; url: string }[] }): RichMenuArea[] {
  const sns = input.menuSns.slice(0, 2);
  const W = RICH_MENU_WIDTH;
  // 段の高さ（合計 1686）。SNS の段がないときは上の2段で分ける
  const rows = sns.length > 0 ? [740, 560, 386] : [960, 726];
  const y = [0, rows[0], rows[0] + rows[1]];
  const half = W / 2;
  const out: RichMenuArea[] = [];

  const schedule = { key: "schedule" as const, title: "レッスンスケジュール", sub: "日程を見て申し込む", action: { type: "uri" as const, path: PATHS.schedule } };
  if (input.hasShop) {
    out.push({ ...schedule, x: 0, y: y[0], w: half, h: rows[0] });
    out.push({ key: "shop", title: "ショップ", sub: "販売アイテムを見る", action: { type: "uri", path: PATHS.shop }, x: half, y: y[0], w: W - half, h: rows[0] });
  } else {
    out.push({ ...schedule, x: 0, y: y[0], w: W, h: rows[0] });
  }
  out.push({ key: "about", title: "初めての方へ", sub: "プロフィール・レッスン内容", action: { type: "uri", path: PATHS.about }, x: 0, y: y[1], w: half, h: rows[1] });
  out.push({ key: "question", title: "ご質問・ご相談", sub: "トークで気軽に相談", action: { type: "message", text: QUESTION_TEXT }, x: half, y: y[1], w: W - half, h: rows[1] });

  sns.forEach((s, i) => {
    const w = W / sns.length;
    const label = SNS_LIST.find((x) => x.key === s.key)?.label ?? s.key;
    out.push({ key: s.key, title: label, sub: "", action: { type: "uri", url: s.url }, x: Math.round(w * i), y: y[2], w: Math.round(w * (i + 1)) - Math.round(w * i), h: rows[2] });
  });
  return out;
}

/** 押したときの行き先を文字にする（公開ページの URL を組み立てる） */
export function areaTarget(area: RichMenuArea, publicPageUrl: string): string {
  const a = area.action;
  if (a.type === "message") return a.text;
  return "url" in a ? a.url : `${publicPageUrl}${a.path}`;
}
