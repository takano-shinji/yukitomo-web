"use client";

import { useEffect, useMemo, useState } from "react";
import { focusRing } from "@/app/shop/ui";
import { authedFetch } from "./session";
import { errorMessage } from "./types";
import LineNotConnected from "./LineNotConnected";

type FriendStatus = "friend" | "blocked" | "notFriend";
type Visit = { from: string; to: string; title: string };
type Customer = {
  lineUserId: string;
  displayName: string;
  name: string;
  phone: string;
  status: FriendStatus;
  followedAt: string | null;
  visits: number;
  firstVisit: string | null;
  lastVisit: string | null;
  upcoming: Visit[];
  lessons: { title: string; count: number }[];
  route: string;
  tags: string[];
  memo: string;
};
type Model = { connected: boolean; customers: Customer[] };

const MAX_TAGS = 10;
const MAX_TAG = 20;
const MAX_MEMO = 1000;

const STATUS_LABEL: Record<FriendStatus, string> = { friend: "友だち", blocked: "ブロック", notFriend: "友だちではない" };
const STATUS_CLS: Record<FriendStatus, string> = {
  friend: "bg-green-50 text-green-800",
  blocked: "bg-red-50 text-red-800",
  notFriend: "bg-gray-100 text-gray-600",
};

type VisitFilter = "all" | "zero" | "atLeast";
type UpcomingFilter = "all" | "today" | "week" | "date";
type Sort = "last" | "visits" | "followed";

const inputCls = `min-h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm ${focusRing}`;
const btnSave = `rounded-lg bg-[#1a3060] px-4 py-2 text-sm font-bold text-white disabled:opacity-40 ${focusRing}`;

function todayJst(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** 2026-01-12 → 1/12（今年でなければ年も） */
function shortDate(ymd: string | null): string {
  if (!ymd) return "—";
  const [y, m, d] = ymd.split("-").map(Number);
  return y === Number(todayJst().slice(0, 4)) ? `${m}/${d}` : `${y}/${m}/${d}`;
}
function visitText(v: Visit): string {
  return v.from === v.to ? shortDate(v.from) : `${shortDate(v.from)}〜${shortDate(v.to)}`;
}
const digits = (s: string) => s.replace(/[^0-9]/g, "");

/**
 * 顧客管理（lib/pro/lineCustomer.ts）。LINE のユーザー ID ごとに、参加回数・受けたレッスン・これからの予約を出し、
 * プロがタグとメモを付けられる。絞り込みは組み合わせられる（あとで配信の相手にも使う）。
 */
export default function CustomerList({ onGoConnect }: { onGoConnect?: () => void }) {
  const [model, setModel] = useState<Model | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [visitFilter, setVisitFilter] = useState<VisitFilter>("all");
  const [minVisits, setMinVisits] = useState(2);
  const [lesson, setLesson] = useState("");
  const [upcoming, setUpcoming] = useState<UpcomingFilter>("all");
  const [upcomingDate, setUpcomingDate] = useState(todayJst());
  const [status, setStatus] = useState<"all" | FriendStatus>("all");
  const [tag, setTag] = useState("");
  const [route, setRoute] = useState("");
  const [sort, setSort] = useState<Sort>("last");

  useEffect(() => {
    authedFetch("/api/pro/getCustomerList").then(({ status, data }) => {
      if (status === 200) setModel(data as unknown as Model);
      else setError(errorMessage(data));
    });
  }, []);

  const customers = useMemo(() => model?.customers ?? [], [model]);
  const lessonOptions = useMemo(() => [...new Set(customers.flatMap((c) => c.lessons.map((l) => l.title)))].sort(), [customers]);
  const routeOptions = useMemo(() => [...new Set(customers.map((c) => c.route).filter(Boolean))].sort(), [customers]);
  const tagOptions = useMemo(() => [...new Set(customers.flatMap((c) => c.tags))].sort(), [customers]);

  const shown = useMemo(() => {
    const today = todayJst();
    const range: [string, string] | null =
      upcoming === "today" ? [today, today] : upcoming === "week" ? [today, addDays(today, 6)] : upcoming === "date" && upcomingDate ? [upcomingDate, upcomingDate] : null;
    const words = q.trim().toLowerCase();
    const list = customers.filter((c) => {
      if (words) {
        const hit = c.name.toLowerCase().includes(words) || c.displayName.toLowerCase().includes(words) || (digits(words) !== "" && digits(c.phone).includes(digits(words)));
        if (!hit) return false;
      }
      if (visitFilter === "zero" && c.visits !== 0) return false;
      if (visitFilter === "atLeast" && c.visits < minVisits) return false;
      if (lesson && !c.lessons.some((l) => l.title === lesson)) return false;
      if (range && !c.upcoming.some((v) => v.from <= range[1] && v.to >= range[0])) return false;
      if (status !== "all" && c.status !== status) return false;
      if (tag && !c.tags.includes(tag)) return false;
      if (route === "none" && c.route) return false;
      if (route && route !== "none" && c.route !== route) return false;
      return true;
    });
    const by: Record<Sort, (x: Customer, y: Customer) => number> = {
      last: (x, y) => (y.lastVisit ?? "").localeCompare(x.lastVisit ?? "") || (y.followedAt ?? "").localeCompare(x.followedAt ?? ""),
      visits: (x, y) => y.visits - x.visits || (y.lastVisit ?? "").localeCompare(x.lastVisit ?? ""),
      followed: (x, y) => (y.followedAt ?? "").localeCompare(x.followedAt ?? ""),
    };
    return [...list].sort(by[sort]);
  }, [customers, q, visitFilter, minVisits, lesson, upcoming, upcomingDate, status, tag, route, sort]);

  if (error) return <p className="text-sm text-red-700">{error}</p>;
  if (!model) return <p className="text-sm text-gray-600">読み込んでいます…</p>;

  const filtered = q.trim() !== "" || visitFilter !== "all" || lesson !== "" || upcoming !== "all" || status !== "all" || tag !== "" || route !== "";
  const reset = () => {
    setQ("");
    setVisitFilter("all");
    setLesson("");
    setUpcoming("all");
    setStatus("all");
    setTag("");
    setRoute("");
  };
  const stats = [
    { label: "友だち", value: customers.filter((c) => c.status === "friend").length },
    { label: "申し込んだ人", value: customers.filter((c) => c.visits > 0 || c.upcoming.length > 0).length },
    { label: "2回以上参加", value: customers.filter((c) => c.visits >= 2).length },
    { label: "ブロック", value: customers.filter((c) => c.status === "blocked").length },
  ];
  const saved = (next: Customer) => setModel((m) => (m ? { ...m, customers: m.customers.map((c) => (c.lineUserId === next.lineUserId ? next : c)) } : m));

  return (
    <div className="flex flex-col gap-5 text-sm text-[#3d3d3d]">
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">顧客管理</h2>
        <p>公式 LINE の友だちと、LINE で申し込んだ人の一覧です。参加回数は、申し込んだ回のうち日が過ぎたものの数です（取り消した申し込みは数えません）。</p>
        {!model.connected && <LineNotConnected onGoConnect={onGoConnect} />}
      </section>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg bg-gray-50 p-3">
            <dt className="text-xs text-gray-600">{s.label}</dt>
            <dd className="text-xl font-bold">{s.value}</dd>
          </div>
        ))}
      </dl>

      <section aria-label="絞り込み" className="flex flex-col gap-3 rounded-lg border border-gray-200 p-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-bold text-gray-600">名前・電話で探す</span>
          <input className={`${inputCls} w-full`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="山田 / 090" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-bold text-gray-600">参加回数</span>
            <div className="flex items-center gap-2">
              <select aria-label="参加回数" className={inputCls} value={visitFilter} onChange={(e) => setVisitFilter(e.target.value as VisitFilter)}>
                <option value="all">すべて</option>
                <option value="zero">0回（まだ参加していない）</option>
                <option value="atLeast">○回以上</option>
              </select>
              {visitFilter === "atLeast" && (
                <label className="flex items-center gap-1">
                  <input
                    type="number"
                    min={1}
                    max={999}
                    aria-label="何回以上"
                    className={`${inputCls} w-20`}
                    value={minVisits}
                    onChange={(e) => setMinVisits(Math.max(1, Math.min(999, Math.round(Number(e.target.value) || 1))))}
                  />
                  回以上
                </label>
              )}
            </div>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-gray-600">受けたレッスン</span>
            <select className={inputCls} value={lesson} onChange={(e) => setLesson(e.target.value)}>
              <option value="">すべて</option>
              {lessonOptions.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-bold text-gray-600">これから予約がある人</span>
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="これから予約がある人" className={inputCls} value={upcoming} onChange={(e) => setUpcoming(e.target.value as UpcomingFilter)}>
                <option value="all">しぼらない</option>
                <option value="today">今日</option>
                <option value="week">今日から7日間</option>
                <option value="date">日付を選ぶ</option>
              </select>
              {upcoming === "date" && (
                <input type="date" aria-label="予約の日付" className={inputCls} value={upcomingDate} min={todayJst()} onChange={(e) => setUpcomingDate(e.target.value)} />
              )}
            </div>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-gray-600">友だちの状態</span>
            <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as "all" | FriendStatus)}>
              <option value="all">すべて</option>
              <option value="friend">友だち</option>
              <option value="blocked">ブロック</option>
              <option value="notFriend">友だちではない</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-gray-600">タグ</span>
            <select className={inputCls} value={tag} onChange={(e) => setTag(e.target.value)} disabled={tagOptions.length === 0}>
              <option value="">{tagOptions.length === 0 ? "まだタグがありません" : "すべて"}</option>
              {tagOptions.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-gray-600">流入経路</span>
            <select className={inputCls} value={route} onChange={(e) => setRoute(e.target.value)}>
              <option value="">すべて</option>
              {routeOptions.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
              <option value="none">経路なし</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-gray-600">並び順</span>
            <select className={inputCls} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="last">最後に参加した日が新しい順</option>
              <option value="visits">参加回数が多い順</option>
              <option value="followed">友だちになった日が新しい順</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-xs text-gray-600">
            {shown.length}人{filtered ? `（全${customers.length}人中）` : ""}
          </p>
          {filtered && (
            <button type="button" className={`text-xs underline ${focusRing}`} onClick={reset}>
              絞り込みを外す
            </button>
          )}
        </div>
      </section>

      {customers.length === 0 ? (
        <p className="text-gray-600">まだお客さんがいません。公式 LINE の友だちや、LINE からの申し込みがあるとここに出ます。</p>
      ) : shown.length === 0 ? (
        <p className="text-gray-600">条件に合うお客さんはいません。</p>
      ) : (
        <ul className="flex flex-col divide-y divide-gray-200 rounded-lg border border-gray-200">
          {shown.map((c) => {
            const open = openId === c.lineUserId;
            return (
              <li key={c.lineUserId}>
                <button
                  type="button"
                  aria-expanded={open}
                  className={`flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5 text-left hover:bg-gray-50 ${focusRing}`}
                  onClick={() => setOpenId(open ? null : c.lineUserId)}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{c.name || c.displayName || "（名前なし）"}</span>
                    {c.displayName && c.name && <span className="block text-xs text-gray-500">LINE: {c.displayName}</span>}
                  </span>
                  <span className="text-xs text-gray-600">
                    参加 <span className="text-sm font-bold text-[#3d3d3d]">{c.visits}</span>回
                  </span>
                  <span className="w-20 text-xs text-gray-600">最後 {shortDate(c.lastVisit)}</span>
                  {c.route && <span className="rounded bg-amber-50 px-2 py-0.5 text-xs text-amber-800">{c.route}</span>}
                  {c.upcoming.length > 0 && <span className="rounded bg-blue-50 px-2 py-0.5 text-xs text-blue-800">予約 {visitText(c.upcoming[0])}</span>}
                  <span className={`rounded px-2 py-0.5 text-xs ${STATUS_CLS[c.status]}`}>{STATUS_LABEL[c.status]}</span>
                </button>
                {open && <CustomerDetail customer={c} editable={model.connected} onSaved={saved} />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function CustomerDetail({ customer: c, editable, onSaved }: { customer: Customer; editable: boolean; onSaved: (c: Customer) => void }) {
  const [tags, setTags] = useState(c.tags);
  const [newTag, setNewTag] = useState("");
  const [memo, setMemo] = useState(c.memo);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = memo !== c.memo || tags.join("\n") !== c.tags.join("\n");

  const addTag = () => {
    const t = newTag.trim();
    if (!t || t.length > MAX_TAG || tags.includes(t) || tags.length >= MAX_TAGS) return;
    setTags([...tags, t]);
    setNewTag("");
  };
  async function save() {
    setBusy(true);
    setMessage(null);
    const { status, data } = await authedFetch("/api/pro/updCustomer", { method: "POST", body: JSON.stringify({ lineUserId: c.lineUserId, tags, memo }) });
    setBusy(false);
    if (status !== 200) {
      setMessage({ ok: false, text: errorMessage(data) });
      return;
    }
    const d = data as { tags: string[]; memo: string };
    onSaved({ ...c, tags: d.tags, memo: d.memo });
    setMessage({ ok: true, text: "保存しました。" });
  }

  const row = (label: string, value: React.ReactNode) => (
    <div className="flex gap-2">
      <dt className="w-28 shrink-0 text-gray-600">{label}</dt>
      <dd className="min-w-0">{value}</dd>
    </div>
  );
  return (
    <div className="flex flex-col gap-4 bg-gray-50 px-3 py-4">
      <dl className="grid gap-1.5 sm:grid-cols-2">
        {row("LINE の名前", c.displayName || "—")}
        {row(
          "電話",
          c.phone ? (
            <a className={`underline ${focusRing}`} href={`tel:${digits(c.phone)}`}>
              {c.phone}
            </a>
          ) : (
            "—"
          ),
        )}
        {row("友だちになった日", c.followedAt ? shortDate(new Date(new Date(c.followedAt).getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10)) : "—")}
        {row("流入経路", c.route || "—")}
        {row("参加回数", `${c.visits}回`)}
        {row("初めて参加した日", shortDate(c.firstVisit))}
        {row("最後に参加した日", shortDate(c.lastVisit))}
      </dl>
      <div className="flex flex-col gap-1">
        <p className="text-gray-600">これからの予約</p>
        {c.upcoming.length === 0 ? (
          <p className="text-gray-500">ありません。</p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {c.upcoming.map((v, i) => (
              <li key={i}>
                {visitText(v)}　{v.title}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-gray-600">受けたレッスン</p>
        {c.lessons.length === 0 ? (
          <p className="text-gray-500">まだありません。</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {c.lessons.map((l) => (
              <li key={l.title} className="rounded bg-white px-2 py-0.5 ring-1 ring-gray-200">
                {l.title} ×{l.count}
              </li>
            ))}
          </ul>
        )}
      </div>

      <fieldset disabled={!editable || busy} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-gray-600">タグ（プロだけが見る）</p>
          <ul className="flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <li key={t} className="flex items-center gap-1 rounded bg-violet-50 px-2 py-0.5 text-violet-800">
                {t}
                <button type="button" aria-label={`タグ「${t}」を外す`} className={`px-1 ${focusRing}`} onClick={() => setTags(tags.filter((x) => x !== t))}>
                  ×
                </button>
              </li>
            ))}
            {tags.length === 0 && <li className="text-gray-500">まだありません。</li>}
          </ul>
          {tags.length < MAX_TAGS && (
            <div className="flex gap-2">
              <input
                className={`${inputCls} w-48`}
                value={newTag}
                maxLength={MAX_TAG}
                placeholder="例: 中級"
                aria-label="足すタグ"
                onChange={(e) => setNewTag(e.target.value.replace(/[\r\n]/g, ""))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    addTag();
                  }
                }}
              />
              <button type="button" className={`rounded-lg border border-[#1a3060] px-3 text-sm font-bold text-[#1a3060] disabled:opacity-40 ${focusRing}`} onClick={addTag} disabled={!newTag.trim()}>
                足す
              </button>
            </div>
          )}
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-gray-600">メモ（プロだけが見る）</span>
          <textarea className={`min-h-20 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 ${focusRing}`} value={memo} maxLength={MAX_MEMO} onChange={(e) => setMemo(e.target.value)} />
        </label>
        <div className="flex items-center gap-3">
          <button type="button" className={btnSave} disabled={!dirty} onClick={() => void save()}>
            保存
          </button>
          {message && (
            <p role="status" className={`text-xs ${message.ok ? "text-green-700" : "text-red-700"}`}>
              {message.text}
            </p>
          )}
          {!editable && <p className="text-xs text-gray-500">公式 LINE とつなぐと、タグとメモを直せます。</p>}
        </div>
      </fieldset>
    </div>
  );
}
