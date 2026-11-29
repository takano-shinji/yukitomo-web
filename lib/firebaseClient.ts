import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";

/**
 * 雪ともアプリと同じ Firebase プロジェクトにつなぐ（同じアカウント・同じパスワードでログインできる）。
 * 値は Firebase コンソールの「ウェブアプリ」の設定。公開されても困らない値だが、環境ごとに変わるので環境変数で渡す。
 * 検証は stg（yukitomo-stg）、本番は yukitomo-pro。
 */
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);

let auth: Auth | null = null;

/** ブラウザでだけ呼ぶ。設定が足りなければ null */
export function getFirebaseAuth(): Auth | null {
  if (!isFirebaseConfigured) return null;
  if (!auth) {
    const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(config);
    auth = getAuth(app);
  }
  return auth;
}
