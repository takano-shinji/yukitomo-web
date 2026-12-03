import type { Metadata } from "next";
import ProLogin from "./ProLogin";

export const metadata: Metadata = {
  title: "プロ用ページ",
  robots: { index: false, follow: false },
};

export default async function ProPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="max-w-5xl mx-auto w-full px-4 py-12 md:py-16 flex flex-col gap-6">
      <h1 className="text-xl md:text-2xl font-bold text-[#3d3d3d]">プロ用ページ</h1>
      <ProLogin error={error} />
    </main>
  );
}
