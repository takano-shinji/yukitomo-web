"use client";

import { useState } from "react";

/** 貼り付け用コードを表示し、ボタンでクリップボードにコピーする */
export default function CopyCode({ code }: { code: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  /** クリップボード API が使えない環境では、選択してコピーする古い方法を試す */
  const legacyCopy = () => {
    const area = document.createElement("textarea");
    area.value = code;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  };

  const copy = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(code);
      ok = true;
    } catch {
      ok = legacyCopy();
    }
    setStatus(ok ? "copied" : "failed");
    setTimeout(() => setStatus("idle"), 2500);
  };

  return (
    <div className="flex flex-col gap-2">
      <pre className="bg-gray-50 border border-gray-200 rounded-lg p-4 text-xs text-gray-800 overflow-x-auto whitespace-pre-wrap break-all">
        <code>{code}</code>
      </pre>
      <div className="flex items-center justify-end gap-3">
        {status === "failed" && (
          <span className="text-xs text-gray-500">コピーできませんでした。コードを選択してコピーしてください。</span>
        )}
        <button
          type="button"
          onClick={copy}
          className="shrink-0 text-sm font-bold text-white bg-[#1a3060] hover:bg-[#14264d] rounded-full px-5 py-2"
        >
          {status === "copied" ? "コピーしました" : "コードをコピー"}
        </button>
      </div>
    </div>
  );
}
