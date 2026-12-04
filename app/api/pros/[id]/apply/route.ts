import { applyToEvent } from "@/lib/pro/application";

export const dynamic = "force-dynamic";

/**
 * 公開ページからの申込（ログイン不要）。
 * 定員・締め切りはサーバーで判断する。申込の中身はログに出さない。
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const noStore = { "Cache-Control": "no-store" };
  const { id } = await params;
  const text = await request.text();
  if (text.length > 20_000) return Response.json({ ok: false, error: "invalid" }, { status: 413, headers: noStore });
  let body: Record<string, unknown> | null = null;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ ok: false, error: "invalid" }, { status: 400, headers: noStore });
  }
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip") || "";
  try {
    const { status, data } = await applyToEvent(id, body, ip);
    return Response.json(data, { status, headers: noStore });
  } catch {
    // 中身は出さずに、起きたことだけ残す
    console.error("pro apply failed");
    return Response.json({ ok: false, error: "busy" }, { status: 500, headers: noStore });
  }
}
