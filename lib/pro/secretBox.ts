import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * プロから預かる鍵（公式 LINE のトークンなど）を DB に入れる前に暗号化する（AES-256-GCM）。
 * 鍵は環境変数 PRO_TOKEN_KEY（32 バイトを base64 にしたもの）。値は鷹野さんが入れる。
 * 保存する形: "v1:" + base64(iv 12 バイト | 認証タグ 16 バイト | 暗号文)
 */
function key(): Buffer | null {
  const raw = process.env.PRO_TOKEN_KEY;
  if (!raw) return null;
  const k = Buffer.from(raw, "base64");
  return k.length === 32 ? k : null;
}

/** 暗号化の鍵が正しく入っているか */
export function secretBoxReady(): boolean {
  return key() != null;
}

export function sealSecret(plain: string): string {
  const k = key();
  if (!k) throw new Error("PRO_TOKEN_KEY is not set");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1:${Buffer.concat([iv, c.getAuthTag(), body]).toString("base64")}`;
}

/** 開けなければ null（鍵が変わった・壊れている） */
export function openSecret(sealed: string): string | null {
  const k = key();
  if (!k || !sealed.startsWith("v1:")) return null;
  try {
    const buf = Buffer.from(sealed.slice(3), "base64");
    const d = createDecipheriv("aes-256-gcm", k, buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
