"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { focusRing } from "@/app/shop/ui";
import type { ProCalendar } from "@/lib/pro/shared";
import ProPublicCalendar from "../ProPublicCalendar";

type State =
  | { kind: "loading" }
  | { kind: "error"; text: string }
  | { kind: "ready"; idToken: string; prefill: { name: string; phone: string } };

/**
 * LINE の中の申し込みページ。
 * 1. LIFF を始める（LINE の外のブラウザなら LINE のログインへ）
 * 2. ID トークンをもらい、雪ともで本人を確かめて前回の名前・電話番号をもらう
 * 3. カレンダーから申し込む（ID トークンを付けて送る）
 */
export default function LineApplyClient(props: {
  liffId: string;
  accountId: string;
  accountName: string;
  initialMonth: string;
  initial: ProCalendar;
  hasShop: boolean;
  shop: ReactNode;
}) {
  const { liffId, accountId } = props;
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const liff = (await import("@line/liff")).default;
        await liff.init({ liffId });
        if (!liff.isLoggedIn()) {
          // LINE の外（パソコンのブラウザなど）: LINE にログインしてから、このページに戻る
          liff.login({ redirectUri: window.location.href });
          return;
        }
        const idToken = liff.getIDToken();
        if (!idToken) throw new Error("no id token");
        const res = await fetch(`/api/pros/${accountId}/line-me`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken }),
        });
        if (res.status === 401) throw new Error("auth");
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; name?: string; phone?: string };
        if (alive) setState({ kind: "ready", idToken, prefill: { name: data.ok ? (data.name ?? "") : "", phone: data.ok ? (data.phone ?? "") : "" } });
      } catch {
        if (alive) setState({ kind: "error", text: "LINE とつながりませんでした。このページを閉じて、もう一度開いてください。" });
      }
    })();
    return () => {
      alive = false;
    };
  }, [liffId, accountId]);

  if (state.kind === "loading") return <p className="text-sm text-gray-600">読み込んでいます…</p>;
  if (state.kind === "error") return <p className="text-sm text-red-700">{state.text}</p>;
  return (
    <Suspense fallback={null}>
      <Views {...props} idToken={state.idToken} prefill={state.prefill} />
    </Suspense>
  );
}

function Views({
  accountId,
  accountName,
  initialMonth,
  initial,
  hasShop,
  shop,
  idToken,
  prefill,
}: {
  accountId: string;
  accountName: string;
  initialMonth: string;
  initial: ProCalendar;
  hasShop: boolean;
  shop: ReactNode;
  idToken: string;
  prefill: { name: string; phone: string };
}) {
  const searchParams = useSearchParams();
  const [view, setView] = useState<"schedule" | "shop">(searchParams.get("view") === "shop" && hasShop ? "shop" : "schedule");
  const tab = (key: "schedule" | "shop", label: string) => (
    <button
      type="button"
      aria-pressed={view === key}
      className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-bold ${view === key ? "bg-[#1a3060] text-white" : "text-[#1a3060] hover:bg-[#f0f4fa]"} ${focusRing}`}
      onClick={() => setView(key)}
    >
      {label}
    </button>
  );
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-bold text-[#3d3d3d]">{accountName || "講師"}</h1>
        <Link href={`/pros/${accountId}`} className="self-start text-xs underline text-[#1a3060]">
          プロフィール・レッスンの紹介を見る
        </Link>
      </div>
      {hasShop && (
        <div className="flex gap-1 rounded-xl border border-gray-200 p-1">
          {tab("schedule", "レッスンスケジュール")}
          {tab("shop", "ショップ")}
        </div>
      )}
      {view === "shop" ? (
        shop
      ) : (
        <ProPublicCalendar accountId={accountId} initialMonth={initialMonth} initial={initial} line={{ mode: "liff", idToken, prefill }} />
      )}
    </div>
  );
}
