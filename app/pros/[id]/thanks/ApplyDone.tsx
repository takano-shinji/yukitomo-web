"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { linkBtnPrimary } from "@/app/shop/ui";
import { readApplyDone, type ApplyDoneSummary } from "../applyDone";

/**
 * 予約完了の画面。出すのはイベントの情報だけ（お客さんが入力した名前や電話番号は持ってこない）。
 * 直前の申込の内容はブラウザの sessionStorage から読む。無ければ（再読み込み・直接開いた等）一般的な文面だけ出す。
 */
export default function ApplyDone({ accountId }: { accountId: string }) {
  const summary = useSyncExternalStore<ApplyDoneSummary | null>(
    () => () => {},
    readApplyDone,
    () => null,
  );

  return (
    <>
      <span aria-hidden className="flex h-14 w-14 items-center justify-center rounded-full bg-[#1a3060] text-white">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </span>
      <div className="flex flex-col gap-3">
        <h1 className="text-xl md:text-2xl font-bold text-[#3d3d3d]">予約が完了しました</h1>
        <p className="text-sm text-gray-600">
          {summary?.accountName ? `${summary.accountName}さんに` : "主催者に"}申し込みが届きました。主催者からの連絡をお待ちください。
        </p>
      </div>

      {summary && (
        <dl className="w-full rounded-xl border border-gray-200 p-4 grid grid-cols-[5.5rem_1fr] gap-x-3 gap-y-2 text-left text-sm">
          <dt className="text-gray-500">イベント</dt>
          <dd className="font-bold text-[#3d3d3d]">{summary.eventName}</dd>
          <dt className="text-gray-500">日にち</dt>
          <dd>{summary.period}</dd>
          {summary.place && (
            <>
              <dt className="text-gray-500">場所</dt>
              <dd>{summary.place}</dd>
            </>
          )}
          {summary.payment && (
            <>
              <dt className="text-gray-500">支払い</dt>
              <dd>{summary.payment}</dd>
            </>
          )}
          {summary.contact && (
            <>
              <dt className="text-gray-500">問い合わせ</dt>
              <dd className="break-all">{summary.contact}</dd>
            </>
          )}
        </dl>
      )}

      <ul className="flex flex-col gap-1 text-left text-xs text-gray-500">
        <li>・入力した情報は主催者に直接送られ、雪ともは受け取っていません。</li>
        <li>・キャンセルや変更は、主催者に直接ご連絡ください。</li>
      </ul>

      {accountId && (
        <Link href={`/pros/${accountId}`} className={linkBtnPrimary}>
          カレンダーに戻る
        </Link>
      )}
    </>
  );
}
