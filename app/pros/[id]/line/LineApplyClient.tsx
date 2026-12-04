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
  | { kind: "route"; talkUrl: string }
  | { kind: "ready"; idToken: string; prefill: { name: string; phone: string } };

const ROUTE_KEY = /^[a-z0-9]{8}$/;

/** ?route=xxxx。LIFF の最初の読み込みでは ?liff.state=%3Froute%3Dxxxx に包まれて届くことがあるので、そちらも見る */
function routeParam(search: string): string | null {
  const q = new URLSearchParams(search);
  const direct = q.get("route");
  if (direct) return direct;
  const state = q.get("liff.state");
  if (!state) return null;
  const i = state.indexOf("?");
  return i < 0 ? null : new URLSearchParams(state.slice(i + 1)).get("route");
}

/**
 * LINE の中の申し込みページ。
 * 1. LIFF を始める（LINE の外のブラウザなら LINE のログインへ）
 * 2. ID トークンをもらい、雪ともで本人を確かめて前回の名前・電話番号をもらう
 * 3. カレンダーから申し込む（ID トークンを付けて送る）
 * 流入経路の URL（?route=xxxx）で開いたときは、申し込みの画面は出さず、経路を記録してトーク画面へ進める
 * （友だちでなければ友だち追加の画面。友だちになると受け口から経路の文が届く）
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
        const route = routeParam(window.location.search);
        if (route && ROUTE_KEY.test(route)) {
          const res = await fetch(`/api/pros/${accountId}/line-route`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ idToken, route }),
          });
          const data = (await res.json().catch(() => ({}))) as { ok?: boolean; basicId?: string };
          if (!data.ok || !data.basicId) throw new Error("route");
          const basic = data.basicId.startsWith("@") ? data.basicId : `@${data.basicId}`;
          // 公式 LINE のページ（友だちなら「トーク」、まだなら「追加」が押せる）
          const talkUrl = `https://line.me/R/ti/p/${encodeURIComponent(basic)}`;
          let friend = false;
          try {
            friend = (await liff.getFriendship()).friendFlag;
          } catch {
            friend = false;
          }
          if (!alive) return;
          setState({ kind: "route", talkUrl });
          if (friend && liff.isInClient()) liff.closeWindow();
          else window.location.href = talkUrl;
          return;
        }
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
  if (state.kind === "route")
    return (
      <div className="flex flex-col gap-3 text-sm text-[#3d3d3d]">
        <p>公式 LINE のトークを開いています…</p>
        <a href={state.talkUrl} className={`self-start font-bold underline text-[#1a3060] ${focusRing}`}>
          開かないときはこちら
        </a>
      </div>
    );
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
