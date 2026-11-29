import type { Metadata } from "next";
import { searchGroups } from "@/lib/api";
import { HERO_BG, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import { FAQS } from "@/lib/faq";
import { GUIDE_INDEX_TITLE, publishedGuides } from "@/lib/guides";
import Link from "next/link";
import JsonLd from "@/app/components/JsonLd";
import GroupsSection from "@/app/components/GroupsSection";
import AppBadges from "@/app/components/AppBadges";
import FaqSection from "@/app/components/FaqSection";
import PrefectureLinks from "@/app/components/PrefectureLinks";
import { PREFECTURE_LABEL } from "@/lib/types";

/** 新しく作られたグループが60秒ほどで反映されるよう、ページ自体も60秒ごとに作り直す */
export const revalidate = 60;

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: SITE_NAME,
      url: SITE_URL,
      description: SITE_DESCRIPTION,
      inLanguage: "ja",
    },
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/${encodeURIComponent("雪ともロゴ.png")}`,
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQS.map(({ q, a }) => ({
        "@type": "Question",
        name: q,
        acceptedAnswer: { "@type": "Answer", text: a },
      })),
    },
  ],
};

export default async function Home() {
  const groups = await searchGroups();

  return (
    <main className="flex flex-col">
      <JsonLd data={jsonLd} />
      {/* ヒーロー：初めて来た人に「何ができるか」を最初に伝え、下にグループ一覧の頭が見える高さにする */}
      <section
        className="relative min-h-[62vh] md:min-h-[72vh] flex flex-col items-center justify-center text-center text-white px-6 md:px-12 py-16"
        style={{ backgroundImage: `url(${HERO_BG})`, backgroundSize: "cover", backgroundPosition: "center" }}
      >
        <div className="absolute inset-0 bg-gradient-to-b from-[#14264d]/70 via-[#14264d]/55 to-[#14264d]/75" />
        <div className="relative z-10 max-w-2xl flex flex-col items-center gap-5 md:gap-6">
          <p className="text-xs md:text-sm tracking-widest text-white/85">
            一人で滑るよりも、みんなで滑る方がもっと楽しい！
          </p>
          <h1 className="text-[28px] md:text-5xl font-bold leading-snug md:leading-tight drop-shadow-sm">
            スキー・スノボの
            <br />
            サークル・仲間が
            <br className="md:hidden" />
            見つかる
          </h1>
          <p className="text-sm md:text-lg text-white/90 leading-relaxed">
            全国のサークル、クラブチームから、
            <br className="md:hidden" />
            レベルやホームゲレンデで探せます。
          </p>
          <div className="flex flex-col sm:flex-row items-center gap-3 mt-2">
            <a
              href="#groups"
              className="bg-white text-[#14264d] font-bold rounded-full px-8 py-3 shadow-lg hover:bg-white/90 transition-colors"
            >
              グループを探す
            </a>
            <a
              href="#prefectures"
              className="border border-white/70 text-white font-bold rounded-full px-8 py-3 hover:bg-white/10 transition-colors"
            >
              都道府県から探す
            </a>
          </div>
          <p className="text-xs text-white/70">アプリの利用・グループの閲覧は無料です</p>
        </div>
      </section>

      <GroupsSection groups={groups} />

      <PrefectureLinks
        availableNames={
          new Set(groups.flatMap((g) => (g.prefectures != null && PREFECTURE_LABEL[g.prefectures] ? [PREFECTURE_LABEL[g.prefectures]] : [])))
        }
      />

      {/* 雪ともとは（サービス紹介の本文） */}
      <section className="py-16 px-6 md:px-12 bg-gray-50">
        <div className="max-w-2xl mx-auto flex flex-col gap-8">
          <h2 className="text-xl md:text-2xl font-bold text-[#3d3d3d] text-center leading-relaxed">
            スキー・スノボ仲間が見つかる
            <br className="md:hidden" />
            「雪とも」とは
          </h2>
          <div className="flex flex-col gap-4 text-sm md:text-base text-[#3d3d3d] leading-loose">
            <p>
              「雪とも」は、全国のスキー・スノーボードのサークル、クラブチームと、一緒に滑る仲間や友達を探している人をつなぐ、スキー・スノボの仲間探しアプリです。
              一人で滑るのも楽しいけれど、仲間と滑ればもっと楽しい。そんな思いから、ウィンタースポーツのグループ探しをもっと気軽にしました。
            </p>
            <p>
              グループは、所在地（都道府県）やレベルで探せます。「初心者歓迎」「オールレベル」「中上級者中心」といったレベルの目安や、
              活動場所、次のスケジュールをグループごとに確認できるので、自分のペースやホームゲレンデに合った仲間が見つかります。
              スキーでもスノーボードでも使えます。
            </p>
            <p>
              気になるグループが見つかったら、アプリからオーナーにメッセージを送って参加申請。
              アプリのダウンロード、グループの閲覧、メッセージの送信まで、基本機能は無料で使えます。
            </p>
          </div>

          <div className="bg-white rounded-xl p-6 shadow-sm flex flex-col gap-3">
            <h3 className="font-bold text-[#1a1a1a]">こんな方におすすめです</h3>
            <ul className="list-disc pl-5 text-sm text-[#3d3d3d] leading-loose">
              <li>一緒に滑る仲間がいなくて、一人でゲレンデに行くことが多い方</li>
              <li>社会人になって、一緒にスキーやスノボに行く友達が減った方</li>
              <li>初心者でも気軽に参加できるサークルを探している方</li>
              <li>ホームゲレンデが同じ、近い仲間を見つけたい方</li>
              <li>スキー・スノボの仲間を募集したい、サークルやチームのオーナーの方</li>
            </ul>
            <a href="#groups" className="text-sm font-bold text-[#1a3060] hover:underline w-fit">
              グループを探す →
            </a>
          </div>
        </div>
      </section>

      {/* ご利用の流れ */}
      <section className="py-16 px-6 md:px-12 bg-white">
        <div className="max-w-2xl mx-auto flex flex-col items-center gap-10">
          <h2 className="text-xl md:text-2xl font-bold text-[#3d3d3d] tracking-wide">ご利用の流れ</h2>
          <div className="w-full flex flex-col gap-6">
            {[
              {
                step: "01",
                title: "アプリをダウンロード",
                desc: "App Store または Google Play から「雪とも」を無料でダウンロード。",
              },
              {
                step: "02",
                title: "グループを探す",
                desc: "所在地やレベルで絞り込み、自分に合ったグループを見つける。",
              },
              {
                step: "03",
                title: "オーナーにメッセージを送る",
                desc: "気になるグループのオーナーに参加申請のメッセージを送って、一緒に滑ろう！",
              },
            ].map(({ step, title, desc }) => (
              <div key={step} className="flex items-start gap-5">
                <div
                  className="shrink-0 w-12 h-12 rounded-full flex items-center justify-center text-white font-bold text-sm"
                  style={{ backgroundColor: "#1a3060" }}
                >
                  {step}
                </div>
                <div className="flex-1 pt-1">
                  <p className="font-bold text-[#1a1a1a] mb-1">{title}</p>
                  <p className="text-sm text-gray-500 leading-relaxed">{desc}</p>
                </div>
              </div>
            ))}
          </div>
          <AppBadges />
        </div>
      </section>

      {/* グループオーナー向け */}
      <section className="py-16 px-6 md:px-12" style={{ backgroundColor: "#2d3f55" }}>
        <div className="max-w-2xl mx-auto flex flex-col items-center gap-8 text-center">
          <p className="text-xs tracking-widest text-white/60 uppercase">For Group Owners</p>
          <h2 className="text-xl md:text-2xl font-bold text-white leading-relaxed">
            メンバー募集をしたい方はこちら
          </h2>
          <p className="text-sm text-white/70 leading-relaxed">
            新しく仲間を探している人が一番気にするのは、
            <br />
            <span className="text-white font-medium">「どんな人がいるか」</span>と<span className="text-white font-medium">「どんな活動をしているか」</span>です。
          </p>

          {/* アテンション */}
          <div className="flex items-center gap-3 w-full">
            <div className="flex-1 h-px bg-white/20" />
            <div className="flex items-center gap-2 bg-yellow-400 text-[#1a3060] text-xs font-bold px-4 py-1.5 rounded-full whitespace-nowrap">
              🏔 メンバー募集のポイント！
            </div>
            <div className="flex-1 h-px bg-white/20" />
          </div>

          {/* 2ステップ */}
          <div className="w-full flex flex-col gap-4 text-left">
            <div className="bg-white/10 rounded-xl p-5 flex gap-4">
              <div className="shrink-0 w-10 h-10 rounded-full bg-white/20 flex items-center justify-center text-white font-bold text-sm">
                01
              </div>
              <div>
                <p className="text-white font-bold mb-1">メンバーリストを充実させる</p>
                <p className="text-sm text-white/70 leading-relaxed">
                  既存のメンバーを雪ともアプリに招待して、グループページのメンバー一覧を充実させましょう。どんな仲間がいるかが伝わると、参加希望者が安心して応募できます。
                </p>
              </div>
            </div>
            <div className="bg-white/10 rounded-xl p-5 flex gap-4">
              <div className="shrink-0 w-10 h-10 rounded-full bg-white/20 flex items-center justify-center text-white font-bold text-sm">
                02
              </div>
              <div>
                <p className="text-white font-bold mb-1">活動スケジュールを登録する</p>
                <p className="text-sm text-white/70 leading-relaxed">
                  いつ・どこで滑るかをスケジュールに登録しましょう。活動の頻度や場所が明確なグループほど、グループ一覧の上位に表示され、新規メンバーに見つけてもらいやすくなります。
                </p>
              </div>
            </div>
          </div>

          <AppBadges />
          <p className="text-xs text-white/50">グループの作成はアプリから無料で行えます</p>
        </div>
      </section>

      <FaqSection />

      {/* 記事へのリンク（控えめに置く） */}
      <section className="py-10 px-6 md:px-12 bg-white border-t border-gray-100">
        <div className="max-w-2xl mx-auto flex flex-col gap-3">
          <h2 className="text-sm font-bold text-[#3d3d3d]">{GUIDE_INDEX_TITLE}</h2>
          <ul className="flex flex-col gap-1.5 text-sm">
            {publishedGuides().slice(0, 5).map((g) => (
              <li key={g.slug}>
                <Link href={`/guide/${g.slug}`} className="text-[#1a3060] hover:underline">
                  {g.title}
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/guide" className="text-xs text-gray-500 hover:underline w-fit">
            記事の一覧を見る →
          </Link>
        </div>
      </section>

      {/* Section 5: CTA */}
      <section className="py-16 px-6 md:px-12 bg-white">
        <div
          className="max-w-3xl mx-auto rounded-xl py-12 md:py-16 px-6 md:px-12 flex flex-col items-center gap-8 text-center"
          style={{ backgroundColor: "#1a3060" }}
        >
          <h2 className="text-xl md:text-2xl font-bold text-white">
            さあ、雪ともと最高のシーズンを作ろう！
          </h2>
          <AppBadges />
        </div>
      </section>
    </main>
  );
}
