import Link from "next/link";
import { PREFECTURE_LIST, REGION_GROUPS } from "@/lib/prefectures";
import { PREFECTURE_LABEL, type GroupSearchModel } from "@/lib/types";

/** 都道府県名ごとのグループ数 */
export function countGroupsByPrefecture(groups: GroupSearchModel[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const g of groups) {
    const name = g.prefectures != null ? PREFECTURE_LABEL[g.prefectures] : undefined;
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

/** 地域×目的の検索に向けた、クロール可能な都道府県ページへのリンク集。 */
export default function PrefectureLinks({
  currentSlug,
  counts,
  showEmpty = false,
  heading = "都道府県からスキー・スノボ仲間を探す",
}: {
  currentSlug?: string;
  /** 都道府県名ごとのグループ数。未指定なら全都道府県を件数なしで出す。 */
  counts?: Map<string, number>;
  /** true なら、グループがない県も「0」として出す。false ならグループがある県だけ出す。 */
  showEmpty?: boolean;
  heading?: string;
}) {
  const slugByName = new Map(PREFECTURE_LIST.map((p) => [p.name, p.slug]));
  const regions = REGION_GROUPS.map((r) => ({
    label: r.label,
    prefectures: r.prefectures.filter((n) => !counts || showEmpty || (counts.get(n) ?? 0) > 0),
  })).filter((r) => r.prefectures.length > 0);
  if (regions.length === 0) return null;

  return (
    <section id="prefectures" className="py-16 px-6 md:px-12 bg-white scroll-mt-14">
      <div className="max-w-2xl mx-auto flex flex-col gap-6">
        <h2 className="text-xl md:text-2xl font-bold text-[#3d3d3d] text-center">{heading}</h2>
        {regions.map((region) => (
          <div key={region.label} className="flex flex-col gap-2">
            <span className="text-xs font-medium text-gray-400">{region.label}</span>
            <ul className="flex flex-wrap gap-2">
              {region.prefectures.map((name) => {
                const slug = slugByName.get(name)!;
                const current = slug === currentSlug;
                const count = counts?.get(name) ?? 0;
                const empty = counts != null && count === 0 && !current;
                return (
                  <li key={name}>
                    <Link
                      href={`/prefectures/${slug}`}
                      aria-current={current ? "page" : undefined}
                      className={`inline-block px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                        current
                          ? "bg-[#1a3060] text-white"
                          : empty
                            ? "bg-gray-50 text-gray-400 hover:bg-gray-100"
                            : "bg-gray-100 text-[#1a3060] hover:bg-gray-200"
                      }`}
                    >
                      {name}
                      {counts && (
                        <span
                          className={`ml-1.5 text-xs font-normal ${current ? "text-white/70" : empty ? "text-gray-300" : "text-gray-500"}`}
                          aria-label={`グループ${count}件`}
                        >
                          {count}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
