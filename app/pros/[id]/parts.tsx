import Gallery from "@/app/shop/[id]/Gallery";
import type { ProLesson } from "@/lib/pro/shared";
import { toYoutubeEmbed } from "@/lib/pro/youtube";

/** 公開ページと LINE の中の申し込みページで使う部品 */

/** 利用者が入力した URL は https のものだけリンクにする */
export function safeUrl(url?: string): string | null {
  return url && /^https:\/\//.test(url) ? url : null;
}

export const ctaCls =
  "inline-flex min-h-11 items-center justify-center rounded-lg px-5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a3060]";

export function Media({ item }: { item: ProLesson }) {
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
export function VideoBlock({ url, title }: { url: string; title: string }) {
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

export function ProductCard({ product: p }: { product: ProLesson }) {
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
