"use client";

/**
 * 管理画面から /api/pro/〜 を呼ぶ。ログインは Cookie（Google ログイン）で、同じサイトなので自動で付く。
 */
export async function authedFetch(path: string, init?: RequestInit): Promise<{ status: number; data: Record<string, unknown> }> {
  try {
    const res = await fetch(path, {
      ...init,
      headers: { ...(init?.headers ?? {}), ...(init?.body ? { "Content-Type": "application/json" } : {}) },
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, data };
  } catch {
    return { status: 502, data: { errorCode: "network" } };
  }
}
