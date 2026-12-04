"use client";

import { useEffect, useState } from "react";
import { focusRing } from "@/app/shop/ui";
import ApplicantManager, { type ApplicantTarget } from "./ApplicantManager";
import LessonMenu from "./LessonMenu";
import PageSetting from "./PageSetting";
import ProDashboard from "./ProDashboard";
import LineConnect from "./LineConnect";
import RichMenuSetting from "./RichMenuSetting";
import AutoMessageSetting from "./AutoMessageSetting";
import CustomerList from "./CustomerList";
import RouteSetting from "./RouteSetting";
import { authedFetch } from "./session";

// 作業する順に並べる。
// 2026-12-04: 申込は雪ともで受けるようになったので「申込の届け先（受け取り口）」は外した。
// 詳細設定には、あとで「Google カレンダー連携」を置く
// サイドバーは3つのまとまり: ホームページ（公開ページに出すもの）／問い合わせ管理／公式 LINE 連携
const HOME_TABS = [
  { key: "page", label: "ページ情報" },
  { key: "lessons", label: "レッスンメニュー" },
  { key: "products", label: "販売アイテム" },
] as const;
const INQUIRY_TABS = [
  { key: "schedule", label: "スケジュール追加" },
  { key: "applicants", label: "申込者管理" },
] as const;
// 公式 LINE 連携は、まずつなぐ。つないでいない間は、ほかの項目はグレー（見られるが設定はできない）
const LINE_TABS = [
  { key: "lineConnect", label: "LINE とつなぐ" },
  { key: "lineMenu", label: "リッチメニュー" },
  { key: "lineAuto", label: "自動メッセージ" },
  { key: "lineRoutes", label: "流入経路" },
  { key: "lineCustomers", label: "顧客管理" },
] as const;
const NEEDS_LINE: ReadonlySet<TabKey> = new Set<TabKey>(["lineMenu", "lineAuto", "lineRoutes", "lineCustomers"]);
type TabKey = (typeof HOME_TABS)[number]["key"] | (typeof INQUIRY_TABS)[number]["key"] | (typeof LINE_TABS)[number]["key"];
type Tab = { key: TabKey; label: string };

/** プロの管理画面。左のサイドバー（スマホでは上の横並び）で切り替える */
export default function ProAdmin({ accountId }: { accountId: string }) {
  const [tab, setTab] = useState<TabKey>("page");
  /** スケジュール追加から「申込者を見る」で来たとき、開くイベント */
  const [applicantTarget, setApplicantTarget] = useState<ApplicantTarget | null>(null);
  /** 公式 LINE とつないでいるか（読み込み中は null。グレーにしない） */
  const [lineConnected, setLineConnected] = useState<boolean | null>(null);

  useEffect(() => {
    authedFetch("/api/pro/getLine").then(({ status, data }) => {
      if (status === 200) setLineConnected(Boolean((data as { connected?: unknown }).connected));
    });
  }, []);

  const item = (t: Tab) => {
    const greyed = lineConnected === false && NEEDS_LINE.has(t.key);
    const current = tab === t.key;
    return (
      <li key={t.key} className="shrink-0">
        <button
          type="button"
          aria-current={current ? "page" : undefined}
          className={`flex w-full items-center gap-2 whitespace-nowrap rounded-lg px-4 py-2.5 text-left text-sm font-bold transition-colors ${
            current ? (greyed ? "bg-gray-400 text-white" : "bg-[#1a3060] text-white") : greyed ? "text-gray-400 hover:bg-gray-50" : "text-[#1a3060] hover:bg-[#f0f4fa]"
          } ${focusRing}`}
          onClick={() => {
            setApplicantTarget(null);
            setTab(t.key);
          }}
        >
          {t.label}
          {greyed && <span className={`rounded px-1.5 py-0.5 text-[10px] font-normal ${current ? "bg-white/20" : "bg-gray-100"}`}>未接続</span>}
        </button>
      </li>
    );
  };
  const goConnect = () => setTab("lineConnect");
  return (
    <div className="flex flex-col gap-6 md:flex-row md:items-start md:gap-8">
      <aside className="md:sticky md:top-24 md:w-52 md:shrink-0">
        <nav aria-label="管理メニュー" className="flex flex-col gap-3 rounded-xl border border-gray-200 p-2 md:p-3">
          {/* まとまりごとに、スマホでは横に並べてスクロール、PC では縦のサイドバー */}
          <div className="flex flex-col gap-1">
            <p className="px-4 text-xs font-bold text-gray-500">ホームページ</p>
            <ul className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">{HOME_TABS.map(item)}</ul>
            <a href={`/pros/${accountId}`} target="_blank" rel="noopener" className={`px-4 py-1.5 text-sm underline text-[#1a3060] ${focusRing}`}>
              公開ページを見る
            </a>
          </div>
          <div className="flex flex-col gap-1 border-t border-gray-200 pt-2 md:pt-3">
            <p className="px-4 text-xs font-bold text-gray-500">問い合わせ管理</p>
            <ul className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">{INQUIRY_TABS.map(item)}</ul>
          </div>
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
        {tab === "lineMenu" && <RichMenuSetting onGoConnect={goConnect} />}
        {tab === "lineConnect" && <LineConnect onConnectedChange={setLineConnected} />}
        {tab === "lineAuto" && <AutoMessageSetting onGoConnect={goConnect} />}
        {tab === "lineRoutes" && <RouteSetting onGoConnect={goConnect} />}
        {tab === "lineCustomers" && <CustomerList onGoConnect={goConnect} />}
      </div>
    </div>
  );
}
