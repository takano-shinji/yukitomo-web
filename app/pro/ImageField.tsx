"use client";

import { useRef, useState } from "react";
import { focusRing } from "@/app/shop/ui";
import { errorMessage } from "./types";

/** 長い辺をこの大きさまで縮めてから送る（ページで見るには十分で、置き場も軽くすむ） */
const MAX_EDGE = 1600;
const JPEG_QUALITY = 0.85;

/** 選んだ写真を縮めて JPEG にする。読めない形式なら null */
async function shrink(file: File): Promise<Blob | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  // 透明な部分は白にする（JPEG は透明を持てない）
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", JPEG_QUALITY));
}

async function upload(blob: Blob, use?: "profile"): Promise<{ url?: string; error?: string }> {
  const form = new FormData();
  form.append("file", blob, "image.jpg");
  if (use) form.append("use", use);
  try {
    const res = await fetch("/api/pro-upload/image", { method: "POST", body: form, cache: "no-store" });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok && typeof data.url === "string") return { url: data.url };
    return { error: errorMessage(data) };
  } catch {
    return { error: errorMessage({ errorCode: "network" }) };
  }
}

/** 画像（複数枚）。1枚目が一覧や公開ページの代表になる */
export default function ImageField({
  value,
  onChange,
  max,
  label,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  max: number;
  label: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const room = max - value.length;

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError("");
    setBusy(true);
    const picked = Array.from(files).slice(0, room);
    const added: string[] = [];
    for (const f of picked) {
      const small = await shrink(f);
      if (!small) {
        setError("この画像は読み込めませんでした。JPEG・PNG の写真を選んでください。");
        continue;
      }
      const r = await upload(small);
      if (r.url) added.push(r.url);
      else setError(r.error ?? "アップロードできませんでした。");
    }
    if (files.length > room) setError(`画像は ${max} 枚までです。`);
    setBusy(false);
    if (added.length > 0) onChange([...value, ...added]);
    if (inputRef.current) inputRef.current.value = "";
  }

  function move(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  }

  return (
    <div className="flex flex-col gap-2 text-sm text-[#3d3d3d]">
      <span>{label}</span>
      {value.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {value.map((url, i) => (
            <li key={url} className="flex flex-col gap-1">
              <div className="relative aspect-square overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={`画像${i + 1}`} className="h-full w-full object-cover" />
                {i === 0 && <span className="absolute left-1 top-1 rounded bg-[#1a3060] px-1.5 py-0.5 text-[10px] font-bold text-white">代表</span>}
              </div>
              <div className="flex justify-between text-xs">
                <button type="button" disabled={i === 0} aria-label={`画像${i + 1}を前へ`} className={`px-1 text-[#1a3060] disabled:text-gray-300 ${focusRing}`} onClick={() => move(i, -1)}>
                  ←
                </button>
                <button type="button" aria-label={`画像${i + 1}を外す`} className={`underline text-red-700 ${focusRing}`} onClick={() => onChange(value.filter((_, k) => k !== i))}>
                  外す
                </button>
                <button type="button" disabled={i === value.length - 1} aria-label={`画像${i + 1}を後ろへ`} className={`px-1 text-[#1a3060] disabled:text-gray-300 ${focusRing}`} onClick={() => move(i, 1)}>
                  →
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {room > 0 && (
        <div>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            multiple
            className="peer sr-only"
            id="lesson-images"
            disabled={busy}
            onChange={(e) => handleFiles(e.target.files)}
          />
          <label
            htmlFor="lesson-images"
            className={`inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-[#1a3060] px-4 text-sm font-bold text-[#1a3060] hover:bg-[#f0f4fa] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#1a3060] ${busy ? "pointer-events-none opacity-60" : ""}`}
          >
            {busy ? "アップロード中…" : value.length === 0 ? "＋ 画像を選ぶ" : `＋ 画像を足す（あと ${room} 枚）`}
          </label>
        </div>
      )}
      <span className="text-xs text-gray-500">{max} 枚まで。1枚目が代表の画像になります。写真は自動で小さくしてから保存します。</span>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * 1枚だけの写真（顔写真・トップ画像）。選ぶと縮めてアップロードし、その URL を返す。
 * shape: "round" は丸く（顔写真）、"wide" は横長（トップ画像）で見本を出す。
 */
export function PhotoField({
  id,
  label,
  hint,
  shape,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  shape: "round" | "wide";
  value: string;
  onChange: (next: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File | undefined) {
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;
    setError("");
    setBusy(true);
    const blob = await shrink(file);
    if (!blob) {
      setBusy(false);
      setError("この写真は読み込めませんでした。JPEG か PNG の写真を選んでください。");
      return;
    }
    const r = await upload(blob, "profile");
    setBusy(false);
    if (r.url) onChange(r.url);
    else setError(r.error ?? "");
  }

  const previewCls = shape === "round" ? "h-28 w-28 rounded-full" : "aspect-[3/1] w-full max-w-md rounded-lg";
  return (
    <div className="flex flex-col gap-2 text-sm text-[#3d3d3d]">
      <span id={`${id}-label`}>{label}</span>
      {value ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt={`${label}（いまの写真）`} className={`${previewCls} border border-gray-200 object-cover`} />
      ) : (
        <div className={`${previewCls} flex items-center justify-center border border-dashed border-gray-300 bg-gray-50 text-xs text-gray-400`}>未設定</div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          className="peer sr-only"
          id={id}
          aria-labelledby={`${id}-label`}
          disabled={busy}
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        <label
          htmlFor={id}
          className={`inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-[#1a3060] px-4 text-sm font-bold text-[#1a3060] hover:bg-[#f0f4fa] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#1a3060] ${busy ? "pointer-events-none opacity-60" : ""}`}
        >
          {busy ? "アップロード中…" : value ? "写真を変える" : "＋ 写真を選ぶ"}
        </label>
        {value && !busy && (
          <button type="button" className={`min-h-11 text-sm underline text-red-700 ${focusRing}`} onClick={() => onChange("")}>
            外す
          </button>
        )}
      </div>
      <span className="text-xs text-gray-500">{hint}</span>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
