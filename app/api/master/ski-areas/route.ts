import { SKI_AREAS } from "@/lib/pro/skiAreas";

export const dynamic = "force-static";

/** スキー場の一覧（プロのイベント登録で選ぶ） */
export function GET() {
  return Response.json({ skiAreas: SKI_AREAS });
}
