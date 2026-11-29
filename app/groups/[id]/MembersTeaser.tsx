"use client";

import { useState } from "react";
import { IconLock, IconUser } from "@tabler/icons-react";
import AppBadges from "@/app/components/AppBadges";
import { storeUrlForDevice } from "@/lib/appLinks";

/** 並べる仮アイコンの数（これを超える分は「＋N」で表す） */
const MAX_AVATARS = 7;
const AVATAR_COLORS = ["#c9d4e6", "#d8cfe3", "#cfe0d6", "#e6d6c9", "#d3dde0", "#e3cfd6", "#d9d9cf"];

/**
 * メンバーの一覧はアプリの中だけで公開している。
 * Web では人数分のぼかしたアイコンだけを見せ、アプリのダウンロードへ案内する。
 */
export default function MembersTeaser({ memberCount }: { memberCount: number }) {
  const [modalOpen, setModalOpen] = useState(false);
  if (memberCount <= 0) return null;

  const shown = Math.min(memberCount, MAX_AVATARS);
  const rest = memberCount - shown;

  function openApp() {
    const url = storeUrlForDevice(navigator.userAgent);
    if (url) {
      window.location.href = url;
    } else {
      setModalOpen(true);
    }
  }

  return (
    <>
      <section className="bg-white rounded-xl p-6 shadow-sm flex flex-col gap-4">
        <h2 className="font-bold text-[#1a1a1a]">メンバー（{memberCount}人）</h2>

        <button
          type="button"
          onClick={openApp}
          className="flex items-center w-fit"
          aria-label={`アプリで${memberCount}人のメンバーを見る`}
        >
          <span className="flex -space-x-2" aria-hidden="true">
            {Array.from({ length: shown }, (_, i) => (
              <span
                key={i}
                className="w-10 h-10 rounded-full ring-2 ring-white flex items-center justify-center blur-[1.5px]"
                style={{ backgroundColor: AVATAR_COLORS[i % AVATAR_COLORS.length] }}
              >
                <IconUser size={22} stroke={2} className="text-white" />
              </span>
            ))}
          </span>
          {rest > 0 && <span className="ml-3 text-sm font-bold text-gray-400">＋{rest}</span>}
        </button>

        <p className="flex items-center gap-1.5 text-sm text-gray-500">
          <IconLock size={16} stroke={2} className="shrink-0" />
          メンバーのプロフィールは、アプリの中だけで公開しています
        </p>

        <button
          type="button"
          onClick={openApp}
          className="w-full sm:w-auto sm:self-start px-6 py-2.5 rounded-full text-white text-sm font-bold bg-[#1a3060] hover:bg-[#14264d] transition-colors"
        >
          アプリでメンバーを見る
        </button>
      </section>

      {/* パソコンなど、ストアを自動で開けないときの案内 */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40"
          onClick={() => setModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="アプリのダウンロード"
            className="w-full max-w-lg bg-white rounded-t-2xl p-8 flex flex-col items-center gap-5 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-lg font-bold text-[#1a1a1a]">メンバーはアプリで見られます</p>
            <p className="text-sm text-gray-500 leading-relaxed">
              雪ともアプリをダウンロードすると、
              <br />
              このグループのメンバーのプロフィールを見られます。
            </p>
            <AppBadges />
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="text-sm text-gray-400 hover:text-gray-600"
            >
              閉じる
            </button>
          </div>
        </div>
      )}
    </>
  );
}
