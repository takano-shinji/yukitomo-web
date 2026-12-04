import { auth } from "@/auth";
import { findProByEmail, richMenuModel } from "@/lib/pro/service";
import { richMenuAreas } from "@/lib/pro/richMenu";
import { renderRichMenuImage } from "@/lib/pro/richMenuImage";

export const dynamic = "force-dynamic";

/**
 * 公式 LINE のリッチメニューの画像（PNG 2500×1686）。ログイン中のプロの分だけ作る。
 * 区切りは lib/pro/richMenu.ts と同じ計算なので、管理画面に出す位置の数字や LINE に送る押せる場所と必ずそろう。
 */
export async function GET() {
  const noStore = { "Cache-Control": "no-store" };
  const session = await auth();
  const pro = await findProByEmail(session?.user?.email);
  if (!pro) return Response.json({ errorCode: "invalidAuth" }, { status: 401, headers: noStore });

  const areas = richMenuAreas(await richMenuModel(pro.id));
  if (areas.length === 0) return Response.json({ errorCode: "richMenuEmpty" }, { status: 404, headers: noStore });
  const image = await renderRichMenuImage(areas);
  if (!image) return Response.json({ errorCode: "fontUnavailable" }, { status: 503, headers: noStore });
  return image;
}
