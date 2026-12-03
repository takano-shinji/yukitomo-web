import type { SkiArea } from "./shared";
import list from "./skiAreas.json";

/**
 * スキー場の一覧。雪ともアプリのマスタ（GET /master の homeSkiAreaList）を 2026-12-03 に写したもの。
 * id はアプリと同じなので、来シーズンにアプリとつなぐときもそのまま使える。
 */
export const SKI_AREAS: SkiArea[] = list;

const byId = new Map(SKI_AREAS.map((s) => [s.id, s.name]));

export function skiAreaName(id: string | number | null | undefined): string | undefined {
  return id == null ? undefined : byId.get(String(id));
}
