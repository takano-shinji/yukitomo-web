import { auth, signIn, signOut } from "@/auth";
import { btnPrimary, focusRing } from "@/app/shop/ui";
import { findProByEmail } from "@/lib/pro/service";
import ProAdmin from "./ProAdmin";

async function signInWithGoogle() {
  "use server";
  await signIn("google", { redirectTo: "/pro" });
}

async function signOutNow() {
  "use server";
  await signOut({ redirectTo: "/pro" });
}

function SignOutButton() {
  return (
    <form action={signOutNow}>
      <button type="submit" className={`text-sm underline text-[#1a3060] ${focusRing}`}>
        ログアウト
      </button>
    </form>
  );
}

/** ログインの状態を見て、ログイン画面・管理画面・お断りのどれかを出す（サーバーで決める） */
export default async function ProLogin({ error }: { error?: string }) {
  const session = await auth();
  const email = session?.user?.email;

  if (!email) {
    return (
      <div className="flex flex-col gap-4 max-w-md">
        <p className="text-sm text-gray-600">運営に登録した Google アカウントでログインしてください。</p>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            ログインできませんでした。もう一度お試しください。
          </p>
        )}
        <form action={signInWithGoogle}>
          <button type="submit" className={btnPrimary}>
            Google でログイン
          </button>
        </form>
      </div>
    );
  }

  const pro = await findProByEmail(email);
  if (!pro) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-[#3d3d3d]">
          この Google アカウント（{email}）は、プロとして登録されていません。利用をご希望の方は運営までお問い合わせください。
        </p>
        <SignOutButton />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-base text-[#3d3d3d]">
          ようこそ、<span className="font-bold">{pro.name}</span> さん
        </p>
        <SignOutButton />
      </div>
      <ProAdmin accountId={String(pro.id)} />
    </div>
  );
}
