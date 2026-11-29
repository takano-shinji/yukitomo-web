"use client";

import { useEffect, useState, type FormEvent } from "react";
import { focusRing } from "@/app/shop/ui";
import { authedFetch } from "./session";
import { errorMessage } from "./types";

/** 受け取り口（プロ本人の Google スプレッドシートに付けた Apps Script）の URL */
export default function ReceiverSetting() {
  const [url, setUrl] = useState("");
  const [saved, setSaved] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    authedFetch("/api/pro/getSetting").then(({ status, data }) => {
      if (status === 200) {
        const v = String(data.receiverUrl ?? "");
        setUrl(v);
        setSaved(v);
      }
    });
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage("");
    const { status, data } = await authedFetch("/api/pro/updReceiverUrl", {
      method: "POST",
      body: JSON.stringify({ receiverUrl: url.trim() }),
    });
    if (status === 200) {
      const v = String(data.receiverUrl ?? "");
      setSaved(v);
      setUrl(v);
      setMessage(v ? "保存しました。" : "受け取り口を外しました。");
    } else {
      setMessage(errorMessage(data));
    }
  }

  return (
    <section className="rounded-xl border border-gray-200 p-4 flex flex-col gap-3">
      <h2 className="text-lg font-bold text-[#3d3d3d]">受け取り口（申込の届け先）</h2>
      <p className="text-sm text-gray-600">
        申込は、ここに設定したあなたの Google スプレッドシートにだけ届きます。雪ともは申込の内容を受け取りません。
        {saved ? "" : "まだ設定されていません。"}
      </p>
      <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
        <input
          className={`min-h-11 flex-1 rounded-lg border border-gray-300 px-3 text-base ${focusRing}`}
          value={url}
          placeholder="https://script.google.com/macros/s/…/exec"
          onChange={(e) => setUrl(e.target.value)}
          aria-label="受け取り口の URL"
        />
        <button type="submit" disabled={url.trim() === saved} className={`min-h-11 rounded-lg bg-[#1a3060] px-4 text-sm font-bold text-white disabled:bg-gray-300 ${focusRing}`}>
          保存
        </button>
      </form>
      {message && <p className="text-sm text-[#3d3d3d]">{message}</p>}
    </section>
  );
}
