"use client";

import { useState } from "react";
import { focusRing } from "@/app/shop/ui";
import LessonMenu from "./LessonMenu";
import PageSetting from "./PageSetting";
import ProDashboard from "./ProDashboard";
import ReceiverSetting from "./ReceiverSetting";

const TABS = [
  { key: "schedule", label: "スケジュール" },
  { key: "lessons", label: "レッスンメニュー" },
  { key: "page", label: "ページ情報" },
  { key: "receiver", label: "申込の届け先" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

/** プロの管理画面。タブで切り替える */
/** シートの「雪ともにつなぐ」から開かれたときの受け取り口 URL（?receiver=） */
function incomingReceiver(): string {
  try {
    return new URLSearchParams(window.location.search).get("receiver") ?? "";
  } catch {
    return "";
  }
}

export default function ProAdmin({ accountId }: { accountId: string }) {
  // この画面はログイン確認の後にブラウザでだけ出るので、最初の値で window を読んでよい
  const [incoming] = useState(incomingReceiver);
  const [tab, setTab] = useState<TabKey>(incoming ? "receiver" : "schedule");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-2" aria-label="管理メニュー">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-current={tab === t.key ? "page" : undefined}
              className={`rounded-full px-4 py-2 text-sm font-bold ${tab === t.key ? "bg-[#1a3060] text-white" : "border border-[#1a3060] text-[#1a3060]"} ${focusRing}`}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <a href={`/pros/${accountId}`} target="_blank" rel="noopener" className={`text-sm underline text-[#1a3060] ${focusRing}`}>
          公開ページを見る
        </a>
      </div>
      {tab === "schedule" && <ProDashboard />}
      {tab === "lessons" && <LessonMenu />}
      {tab === "page" && <PageSetting />}
      {tab === "receiver" && <ReceiverSetting incoming={incoming} />}
    </div>
  );
}
