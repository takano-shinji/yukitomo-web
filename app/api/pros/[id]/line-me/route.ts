import { lastApplicant, lineApplyLiffId, verifyLiffIdToken } from "@/lib/pro/lineLogin";

export const dynamic = "force-dynamic";

/**
 * LINE の中の申し込みページから: 本人の、前回入れた名前と電話番号（2回目からの申し込みで入れておく）。
 * ID トークンを LINE に問い合わせて本人だと確かめたときだけ返す。中身はログに出さない。
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const noStore = { "Cache-Control": "no-store" };
  const { id } = await params;
  if (!/^[0-9]{1,9}$/.test(id)) return Response.json({ ok: false }, { status: 404, headers: noStore });
  const proId = Number(id);
  let body: { idToken?: unknown } | null = null;
  try {
    const text = await request.text();
    if (text.length > 8000) return Response.json({ ok: false }, { status: 413, headers: noStore });
    body = JSON.parse(text);
  } catch {
    return Response.json({ ok: false }, { status: 400, headers: noStore });
  }
  try {
    const liffId = await lineApplyLiffId(proId);
    if (!liffId) return Response.json({ ok: false, error: "lineNotReady" }, { status: 404, headers: noStore });
    const who = await verifyLiffIdToken(body?.idToken, liffId);
    if (who === "invalid") return Response.json({ ok: false, error: "lineAuth" }, { status: 401, headers: noStore });
    if (who === "unavailable") return Response.json({ ok: false, error: "busy" }, { status: 503, headers: noStore });
    return Response.json({ ok: true, ...(await lastApplicant(proId, who.userId)) }, { headers: noStore });
  } catch {
    console.error("pro line-me failed");
    return Response.json({ ok: false, error: "busy" }, { status: 500, headers: noStore });
  }
}
