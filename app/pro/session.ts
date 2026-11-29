"use client";

import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { getFirebaseAuth, isFirebaseConfigured } from "@/lib/firebaseClient";

export type Me = { accountId: string; accountName: string; isPro: boolean };
export type SessionState =
  | { kind: "loading" }
  | { kind: "unconfigured" }
  | { kind: "signedOut" }
  | { kind: "signedIn"; me: Me }
  | { kind: "notRegistered" }
  | { kind: "error"; message: string };

/**
 * 手元の開発環境だけの「ログインしたことにする」仕組み。
 * `pnpm dev` のときに .env.local の NEXT_PUBLIC_DEV_LOGIN_ACCOUNT_ID があれば、Firebase を使わず
 * トークン "dev-account-<ID>" を送る。サーバー側も YUKITOMO_WEB_DEV_LOGIN=1（ローカルの Docker だけ）でないと受け付けない。
 * 本番ビルド（NODE_ENV=production）では常に無効。
 */
const DEV_ACCOUNT_ID =
  process.env.NODE_ENV !== "production" ? (process.env.NEXT_PUBLIC_DEV_LOGIN_ACCOUNT_ID ?? "").trim() : "";
export const isDevLogin = /^[0-9]+$/.test(DEV_ACCOUNT_ID);

async function currentToken(): Promise<string | null> {
  if (isDevLogin) return `dev-account-${DEV_ACCOUNT_ID}`;
  const auth = getFirebaseAuth();
  return auth?.currentUser ? auth.currentUser.getIdToken() : null;
}

/** ログイン中のトークンを付けて /api/〜 を呼ぶ */
export async function authedFetch(path: string, init?: RequestInit): Promise<{ status: number; data: Record<string, unknown> }> {
  const token = await currentToken();
  if (!token) return { status: 401, data: { errorCode: "invalidAuth" } };
  try {
    const res = await fetch(path, {
      ...init,
      headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, data };
  } catch {
    return { status: 502, data: { errorCode: "network" } };
  }
}

async function loadMe(): Promise<SessionState> {
  const { status, data } = await authedFetch("/api/auth/me");
  if (status === 200) return { kind: "signedIn", me: data as unknown as Me };
  if (data.errorCode === "invalidAuth") return { kind: "notRegistered" };
  return { kind: "error", message: "アカウントを確認できませんでした。時間をおいてもう一度お試しください。" };
}

export function useProSession() {
  const [state, setState] = useState<SessionState>(() =>
    isDevLogin || isFirebaseConfigured ? { kind: "loading" } : { kind: "unconfigured" },
  );

  useEffect(() => {
    if (isDevLogin) {
      loadMe().then(setState);
      return;
    }
    const auth = getFirebaseAuth();
    if (!auth) return;
    return onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setState({ kind: "signedOut" });
        return;
      }
      setState({ kind: "loading" });
      setState(await loadMe());
    });
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const auth = getFirebaseAuth();
    if (!auth) throw Object.assign(new Error("unconfigured"), { code: "unconfigured" });
    await signInWithEmailAndPassword(auth, email, password);
  }, []);

  const signOutNow = useCallback(async () => {
    if (isDevLogin) return;
    const auth = getFirebaseAuth();
    if (auth) await signOut(auth);
  }, []);

  return { state, signIn, signOut: signOutNow, isFirebaseConfigured };
}
