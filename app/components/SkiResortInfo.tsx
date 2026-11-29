import { GELANDE_DISCOVERY, gelandeDiscoveryPrefectureUrl } from "@/lib/partners";

/**
 * 都道府県ページの下に置く「スキー場情報」の案内。
 * 同じ県のスキー場一覧（ゲレンデDISCOVERY）へリンクする。県ページがない県は全国の一覧へ。
 */
export default function SkiResortInfo({ prefectureName, slug }: { prefectureName: string; slug: string }) {
  const prefUrl = gelandeDiscoveryPrefectureUrl(slug);
  const href = prefUrl ?? GELANDE_DISCOVERY.topUrl;
  const heading = prefUrl ? `${prefectureName}のスキー場情報` : "全国のスキー場情報";
  const linkLabel = prefUrl ? `${prefectureName}のスキー場一覧を見る` : "全国のスキー場一覧を見る";

  return (
    <section className="py-10 px-4 md:px-8 bg-white">
      <div className="max-w-2xl mx-auto flex flex-col items-center gap-4 text-center">
        <h2 className="text-lg md:text-xl font-bold text-[#3d3d3d]">{heading}</h2>
        <p className="text-sm text-gray-600 leading-relaxed">
          {prefUrl ? `${prefectureName}のスキー場` : "全国のスキー場"}の料金・コース・口コミは、
          <br className="hidden sm:inline" />
          {GELANDE_DISCOVERY.name}で比較できます。
        </p>
        <a href={href} className="block w-fit">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={GELANDE_DISCOVERY.banner}
            width={384}
            height={128}
            loading="lazy"
            style={{ maxWidth: "100%", height: "auto" }}
            alt={`${heading}｜${GELANDE_DISCOVERY.name}`}
          />
        </a>
        <a href={href} className="text-sm font-bold text-[#1a3060] hover:underline">
          {linkLabel}（{GELANDE_DISCOVERY.name}）→
        </a>
      </div>
    </section>
  );
}
