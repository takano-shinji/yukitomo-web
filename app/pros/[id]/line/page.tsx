import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getProCalendar, getProPage } from "@/lib/pro/service";
import { lineApplyLiffId } from "@/lib/pro/lineLogin";
import { isProduct } from "@/lib/pro/shared";
import { ProductCard, safeUrl } from "../parts";
import LineApplyClient from "./LineApplyClient";

// LIFF の設定はプロが変えるので、毎回読む
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "LINE で申し込む", robots: { index: false } };

function thisMonth(): string {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

/**
 * LINE の中で開く申し込みページ（LIFF のエンドポイント）。
 * スケジュール（カレンダーと申し込み）と、?view=shop でショップ（販売アイテム）。
 * 申し込みは、LINE で本人を確かめてから送る（app/pros/[id]/line/LineApplyClient.tsx）。
 */
export default async function ProLineApplyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9]{1,9}$/.test(id)) notFound();
  const [page, calendar, liffId] = await Promise.all([getProPage(id), getProCalendar(id, thisMonth()), lineApplyLiffId(Number(id))]);
  if (!page || !calendar) notFound();

  if (!liffId) {
    return (
      <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-10 text-sm text-[#3d3d3d]">
        <p>このページでは、いまは申し込みを受け付けていません。</p>
        <Link href={`/pros/${id}`} className="self-start underline text-[#1a3060]">
          {page.accountName || "講師"}さんのページを見る
        </Link>
      </main>
    );
  }

  const products = page.lessonList.filter((l) => isProduct(l) && safeUrl(l.paymentUrl));
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6">
      <LineApplyClient
        liffId={liffId}
        accountId={id}
        accountName={page.accountName}
        initialMonth={thisMonth()}
        initial={calendar}
        hasShop={products.length > 0}
        shop={
          <ul className="grid gap-4 md:grid-cols-2">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </ul>
        }
      />
    </main>
  );
}
