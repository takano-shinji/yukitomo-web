/**
 * 相互リンク先「ゲレンデDISCOVERY」（全国のスキー場情報サイト）。
 * 都道府県ページから、同じ県のスキー場一覧ページへ案内する。
 */
export const GELANDE_DISCOVERY = {
  name: "ゲレンデDISCOVERY",
  topUrl: "https://naokiski2109.com/ski-resort/",
  banner:
    "https://naokiski2109.com/_emdash/api/media/file/01M8JGHHV3JW6QS3JGYHFH91NS.01M8JGHJDZ55GZ90SCZDKE8NMZ.png?_emdash_media=sha1%3Ad81c6d7a2bfa2869efb3b7ddb11211e9c9984fcd",
};

/**
 * 都道府県のスラッグ（lib/prefectures.ts と同じ英字名）→ ゲレンデDISCOVERY の県ページの URL。
 * 先方のサイトマップ（/ski-resort/i18n/sitemap-ja.xml）から作成。載っていない県は県ページがない。
 */
const PREFECTURE_PAGES: Record<string, string> = {
  hokkaido: "/ski-resort/area/hokkaido/",
  aichi: "/ski-resort/area/tokai/aichi/",
  akita: "/ski-resort/area/tohoku/akita/",
  aomori: "/ski-resort/area/tohoku/aomori/",
  ehime: "/ski-resort/area/shikoku/ehime/",
  fukui: "/ski-resort/area/tokai/fukui/",
  fukushima: "/ski-resort/area/tohoku/fukushima/",
  gifu: "/ski-resort/area/tokai/gifu/",
  gunma: "/ski-resort/area/kanto/gunma/",
  hiroshima: "/ski-resort/area/chugoku/hiroshima/",
  hyogo: "/ski-resort/area/kinki/hyogo/",
  ishikawa: "/ski-resort/area/tokai/ishikawa/",
  iwate: "/ski-resort/area/tohoku/iwate/",
  kanagawa: "/ski-resort/area/kanto/kanagawa/",
  kyoto: "/ski-resort/area/kinki/kyoto/",
  mie: "/ski-resort/area/tokai/mie/",
  miyagi: "/ski-resort/area/tohoku/miyagi/",
  nagano: "/ski-resort/area/koshinetsu-hokuriku/nagano/",
  nara: "/ski-resort/area/kinki/nara/",
  niigata: "/ski-resort/area/koshinetsu-hokuriku/niigata/",
  oita: "/ski-resort/area/kyushu-okinawa/oita/",
  okayama: "/ski-resort/area/chugoku/okayama/",
  saitama: "/ski-resort/area/kanto/saitama/",
  shiga: "/ski-resort/area/kinki/shiga/",
  shimane: "/ski-resort/area/chugoku/shimane/",
  shizuoka: "/ski-resort/area/tokai/shizuoka/",
  tochigi: "/ski-resort/area/kanto/tochigi/",
  tottori: "/ski-resort/area/chugoku/tottori/",
  toyama: "/ski-resort/area/tokai/toyama/",
  wakayama: "/ski-resort/area/kinki/wakayama/",
  yamagata: "/ski-resort/area/tohoku/yamagata/",
  yamaguchi: "/ski-resort/area/chugoku/yamaguchi/",
  yamanashi: "/ski-resort/area/koshinetsu-hokuriku/yamanashi/",
};

/** その県のスキー場ページの URL。県ページがなければ null */
export function gelandeDiscoveryPrefectureUrl(slug: string): string | null {
  const path = PREFECTURE_PAGES[slug];
  return path ? `https://naokiski2109.com${path}` : null;
}
