"use client";

import { useState, type FormEvent } from "react";
import { btnPrimary, focusRing } from "@/app/shop/ui";
import ProDashboard from "./ProDashboard";
import { isDevLogin, useProSession } from "./session";

/** Firebase のエラーを日本語に */
function loginErrorMessage(code: string): string {
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-email":
      return "メールアドレスかパスワードが違います。";
    case "auth/too-many-requests":
      return "何度も失敗したため、一時的にログインできません。しばらくしてからお試しください。";
    case "auth/network-request-failed":
      return "通信できませんでした。接続を確認してください。";
    default:
      return "ログインできませんでした。もう一度お試しください。";
  }
}

export default function ProLogin() {
  const { state, signIn, signOut } = useProSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
      setPassword("");
    } catch (err) {
      setError(loginErrorMessage((err as { code?: string }).code ?? ""));
    } finally {
      setSubmitting(false);
    }
  }

  const signOutLink = !isDevLogin && (
    <button type="button" onClick={signOut} className={`self-start text-sm underline text-[#1a3060] ${focusRing}`}>
      ログアウト
    </button>
  );

  if (state.kind === "loading") {
    return <p className="text-sm text-gray-600">確認しています…</p>;
  }

  if (state.kind === "unconfigured") {
    return <p className="text-sm text-red-700">ログインの設定（Firebase）がまだありません。</p>;
  }

  if (state.kind === "error") {
    return (
      <div className="flex flex-col gap-4">
        <p role="alert" className="text-sm text-red-700">
          {state.message}
        </p>
        {signOutLink}
      </div>
    );
  }

  if (state.kind === "notRegistered") {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-[#3d3d3d]">
          このアカウントは雪ともアプリで見つかりませんでした。先に雪ともアプリでアカウントを作成してください。
        </p>
        {signOutLink}
      </div>
    );
  }

  if (state.kind === "signedIn") {
    return (
      <div className="flex flex-col gap-6">
        {isDevLogin && (
          <p className="rounded-lg bg-yellow-50 px-3 py-2 text-xs text-yellow-800">
            開発用ログイン中（手元の環境だけ）。アカウントID {state.me.accountId}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-base text-[#3d3d3d]">
            ようこそ、<span className="font-bold">{state.me.accountName || "（名前未設定）"}</span> さん
          </p>
          {signOutLink}
        </div>
        {state.me.isPro ? (
          <ProDashboard accountId={state.me.accountId} />
        ) : (
          <p className="text-sm text-[#3d3d3d]">
            このページはプロアカウントの方向けです。利用をご希望の方は運営までお問い合わせください。
          </p>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 max-w-md" noValidate>
      <p className="text-sm text-gray-600">雪ともアプリと同じメールアドレスとパスワードでログインしてください。</p>
      <label className="flex flex-col gap-1 text-sm text-[#3d3d3d]">
        メールアドレス
        <input
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={`min-h-11 rounded-lg border border-gray-300 px-3 text-base ${focusRing}`}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm text-[#3d3d3d]">
        パスワード
        <input
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={`min-h-11 rounded-lg border border-gray-300 px-3 text-base ${focusRing}`}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button type="submit" disabled={submitting || !email || !password} className={btnPrimary}>
        {submitting ? "ログイン中…" : "ログイン"}
      </button>
    </form>
  );
}
