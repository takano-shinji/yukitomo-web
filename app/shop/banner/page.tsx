import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL } from "@/lib/site";
import CopyCode from "@/app/banner/CopyCode";

const SHOP_NAME = "雪ともオンラインショップ";

export const metadata: Metadata = {
  title: "リンク・バナーについて（オンラインショップ）",
  description: `${SHOP_NAME}へのリンクとバナーの貼り方のご案内です。サイトやブログ、グループのホームページで${SHOP_NAME}を紹介していただく際にお使いください。`,
  alternates: { canonical: "/shop/banner" },
};

const SHOP_URL = `${SITE_URL}/shop`;
const BANNER = `${SITE_URL}/banner/yukitomo-shop-banner.png`;
const BANNER_2X = `${SITE_URL}/banner/yukitomo-shop-banner@2x.png`;
const ALT = `${SHOP_NAME}｜ゴーグル・グッズの通販`;

const BANNER_CODE = `<a href="${SHOP_URL}" target="_blank" rel="noopener">
  <img src="${BANNER}"
       srcset="${BANNER_2X} 2x"
       width="384" height="128"
       alt="${ALT}">
</a>`;

const TEXT_LINK_CODE = `<a href="${SHOP_URL}" target="_blank" rel="noopener">${ALT}</a>`;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 text-sm text-gray-700 leading-relaxed">
      <h2 className="text-base font-bold text-[#3d3d3d]">{title}</h2>
      {children}
    </section>
  );
}

export default function ShopBannerPage() {
  return (
    <main className="max-w-3xl mx-auto px-6 py-12 flex flex-col gap-10">
      <div className="flex flex-col gap-3">
        <h1 className="text-xl md:text-2xl font-bold text-[#3d3d3d]">
          リンク・バナーについて（オンラインショップ）
        </h1>
        <p className="text-sm text-gray-600 leading-relaxed">
          {SHOP_NAME}へのリンクは自由です。ご連絡は必要ありません。
          <br />
          サイトやブログ、グループのホームページで{SHOP_NAME}を紹介していただける場合は、下のバナーやコードをお使いください。
        </p>
      </div>

      <Section title="バナー（384×128）">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/banner/yukitomo-shop-banner.png"
          srcSet="/banner/yukitomo-shop-banner@2x.png 2x"
          width={384}
          height={128}
          alt={ALT}
          className="max-w-full h-auto"
        />
        <p>次のコードを、サイトの HTML に貼り付けてください。</p>
        <CopyCode code={BANNER_CODE} />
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
            スキー・スノボの仲間探しのサイト（雪とも）のバナーは
            <Link href="/banner" className="text-[#1a3060] underline">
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
        <Link href="/shop" className="text-[#1a3060] underline">
          {SHOP_NAME}のトップページへ
        </Link>
      </p>
    </main>
  );
}
