import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getProCalendar, getProPage } from "@/lib/pro/service";
import { isProduct, lessonColorOrDefault, type ProLesson } from "@/lib/pro/shared";
import { toYoutubeEmbed } from "@/lib/pro/youtube";
import Gallery from "@/app/shop/[id]/Gallery";
import ProPublicCalendar from "./ProPublicCalendar";

export const revalidate = 30;

function thisMonth(): string {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000); // 日本時間
  return now.toISOString().slice(0, 7);
}

/** 利用者が入力した URL は https のものだけリンクにする */
function safeUrl(url?: string): string | null {
  return url && /^https:\/\//.test(url) ? url : null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const page = /^[0-9]{1,9}$/.test(id) ? await getProPage(id) : null;
  if (!page) return { title: "ページが見つかりません", robots: { index: false } };
  const name = page.accountName || "プロ";
  const area = page.activityArea ? `（${page.activityArea}）` : "";
  return {
    title: `${name}のスキーレッスン${area}`,
    description: page.greeting ? page.greeting.slice(0, 120) : `${name}のレッスン・スケジュールと申し込み。`,
    openGraph: page.thumbnailUrl ? { images: [page.thumbnailUrl] } : undefined,
  };
}

const sectionTitle = "text-lg md:text-xl font-bold text-[#3d3d3d]";
const ctaCls =
  "inline-flex min-h-11 items-center justify-center rounded-lg px-5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a3060]";

export default async function ProPublicPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9]{1,9}$/.test(id)) notFound();
  const [page, calendar] = await Promise.all([getProPage(id), getProCalendar(id, thisMonth())]);
  if (!page || !calendar) notFound();

  const sns = [
    { label: "Instagram", url: safeUrl(page.instagramUrl) },
    { label: "YouTube", url: safeUrl(page.youtubeUrl) },
    { label: "X", url: safeUrl(page.twitterUrl) },
    { label: "Facebook", url: safeUrl(page.facebookUrl) },
    { label: "TikTok", url: safeUrl(page.tikTokUrl) },
  ].filter((s) => s.url);
  const lineUrl = safeUrl(page.lineUrl);
  const videoUrl = safeUrl(page.videoUrl);
  const lessons = page.lessonList.filter((l) => !isProduct(l));
  const products = page.lessonList.filter((l) => isProduct(l) && safeUrl(l.paymentUrl));

  return (
    <main className="max-w-5xl mx-auto w-full px-4 py-10 md:py-14 flex flex-col gap-12">
      {/* プロフィール */}
      <section className="flex flex-col items-center gap-4 text-center md:flex-row md:items-start md:text-left md:gap-8">
        {page.thumbnailUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={page.thumbnailUrl} alt="" className="h-32 w-32 shrink-0 rounded-full object-cover md:h-40 md:w-40" />
        )}
        <div className="flex flex-col gap-2">
          <p className="text-xs font-bold tracking-wide text-[#1a3060]">スキーレッスン</p>
          <h1 className="text-2xl md:text-3xl font-bold text-[#3d3d3d]">{page.accountName || "プロ"}</h1>
          {page.activityArea && <p className="text-sm text-gray-600">活動エリア：{page.activityArea}</p>}
          {page.career && <p className="whitespace-pre-wrap text-sm text-[#3d3d3d]">{page.career}</p>}
          {sns.length > 0 && (
            <ul className="flex flex-wrap justify-center gap-3 pt-1 md:justify-start">
              {sns.map((s) => (
                <li key={s.label}>
                  <a href={s.url!} target="_blank" rel="noopener noreferrer" className="text-sm underline text-[#1a3060]">
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap justify-center gap-3 pt-2 md:justify-start">
            <a href="#schedule" className={`${ctaCls} bg-[#1a3060] text-white hover:bg-[#14264d]`}>
              スケジュールを見る
            </a>
            {lineUrl && (
              <a href={lineUrl} target="_blank" rel="noopener noreferrer" className={`${ctaCls} bg-[#06C755] text-white hover:bg-[#05a648]`}>
                LINEで問い合わせ
              </a>
            )}
          </div>
        </div>
      </section>

      {page.greeting && (
        <section className="flex flex-col gap-3">
          <h2 className={sectionTitle}>私のレッスン</h2>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#3d3d3d]">{page.greeting}</p>
          {videoUrl && <VideoBlock url={videoUrl} title="レッスン動画" />}
        </section>
      )}

      {lessons.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className={sectionTitle}>レッスンプログラム</h2>
          <ul className="grid gap-4 md:grid-cols-2">
            {lessons.map((l) => (
              <LessonCard key={l.id} lesson={l} />
            ))}
          </ul>
        </section>
      )}

      {products.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className={sectionTitle}>商品</h2>
          <ul className="grid gap-4 md:grid-cols-2">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </ul>
        </section>
      )}

      <section id="schedule" className="flex flex-col gap-4 scroll-mt-20">
        <h2 className={sectionTitle}>スケジュール・申し込み</h2>
        {/* ?event=…&date=… で、そのイベントの月を開いて詳細を出す（URL を読むので Suspense で包む） */}
        <Suspense fallback={null}>
          <ProPublicCalendar accountId={id} initialMonth={thisMonth()} initial={calendar} />
        </Suspense>
      </section>

      {page.faq.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className={sectionTitle}>よくある質問</h2>
          <div className="flex flex-col divide-y divide-gray-200 rounded-xl border border-gray-200">
            {page.faq.map((f, i) => (
              <details key={i} className="p-4">
                <summary className="cursor-pointer text-sm font-bold text-[#3d3d3d]">Q. {f.q}</summary>
                <p className="whitespace-pre-wrap pt-2 text-sm text-[#3d3d3d]">{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      <section className="flex flex-col items-center gap-3 rounded-xl bg-[#f0f4fa] p-6 text-center">
        <h2 className={sectionTitle}>お問い合わせ</h2>
        <p className="text-sm text-[#3d3d3d]">レッスンの内容・日程・キャンセルのご連絡などは、講師に直接お問い合わせください。</p>
        {lineUrl ? (
          <a href={lineUrl} target="_blank" rel="noopener noreferrer" className={`${ctaCls} bg-[#06C755] text-white hover:bg-[#05a648]`}>
            LINEで問い合わせ
          </a>
        ) : (
          <p className="text-xs text-gray-500">問い合わせ先は、各イベントの詳細をご確認ください。</p>
        )}
      </section>
    </main>
  );
}

function formatMd(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const w = "日月火水木金土"[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}/${d}(${w})`;
}

function LessonCard({ lesson: l }: { lesson: ProLesson }) {
  const dates = l.nextDates ?? [];
  return (
    <li
      id={`lesson-${l.id}`}
      className="flex flex-col gap-3 rounded-xl border border-gray-200 border-l-8 p-5 scroll-mt-20"
      style={{ borderLeftColor: lessonColorOrDefault(l.color) }}
    >
      <div className="flex flex-col gap-1">
        {l.lessonType && <span className="self-start rounded-full bg-[#f0f4fa] px-2 py-0.5 text-xs font-bold text-[#1a3060]">{l.lessonType}</span>}
        <h3 className="text-base font-bold text-[#3d3d3d]">{l.title}</h3>
      </div>
      <Media item={l} />
      {l.description && <p className="whitespace-pre-wrap text-sm text-[#3d3d3d]">{l.description}</p>}
      {(l.place || l.timeText) && (
        <dl className="grid grid-cols-[3.5rem_1fr] gap-x-3 gap-y-1 text-sm">
          {l.place && (
            <>
              <dt className="text-gray-500">場所</dt>
              <dd>{l.place}</dd>
            </>
          )}
          {l.timeText && (
            <>
              <dt className="text-gray-500">時間</dt>
              <dd>{l.timeText}</dd>
            </>
          )}
        </dl>
      )}
      {l.priceText && (
        <div className="rounded-lg bg-[#fafafa] px-3 py-2">
          <p className="text-xs text-gray-500">金額</p>
          <p className="whitespace-pre-wrap text-sm font-bold text-[#3d3d3d]">{l.priceText}</p>
        </div>
      )}
      {dates.length > 0 ? (
        <div className="mt-auto flex flex-col gap-2">
          <p className="text-xs text-gray-500">次の日程（押すと詳細と申し込みへ）</p>
          <ul className="flex flex-wrap gap-2">
            {dates.map((d) => (
              <li key={d.id}>
                <a
                  href={`?event=${d.id}&date=${d.startDate}#schedule`}
                  className="inline-flex min-h-9 items-center rounded-full border border-[#1a3060] px-3 text-sm font-bold text-[#1a3060] hover:bg-[#f0f4fa]"
                >
                  {d.startDate === d.endDate ? formatMd(d.startDate) : `${formatMd(d.startDate)}〜${formatMd(d.endDate)}`}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <a href="#schedule" className="mt-auto text-sm font-bold underline text-[#1a3060]">
          スケジュールを見る →
        </a>
      )}
    </li>
  );
}

/** 画像（複数ならサムネイル付き）と動画 */
function Media({ item }: { item: ProLesson }) {
  const images = (item.images ?? []).filter((u) => safeUrl(u));
  const videoUrl = safeUrl(item.videoUrl);
  if (images.length === 0 && !videoUrl) return null;
  return (
    <div className="flex flex-col gap-3">
      {images.length > 0 && <Gallery images={images} alt={item.title} />}
      {videoUrl && <VideoBlock url={videoUrl} title={`${item.title}の動画`} />}
    </div>
  );
}

/** YouTube を埋め込む。埋め込めない形の URL ならリンクだけ出す */
function VideoBlock({ url, title }: { url: string; title: string }) {
  const embed = toYoutubeEmbed(url);
  if (!embed) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className={`${ctaCls} self-start border border-[#1a3060] text-[#1a3060] hover:bg-[#f0f4fa]`}>
        動画を見る（YouTube）
      </a>
    );
  }
  return (
    <div className="aspect-video w-full max-w-3xl overflow-hidden rounded-xl bg-black">
      <iframe
        src={embed}
        title={title}
        className="h-full w-full"
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
    </div>
  );
}

function ProductCard({ product: p }: { product: ProLesson }) {
  const features = p.features ?? [];
  const includes = p.includes ?? [];
  return (
    <li id={`product-${p.id}`} className="flex flex-col gap-3 rounded-xl border border-gray-200 p-5 scroll-mt-20">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-bold text-[#3d3d3d]">{p.title}</h3>
        {p.soldOut && <span className="rounded-full bg-gray-200 px-2 py-0.5 text-xs font-bold text-gray-700">売り切れ</span>}
      </div>
      <Media item={p} />
      {p.description && <p className="whitespace-pre-wrap text-sm text-[#3d3d3d]">{p.description}</p>}
      {features.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold text-gray-500">特長</p>
          <ul className="list-disc pl-5 text-sm text-[#3d3d3d]">
            {features.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </div>
      )}
      {includes.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold text-gray-500">セット内容</p>
          <ul className="list-disc pl-5 text-sm text-[#3d3d3d]">
            {includes.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </div>
      )}
      {p.priceText && <p className="whitespace-pre-wrap text-base font-bold text-[#3d3d3d]">{p.priceText}</p>}
      {p.soldOut ? (
        <span aria-disabled="true" className={`${ctaCls} mt-auto self-start cursor-not-allowed bg-gray-200 text-gray-500`}>
          売り切れ
        </span>
      ) : (
        <a href={safeUrl(p.paymentUrl)!} target="_blank" rel="noopener noreferrer" className={`${ctaCls} mt-auto self-start bg-[#1a3060] text-white hover:bg-[#14264d]`}>
          購入する
        </a>
      )}
      <p className="text-xs text-gray-500">決済は外部のページで行います。商品・発送のお問い合わせは講師へお願いします。</p>
    </li>
  );
}
