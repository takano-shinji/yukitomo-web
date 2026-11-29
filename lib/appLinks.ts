/** 雪ともアプリのストアページ */
export const APP_STORE_URL = "https://apps.apple.com/jp/app/%E9%9B%AA%E3%81%A8%E3%82%82/id1550594097";
export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.yukitomo.app&hl=ja";

/** スマホの種類に合うストアの URL。パソコンなど判別できないときは null */
export function storeUrlForDevice(userAgent: string): string | null {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return APP_STORE_URL;
  // iPadOS の Safari はパソコン版の UA を名乗るので、タッチ対応かどうかで見分ける
  if (/Macintosh/i.test(userAgent) && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1) return APP_STORE_URL;
  if (/Android/i.test(userAgent)) return PLAY_STORE_URL;
  return null;
}
