import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { GUIDE_INDEX_TITLE, guideBySlug, publishedGuides, type GuideBlock } from "@/lib/guides";
import { HOME_LINK_LABEL, SITE_NAME, SITE_URL } from "@/lib/site";
import JsonLd from "@/app/components/JsonLd";
import GuideCta from "../GuideCta";
import FeaturedGroup from "../FeaturedGroup";
import { getGroup } from "@/lib/api";
import type { WebGroupDetailModel } from "@/lib/types";

/**
 * 公開日が未来の記事は、ビルド時には作らず、公開日を過ぎてから最初のアクセスで作る。
 * 公開前の URL は 404 になり、その結果も1時間ごとに見直す。
 */
export const revalidate = 3600;

export function generateStaticParams() {
  return publishedGuides().map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const guide = guideBySlug(slug);
  if (!guide) return {};
  return {
    title: guide.title,
    description: guide.description,
    alternates: { canonical: `/guide/${guide.slug}` },
    openGraph: {
      type: "article",
      siteName: SITE_NAME,
      locale: "ja_JP",
      title: `${guide.title}｜${SITE_NAME}`,
      description: guide.description,
      publishedTime: guide.publishedAt,
      modifiedTime: guide.updatedAt ?? guide.publishedAt,
    },
  };
}

function formatDate(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return `${y}年${m}月${d}日`;
}

function Block({ block, groups }: { block: GuideBlock; groups: Map<string, WebGroupDetailModel> }) {
  switch (block.type) {
    case "h2":
      return <h2 className="text-lg md:text-xl font-bold text-[#1a1a1a] border-l-4 border-[#1a3060] pl-3 mt-6">{block.text}</h2>;
    case "h3":
      return <h3 className="text-base font-bold text-[#1a1a1a] mt-2">{block.text}</h3>;
    case "ul":
      return (
        <ul className="list-disc pl-5 flex flex-col gap-1.5">
          {block.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      );
    case "cta":
      return <GuideCta />;
    case "group": {
      // 非公開・削除済みのグループは表示しない
      const group = groups.get(block.groupId);
      return group ? <FeaturedGroup group={group} /> : null;
    }
    default:
      return <p>{block.text}</p>;
  }
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = guideBySlug(slug);
  if (!guide) notFound();

  const pageUrl = `${SITE_URL}/guide/${guide.slug}`;

  // 記事で紹介するグループの最新情報を取得する
  const groupIds = [...new Set(guide.body.flatMap((b) => (b.type === "group" ? [b.groupId] : [])))];
  const fetched = await Promise.all(groupIds.map((id) => getGroup(id)));
  const groups = new Map(
    fetched.flatMap((g, i) => (g ? [[groupIds[i], g] as [string, WebGroupDetailModel]] : []))
  );
  const others = publishedGuides().filter((g) => g.slug !== guide.slug).slice(0, 5);

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        headline: guide.title,
        description: guide.description,
        datePublished: guide.publishedAt,
        dateModified: guide.updatedAt ?? guide.publishedAt,
        mainEntityOfPage: pageUrl,
        author: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
        publisher: { "@id": `${SITE_URL}/#organization` },
        inLanguage: "ja",
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: HOME_LINK_LABEL, item: SITE_URL },
          { "@type": "ListItem", position: 2, name: GUIDE_INDEX_TITLE, item: `${SITE_URL}/guide` },
          { "@type": "ListItem", position: 3, name: guide.title, item: pageUrl },
        ],
      },
    ],
  };

  return (
    <main className="max-w-2xl mx-auto px-6 py-12 flex flex-col gap-8">
      <JsonLd data={jsonLd} />
      <nav aria-label="パンくずリスト" className="text-xs text-gray-400 leading-relaxed">
        <Link href="/" className="hover:underline">
          {HOME_LINK_LABEL}
        </Link>
        <span className="mx-2">›</span>
        <Link href="/guide" className="hover:underline">
          {GUIDE_INDEX_TITLE}
        </Link>
      </nav>

      <article className="flex flex-col gap-6">
        <header className="flex flex-col gap-3">
          <h1 className="text-xl md:text-2xl font-bold text-[#1a1a1a] leading-relaxed">{guide.title}</h1>
          <p className="text-xs text-gray-400">
            <time dateTime={guide.updatedAt ?? guide.publishedAt}>
              {guide.updatedAt ? `更新：${formatDate(guide.updatedAt)}` : formatDate(guide.publishedAt)}
            </time>
            <span className="mx-2">｜</span>
            {SITE_NAME}編集部
          </p>
          <p className="text-sm md:text-base text-gray-700 leading-loose">{guide.lead}</p>
        </header>

        <div className="flex flex-col gap-4 text-sm md:text-base text-gray-700 leading-loose">
          {guide.body.map((block, i) => (
            <Block key={i} block={block} groups={groups} />
          ))}
        </div>
      </article>

      {others.length > 0 && (
        <section className="border-t border-gray-100 pt-6 flex flex-col gap-3">
          <h2 className="text-base font-bold text-[#3d3d3d]">ほかの記事</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {others.map((g) => (
              <li key={g.slug}>
                <Link href={`/guide/${g.slug}`} className="text-[#1a3060] hover:underline">
                  {g.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
