import { recordRouteVisit } from "@/lib/pro/lineRoute";

export const dynamic = "force-dynamic";

/**
 * LINE の中のページ（LIFF）から: 流入経路の URL を開いた人を記録する（lib/pro/lineRoute.ts）。
 * ID トークンを LINE に問い合わせて本人だと確かめてから記録する。返すのは公式 LINE の ID（トーク画面を開くため）だけ。
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const noStore = { "Cache-Control": "no-store" };
  const { id } = await params;
  if (!/^[0-9]{1,9}$/.test(id)) return Response.json({ ok: false }, { status: 404, headers: noStore });
  let body: { idToken?: unknown; route?: unknown } | null = null;
  try {
    const text = await request.text();
    if (text.length > 8000) return Response.json({ ok: false }, { status: 413, headers: noStore });
    body = JSON.parse(text);
  } catch {
    return Response.json({ ok: false }, { status: 400, headers: noStore });
  }
  try {
    const r = await recordRouteVisit(Number(id), body?.idToken, body?.route);
    if (r.ok) return Response.json(r, { headers: noStore });
    const status = r.error === "lineAuth" ? 401 : r.error === "lineNotReady" ? 404 : 503;
    return Response.json(r, { status, headers: noStore });
  } catch {
    console.error("pro line-route failed");
    return Response.json({ ok: false, error: "busy" }, { status: 500, headers: noStore });
  }
}
