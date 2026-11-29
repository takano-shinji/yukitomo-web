import { fetchMe } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * ブラウザ → この窓口 → 雪とも API（/web/auth/me）。
 * API は別ドメインで CORS を許可していないため、Next のサーバーを中継する。トークンはログにも保存にも残さない。
 */
export async function GET(request: Request) {
  const auth = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/.exec(auth);
  if (!match) {
    return Response.json({ errorCode: "invalidAuth" }, { status: 401 });
  }
  const result = await fetchMe(match[1]);
  if (result.ok) {
    return Response.json(result.me, { headers: { "Cache-Control": "no-store" } });
  }
  const status = result.error.errorCode === "network" ? 502 : 401;
  return Response.json({ errorCode: result.error.errorCode }, { status, headers: { "Cache-Control": "no-store" } });
}
