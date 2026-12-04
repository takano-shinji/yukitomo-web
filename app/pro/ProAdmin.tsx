"use client";

import { useState } from "react";
import { focusRing } from "@/app/shop/ui";
import ApplicantManager, { type ApplicantTarget } from "./ApplicantManager";
import LessonMenu from "./LessonMenu";
import PageSetting from "./PageSetting";
import ProDashboard from "./ProDashboard";
import LineConnect from "./LineConnect";
import RichMenuSetting from "./RichMenuSetting";

// 作業する順に並べる。
// 2026-12-04: 申込は雪ともで受けるようになったので「申込の届け先（受け取り口）」は外した。
// 詳細設定には、あとで「Google カレンダー連携」を置く
const TABS = [
  { key: "page", label: "ページ情報" },
  { key: "lessons", label: "レッスンメニュー" },
  { key: "products", label: "販売アイテム" },
  { key: "schedule", label: "スケジュール追加" },
  { key: "applicants", label: "申込者管理" },
] as const;
// 公式 LINE 連携は、ホームページ（公開ページ）まわりとは別のまとまりにする
const LINE_TABS = [
  { key: "lineMenu", label: "リッチメニュー" },
  { key: "lineConnect", label: "LINE とつなぐ" },
] as const;
type TabKey = (typeof TABS)[number]["key"] | (typeof LINE_TABS)[number]["key"];
type Tab = { key: TabKey; label: string };

/** プロの管理画面。左のサイドバー（スマホでは上の横並び）で切り替える */
export default function ProAdmin({ accountId }: { accountId: string }) {
  const [tab, setTab] = useState<TabKey>("page");
  /** スケジュール追加から「申込者を見る」で来たとき、開くイベント */
  const [applicantTarget, setApplicantTarget] = useState<ApplicantTarget | null>(null);
  const item = (t: Tab) => (
    <li key={t.key} className="shrink-0">
      <button
        type="button"
        aria-current={tab === t.key ? "page" : undefined}
        className={`w-full whitespace-nowrap rounded-lg px-4 py-2.5 text-left text-sm font-bold transition-colors ${
          tab === t.key ? "bg-[#1a3060] text-white" : "text-[#1a3060] hover:bg-[#f0f4fa]"
        } ${focusRing}`}
        onClick={() => {
          setApplicantTarget(null);
          setTab(t.key);
        }}
      >
        {t.label}
      </button>
    </li>
  );
  return (
    <div className="flex flex-col gap-6 md:flex-row md:items-start md:gap-8">
      <aside className="md:sticky md:top-24 md:w-52 md:shrink-0">
        <nav aria-label="管理メニュー" className="flex flex-col gap-3 rounded-xl border border-gray-200 p-2 md:p-3">
          {/* スマホでは横に並べてスクロール、PC では縦のサイドバー */}
          <ul className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">{TABS.map(item)}</ul>
          <a
            href={`/pros/${accountId}`}
            target="_blank"
            rel="noopener"
            className={`border-t border-gray-200 px-4 pt-2 text-sm underline text-[#1a3060] md:pt-3 ${focusRing}`}
          >
            公開ページを見る
          </a>
          <div className="flex flex-col gap-1 border-t border-gray-200 pt-2 md:pt-3">
            <p className="px-4 text-xs font-bold text-gray-500">公式 LINE 連携</p>
            <ul className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">{LINE_TABS.map(item)}</ul>
          </div>
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        {tab === "schedule" && (
          <ProDashboard
            onOpenApplicants={(target) => {
              setApplicantTarget(target);
              setTab("applicants");
            }}
          />
        )}
        {tab === "applicants" && <ApplicantManager key={applicantTarget?.eventId ?? "none"} target={applicantTarget} />}
        {tab === "lessons" && <LessonMenu key="lesson" kind="lesson" />}
        {tab === "products" && <LessonMenu key="product" kind="product" />}
        {tab === "page" && <PageSetting />}
        {tab === "lineMenu" && <RichMenuSetting />}
        {tab === "lineConnect" && <LineConnect />}
      </div>
    </div>
  );
}
