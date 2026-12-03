/** 受け付ける YouTube の URL（動画・ショート・再生リストなど） */
export const YOUTUBE_URL = /^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\/[A-Za-z0-9_@%/?=&.~-]{1,200}$/;

/**
 * YouTube の URL を、ページに埋め込む用の URL にする（動画・ショート・再生リスト）。
 * 見るだけでは Cookie を置かない youtube-nocookie.com を使う。分からない形なら null（リンクだけ出す）
 */
export function toYoutubeEmbed(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www|m)\./, "");
    const ok = (id: string | null) => (id && /^[A-Za-z0-9_-]{6,64}$/.test(id) ? id : null);
    if (host === "youtu.be") {
      const id = ok(u.pathname.slice(1));
      return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
    if (host !== "youtube.com") return null;
    const list = ok(u.searchParams.get("list"));
    const v = ok(u.searchParams.get("v"));
    if (u.pathname === "/watch" && v) {
      return `https://www.youtube-nocookie.com/embed/${v}${list ? `?list=${list}` : ""}`;
    }
    const m = /^\/(shorts|embed|live)\/([^/?]+)/.exec(u.pathname);
    if (m && ok(m[2])) return `https://www.youtube-nocookie.com/embed/${m[2]}`;
    if (u.pathname === "/playlist" && list) return `https://www.youtube-nocookie.com/embed/videoseries?list=${list}`;
    return null;
  } catch {
    return null;
  }
}
