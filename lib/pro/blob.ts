import "server-only";

/**
 * プロの画像置き場（Vercel Blob）。
 * 画像の URL は https://<ストアID>.public.blob.vercel-storage.com/pros/<プロID>/... の形。
 * 保存してよいのは、うちの置き場にあり、かつそのプロのフォルダにある画像だけ。
 */

/** 読み書きトークン（vercel_blob_rw_<ストアID>_<秘密>）から、公開 URL のホスト名を出す。無ければ null */
function blobHost(): string | null {
  const token = process.env.BLOB_READ_WRITE_TOKEN ?? "";
  const m = /^vercel_blob_rw_([A-Za-z0-9]+)_/.exec(token);
  return m ? `${m[1].toLowerCase()}.public.blob.vercel-storage.com` : null;
}

export function hasBlobToken(): boolean {
  return blobHost() !== null;
}

/** そのプロの画像を置くフォルダ */
export function proImageFolder(proId: number): string {
  return `pros/${proId}/`;
}

/** そのプロがアップロードした画像の URL か */
export function isOwnImageUrl(proId: number, url: string): boolean {
  const host = blobHost();
  if (!host || url.length > 500) return false;
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      u.hostname === host &&
      u.pathname.startsWith(`/${proImageFolder(proId)}`) &&
      /^\/[A-Za-z0-9/_.-]+$/.test(u.pathname) &&
      !u.pathname.includes("..") &&
      u.search === "" &&
      u.hash === ""
    );
  } catch {
    return false;
  }
}
