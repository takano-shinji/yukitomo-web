import type { Metadata } from "next";
import Link from "next/link";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import CopyCode from "./CopyCode";

export const metadata: Metadata = {
  title: "リンク・バナーについて",
  description: `${SITE_NAME}へのリンクとバナーの貼り方のご案内です。サイトやブログ、グループのホームページで${SITE_NAME}を紹介していただく際にお使いください。`,
  alternates: { canonical: "/banner" },
};

const BANNER = `${SITE_URL}/banner/yukitomo-banner.png`;
const BANNER_2X = `${SITE_URL}/banner/yukitomo-banner@2x.png`;
const ALT = `${SITE_NAME}｜スキー・スノボのサークル・仲間募集が見つかる`;

const bannerCode = (href: string) =>
  `<a href="${href}" target="_blank" rel="noopener">
  <img src="${BANNER}"
       srcset="${BANNER_2X} 2x"
       width="384" height="128"
       alt="${ALT}">
</a>`;

const TEXT_LINK_CODE = `<a href="${SITE_URL}/" target="_blank" rel="noopener">${ALT}</a>`;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 text-sm text-gray-700 leading-relaxed">
      <h2 className="text-base font-bold text-[#3d3d3d]">{title}</h2>
      {children}
    </section>
  );
}

export default function BannerPage() {
  return (
    <main className="max-w-3xl mx-auto px-6 py-12 flex flex-col gap-10">
      <div className="flex flex-col gap-3">
        <h1 className="text-xl md:text-2xl font-bold text-[#3d3d3d]">リンク・バナーについて</h1>
        <p className="text-sm text-gray-600 leading-relaxed">
          {SITE_NAME}へのリンクは自由です。ご連絡は必要ありません。
          <br />
          サイトやブログ、グループのホームページで{SITE_NAME}を紹介していただける場合は、下のバナーやコードをお使いください。
        </p>
      </div>

      <Section title="バナー（384×128）">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/banner/yukitomo-banner.png"
          srcSet="/banner/yukitomo-banner@2x.png 2x"
          width={384}
          height={128}
          alt={ALT}
          className="max-w-full h-auto"
        />
        <p>次のコードを、サイトの HTML に貼り付けてください。</p>
        <CopyCode code={bannerCode(`${SITE_URL}/`)} />
      </Section>

      <Section title="グループのオーナーの方へ">
        <p>
          ご自身のグループのホームページやブログに貼る場合は、リンク先をグループのページにすると、訪問した方がそのままグループの情報を見られます。
        </p>
        <p>
          下のコードの <code className="bg-gray-100 rounded px-1">グループのページのURL</code>{" "}
          の部分を、{SITE_NAME}のグループページの URL（{SITE_URL}/groups/…）に置き換えてください。
        </p>
        <CopyCode code={bannerCode("グループのページのURL")} />
      </Section>

      <Section title="テキストリンク">
        <p>バナーを置けない場所では、文字のリンクもお使いいただけます。</p>
        <CopyCode code={TEXT_LINK_CODE} />
      </Section>

      <Section title="ご利用にあたって">
        <ul className="list-disc pl-5 flex flex-col gap-1">
          <li>バナー画像の色や形を変えての使用はご遠慮ください。大きさの調整は問題ありません。</li>
          <li>画像は、上のコードのまま当サイトのものを読み込む形でお使いいただけます。</li>
          <li>
            雪ともオンラインショップのバナーは
            <Link href="/shop/banner" className="text-[#1a3060] underline">
              こちら
            </Link>
            です。
          </li>
          <li>
            相互リンクのご相談やご不明な点は、
            <a href="https://yukitomo.com/contact/" className="text-[#1a3060] underline">
              お問い合わせ
            </a>
            からご連絡ください。
          </li>
        </ul>
      </Section>

      <p className="text-xs text-gray-500 border-t border-gray-100 pt-4">
        <Link href="/" className="text-[#1a3060] underline">
          {SITE_NAME}のトップページへ
        </Link>
      </p>
    </main>
  );
}
