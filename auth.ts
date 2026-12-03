import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

/**
 * プロ用ページの Google ログイン（Auth.js）。
 * 環境変数: AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET（Google Cloud の yukitomo-pro-login）、AUTH_SECRET。
 * ログインできるのは「Google でメールが確認済み」の人だけ。プロとして入れるかは、
 * そのメールが pro_account に登録されているかで、画面ごとに確かめる（lib/pro/service.ts の findProByEmail）。
 * セッションは暗号化した Cookie に持つ（データベースには保存しない）。
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google],
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 14 },
  pages: { signIn: "/pro", error: "/pro" },
  callbacks: {
    signIn({ account, profile }) {
      if (account?.provider !== "google") return false;
      return profile?.email_verified === true;
    },
  },
});
