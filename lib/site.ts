/** 本番ドメイン。デプロイ先で NEXT_PUBLIC_SITE_URL を設定する（末尾スラッシュなし）。 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

export const SITE_NAME = "雪とも";

export const SITE_DESCRIPTION =
  "全国のスキー・スノボサークル、クラブチームが集結。あなたのレベルやホームゲレンデに合わせて、一緒に滑る仲間や友達が見つかる、スキー・スノボの仲間探しアプリ「雪とも」。";

/** 下層ページからトップへ戻るリンクの文言。トップで狙う検索語を含める */
export const HOME_LINK_LABEL = "スキー・スノボサークル検索";

export const HERO_BG =
  "https://storage.googleapis.com/studio-design-asset-files/projects/EjOQJw1oqJ/s-961x1704_v-fms_webp_cff9f9ba-5af5-40b1-a1b3-2fd5f8504676.webp";
