import Link from "next/link";

/** 記事の途中・最後に置く「グループを探す」への誘導 */
export default function GuideCta() {
  return (
    <div className="not-prose my-2 rounded-xl bg-[#14264d] text-white px-6 py-6 flex flex-col items-center gap-3 text-center">
      <p className="text-sm text-white/80">全国のスキー・スノボのサークル、クラブチームが見つかる</p>
      <Link
        href="/#groups"
        className="bg-white text-[#14264d] font-bold rounded-full px-8 py-3 hover:bg-white/90 transition-colors"
      >
        スキー・スノボサークルを探す
      </Link>
    </div>
  );
}
