import { getSkiAreas } from "@/lib/api";

export const revalidate = 3600;

/** スキー場の一覧（プロのイベント登録で選ぶ） */
export async function GET() {
  return Response.json({ skiAreas: await getSkiAreas() });
}
