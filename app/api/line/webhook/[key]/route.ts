import { handleLineWebhook } from "@/lib/pro/line";

export const dynamic = "force-dynamic";

/**
 * 公式 LINE の受け口（Webhook）。プロごとに URL が違う（/api/line/webhook/<推測できない文字列>）。
 * 署名を確かめてから処理する。LINE には中身を返さず、ステータスだけ返す。
 */
export async function POST(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const raw = await request.text();
  if (raw.length > 1_000_000) return new Response(null, { status: 413 });
  const status = await handleLineWebhook(key, raw, request.headers.get("x-line-signature"));
  return new Response(null, { status });
}
