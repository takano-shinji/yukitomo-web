import type { Metadata } from "next";
import ApplyDone from "./ApplyDone";

export const metadata: Metadata = {
  title: "予約が完了しました",
  robots: { index: false, follow: false },
};

export default async function ProApplyThanksPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="max-w-xl mx-auto w-full px-4 py-14 md:py-20 flex flex-col items-center gap-8 text-center">
      <ApplyDone accountId={/^[0-9]{1,9}$/.test(id) ? id : ""} />
    </main>
  );
}
