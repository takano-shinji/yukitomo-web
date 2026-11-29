import Link from "next/link";
import AppBadges from "@/app/components/AppBadges";
import { guideBySlug } from "@/lib/guides";

const RECRUIT_GUIDE = "how-to-write-member-recruitment-post";

/**
 * グループがまだない都道府県ページで、グループを作るオーナーを呼びかける案内。
 * 相互リンク先から来た人にも、空のページではなく「次にできること」を見せる。
 */
export default function OwnerInvite({ prefectureName }: { prefectureName: string }) {
  const guide = guideBySlug(RECRUIT_GUIDE);

  const steps = [
    { title: "アプリをダウンロード", desc: "雪ともアプリは無料でダウンロードできます。" },
    { title: "グループを作成", desc: `所在地に${prefectureName}を選んで、グループを作ります。` },
    { title: "募集文と予定を登録", desc: "どんな人と滑りたいか、次にいつどこへ行くかを登録しましょう。" },
  ];

  return (
    <div className="bg-white rounded-xl px-6 py-10 md:px-10 flex flex-col items-center gap-6 text-center shadow-sm">
      <span className="text-xs font-bold text-white bg-[#e05040] rounded-full px-3 py-1">
        {prefectureName}のグループ、募集中
      </span>
      <h2 className="text-xl md:text-2xl font-bold text-[#1a1a1a] leading-relaxed">
        {prefectureName}で最初の
        <br className="sm:hidden" />
        スキー・スノボグループを
        <br />
        作りませんか？
      </h2>
      <p className="text-sm text-gray-600 leading-relaxed">
        {prefectureName}には、まだ雪とものグループがありません。
        <br className="hidden sm:inline" />
        今グループを作れば、{prefectureName}で一緒に滑る仲間を探している人に、
        <br className="hidden sm:inline" />
        このページで最初に見つけてもらえます。
      </p>

      <ol className="w-full flex flex-col gap-3 text-left">
        {steps.map((step, i) => (
          <li key={step.title} className="flex items-start gap-4 rounded-lg bg-[#eef2f8] px-4 py-3">
            <span className="shrink-0 w-8 h-8 rounded-full bg-[#1a3060] text-white text-sm font-bold flex items-center justify-center">
              {i + 1}
            </span>
            <div>
              <p className="font-bold text-[#1a1a1a] text-sm">{step.title}</p>
              <p className="text-xs text-gray-500 leading-relaxed mt-0.5">{step.desc}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="flex flex-col items-center gap-2">
        <AppBadges />
        <p className="text-xs text-gray-400">グループの作成は無料です</p>
      </div>

      {guide && (
        <Link href={`/guide/${guide.slug}`} className="text-sm text-[#1a3060] font-bold hover:underline">
          メンバーが集まる募集文の書き方を読む →
        </Link>
      )}

      <div className="w-full border-t border-gray-100 pt-5">
        <p className="text-sm text-gray-500 leading-relaxed">
          グループに参加したい方は、
          <br className="sm:hidden" />
          <a href="#prefectures" className="text-[#1a3060] font-bold hover:underline">
            近くの都道府県のグループ
          </a>
          も探してみてください。
        </p>
      </div>
    </div>
  );
}
