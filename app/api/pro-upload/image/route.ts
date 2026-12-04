import { randomUUID } from "node:crypto";
import { put } from "@vercel/blob";
import { auth } from "@/auth";
import { hasBlobToken, proImageFolder } from "@/lib/pro/blob";
import { findProByEmail } from "@/lib/pro/service";

export const dynamic = "force-dynamic";

/** 1枚あたりの上限。ブラウザ側で縮めてから送るので、普通はずっと小さい（Vercel の受け取り上限は 4.5MB） */
const MAX_BYTES = 4 * 1024 * 1024;

/** 先頭のバイトで形式を確かめる（申告された Content-Type だけを信じない） */
function sniff(b: Uint8Array): { type: string; ext: string } | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: "image/jpeg", ext: "jpg" };
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { type: "image/png", ext: "png" };
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") {
    return { type: "image/webp", ext: "webp" };
  }
  return null;
}

/**
 * プロの管理画面から画像を1枚受け取り、画像置き場（Vercel Blob）の pros/<プロID>/ に保存して URL を返す。
 * ログイン中で、プロとして登録されている人だけ使える。
 */
export async function POST(request: Request) {
  const noStore = { "Cache-Control": "no-store" };
  const session = await auth();
  if (!session?.user?.email) return Response.json({ errorCode: "invalidAuth" }, { status: 401, headers: noStore });
  const pro = await findProByEmail(session.user.email);
  if (!pro) return Response.json({ errorCode: "notProAccount" }, { status: 403, headers: noStore });
  if (!hasBlobToken()) return Response.json({ errorCode: "uploadUnavailable" }, { status: 503, headers: noStore });

  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BYTES + 64 * 1024) return Response.json({ errorCode: "imageTooLarge" }, { status: 413, headers: noStore });

  let file: File | null = null;
  let folder = "lessons";
  try {
    const form = await request.formData();
    const f = form.get("file");
    file = f instanceof File ? f : null;
    // 顔写真・トップ画像はレッスンの画像と分けて置く
    if (form.get("use") === "profile") folder = "profile";
  } catch {
    file = null;
  }
  if (!file || file.size === 0) return Response.json({ errorCode: "invalidInput", field: "images" }, { status: 400, headers: noStore });
  if (file.size > MAX_BYTES) return Response.json({ errorCode: "imageTooLarge" }, { status: 413, headers: noStore });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) return Response.json({ errorCode: "imageType" }, { status: 400, headers: noStore });

  const blob = await put(`${proImageFolder(pro.id)}${folder}/${randomUUID()}.${kind.ext}`, Buffer.from(bytes), {
    access: "public",
    contentType: kind.type,
    addRandomSuffix: false,
    cacheControlMaxAge: 60 * 60 * 24 * 365,
  });
  return Response.json({ url: blob.url }, { headers: noStore });
}
