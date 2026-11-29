import { callProApi, PRO_ACTIONS, type ProAction } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * ブラウザ → この窓口 → 雪とも API（/web/pro/〜）。
 * API は別ドメインで CORS を許可していないため、Next のサーバーを中継する。
 * 中継するのは PRO_ACTIONS にある操作だけ。トークンはログにも保存にも残さない。
 */
async function relay(request: Request, params: Promise<{ action: string }>, method: "GET" | "POST") {
  const { action } = await params;
  if (!(action in PRO_ACTIONS) || PRO_ACTIONS[action as ProAction] !== method) {
    return Response.json({ errorCode: "notFound" }, { status: 404 });
  }
  const match = /^Bearer\s+(.+)$/.exec(request.headers.get("authorization") ?? "");
  if (!match) {
    return Response.json({ errorCode: "invalidAuth" }, { status: 401 });
  }
  const query = new URL(request.url).searchParams.toString();
  const body = method === "POST" ? await request.text() : undefined;
  const { status, data } = await callProApi(match[1], action as ProAction, query, body);
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request, { params }: { params: Promise<{ action: string }> }) {
  return relay(request, params, "GET");
}

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  return relay(request, params, "POST");
}
