import Link from "next/link";
import type { WebGroupDetailModel } from "@/lib/types";
import { LEVEL_RANGE_LABEL, PREFECTURE_LABEL } from "@/lib/types";

/** 記事の中で紹介するグループのカード。内容は API の最新情報を表示する */
export default function FeaturedGroup({ group }: { group: WebGroupDetailModel }) {
  const prefecture = group.prefectures != null ? PREFECTURE_LABEL[group.prefectures] : undefined;
  const level = group.levelRange != null ? LEVEL_RANGE_LABEL[group.levelRange] : undefined;
  const rows = [
    ["所在地", prefecture],
    ["活動場所", group.activityArea],
    ["レベル", level],
    ["活動頻度", group.activityFrequency],
    ["メンバー数", `${group.memberCount}人`],
  ].filter((r): r is [string, string] => Boolean(r[1]));

  return (
    <div className="my-2 rounded-xl border border-gray-200 p-5 md:p-6 flex flex-col gap-4">
      <div className="flex items-center gap-4">
        {group.thumbnailImageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={group.thumbnailImageUrl}
            alt={group.groupName}
            loading="lazy"
            className="w-16 h-16 rounded-full object-cover shrink-0"
          />
        )}
        <p className="font-bold text-lg text-[#1a1a1a] leading-snug">{group.groupName}</p>
      </div>
      <dl className="grid grid-cols-[5.5rem_1fr] gap-x-3 gap-y-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-gray-400">{label}</dt>
            <dd className="text-gray-700">{value}</dd>
          </div>
        ))}
      </dl>
      {group.profile?.trim() && (
        <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line bg-gray-50 rounded-lg px-4 py-3">
          {group.profile.trim()}
        </p>
      )}
      <Link
        href={`/groups/${group.groupId}`}
        className="self-start text-sm font-bold text-white bg-[#1a3060] hover:bg-[#14264d] rounded-full px-6 py-2.5"
      >
        {group.groupName}の詳細を見る
      </Link>
    </div>
  );
}
