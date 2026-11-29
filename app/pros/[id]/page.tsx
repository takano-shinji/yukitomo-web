import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getProCalendar } from "@/lib/api";
import ProPublicCalendar from "./ProPublicCalendar";

export const revalidate = 30;

function thisMonth(): string {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000); // 日本時間
  return now.toISOString().slice(0, 7);
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const data = /^[0-9]{1,9}$/.test(id) ? await getProCalendar(id, thisMonth()) : null;
  if (!data) return { title: "ページが見つかりません", robots: { index: false } };
  const name = data.accountName || "プロ";
  return {
    title: `${name}のレッスン・イベント`,
    description: `${name}のレッスン・イベントの予定と申し込み。`,
  };
}

export default async function ProPublicPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9]{1,9}$/.test(id)) notFound();
  const data = await getProCalendar(id, thisMonth());
  if (!data) notFound();

  return (
    <main className="max-w-5xl mx-auto w-full px-4 py-10 md:py-14 flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-bold tracking-wide text-[#1a3060]">レッスン・イベント</p>
        <h1 className="text-xl md:text-2xl font-bold text-[#3d3d3d]">{data.accountName || "プロ"}</h1>
      </div>
      <ProPublicCalendar accountId={id} initialMonth={thisMonth()} initial={data} />
    </main>
  );
}
