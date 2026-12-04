"use client";

import { focusRing } from "@/app/shop/ui";

/** 公式 LINE とつないでいないときに、設定の画面の上に出す案内（中身は見られるが、設定はできない） */
export default function LineNotConnected({ onGoConnect, note }: { onGoConnect?: () => void; note?: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed">
      <p className="font-bold">公式 LINE とつなぐと設定できます</p>
      <p>いまは見るだけです。「LINE とつなぐ」で公式 LINE とつなぐと、ここの設定を変えられるようになります。{note}</p>
      {onGoConnect && (
        <button type="button" className={`self-start rounded-lg border border-[#1a3060] bg-white px-4 py-2 text-sm font-bold text-[#1a3060] ${focusRing}`} onClick={onGoConnect}>
          LINE とつなぐへ
        </button>
      )}
    </div>
  );
}
