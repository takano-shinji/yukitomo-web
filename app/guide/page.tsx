import type { Metadata } from "next";
import Link from "next/link";
import { GUIDE_INDEX_TITLE, publishedGuides } from "@/lib/guides";
import { HOME_LINK_LABEL, SITE_NAME, SITE_URL } from "@/lib/site";
import JsonLd from "@/app/components/JsonLd";

/** 公開日を迎えた記事が1時間以内に一覧へ出るよう、定期的に作り直す */
export const revalidate = 3600;

export const metadata: Metadata = {
  title: GUIDE_INDEX_TITLE,
  description: `スキー・スノボのサークルの探し方や、一緒に滑る仲間・友達の見つけ方を紹介する、${SITE_NAME}のガイドです。`,
  alternates: { canonical: "/guide" },
};

export default function GuideIndexPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: HOME_LINK_LABEL, item: SITE_URL },
      { "@type": "ListItem", position: 2, name: GUIDE_INDEX_TITLE, item: `${SITE_URL}/guide` },
    ],
  };

  return (
    <main className="max-w-3xl mx-auto px-6 py-12 flex flex-col gap-8">
      <JsonLd data={jsonLd} />
      <nav aria-label="パンくずリスト" className="text-xs text-gray-400">
        <Link href="/" className="hover:underline">
          {HOME_LINK_LABEL}
        </Link>
        <span className="mx-2">›</span>
        <span>{GUIDE_INDEX_TITLE}</span>
      </nav>
      <div className="flex flex-col gap-3">
        <h1 className="text-xl md:text-2xl font-bold text-[#3d3d3d]">{GUIDE_INDEX_TITLE}</h1>
        <p className="text-sm text-gray-600 leading-relaxed">
          スキー・スノボのサークルの探し方や、一緒に滑る仲間・友達の見つけ方を紹介します。
        </p>
      </div>
      <ul className="flex flex-col gap-4">
        {publishedGuides().map((g) => (
          <li key={g.slug}>
            <Link
              href={`/guide/${g.slug}`}
              className="block rounded-xl border border-gray-200 px-5 py-4 hover:border-[#1a3060] hover:bg-gray-50 transition-colors"
            >
              <p className="font-bold text-[#1a1a1a] leading-relaxed">{g.title}</p>
              <p className="text-sm text-gray-500 mt-1 leading-relaxed">{g.description}</p>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
