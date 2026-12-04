import { after } from "next/server";
import { auth } from "@/auth";
import { findProByEmail, PRO_ACTIONS, RICH_MENU_SOURCE_ACTIONS, runProAction, syncProRichMenu, type ProAction } from "@/lib/pro/service";

export const dynamic = "force-dynamic";

/**
 * プロの管理画面の窓口。ログイン（Google）中で、そのメールがプロとして登録されている人だけ使える。
 * 使える操作は PRO_ACTIONS にあるものだけ。
 */
async function handle(request: Request, params: Promise<{ action: string }>, method: "GET" | "POST") {
  const noStore = { "Cache-Control": "no-store" };
  const { action } = await params;
  if (!Object.hasOwn(PRO_ACTIONS, action) || PRO_ACTIONS[action as ProAction] !== method) {
    return Response.json({ errorCode: "notFound" }, { status: 404, headers: noStore });
  }
  const session = await auth();
  if (!session?.user?.email) {
    return Response.json({ errorCode: "invalidAuth" }, { status: 401, headers: noStore });
  }
  const pro = await findProByEmail(session.user.email);
  if (!pro) {
    return Response.json({ errorCode: "notProAccount" }, { status: 403, headers: noStore });
  }

  let body: Record<string, unknown> | null = null;
  if (method === "POST") {
    const text = await request.text();
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        return Response.json({ errorCode: "invalidInput", field: "body" }, { status: 400, headers: noStore });
      }
    }
  }
  const url = new URL(request.url);
  const { status, data } = await runProAction(pro.id, action as ProAction, url.searchParams, body, url.origin);
  // ページ情報・販売アイテムを保存したら、公式 LINE のリッチメニューにも反映する（返事は待たせない。失敗はリッチメニューの画面に出す）
  if (status === 200 && RICH_MENU_SOURCE_ACTIONS.includes(action)) {
    const proId = pro.id;
    after(() => syncProRichMenu(proId, url.origin).catch(() => undefined));
  }
  return Response.json(data, { status, headers: noStore });
}

export async function GET(request: Request, { params }: { params: Promise<{ action: string }> }) {
  return handle(request, params, "GET");
}

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  return handle(request, params, "POST");
}
