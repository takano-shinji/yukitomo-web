import "server-only";
import { db } from "./db";
import { addDays, expandLoop, type LoopRule } from "./loopRule";

/**
 * ループ設定の枠の空き状況。公開カレンダー（見せる）・申込の受付（確かめる）・管理画面（予約を見る）で同じ計算を使う。
 * 時刻は日本時間のまま扱い、比べるときは「日本時間の 1970-01-01 0:00 からの分」にそろえる。
 *
 * 枠を受け付ける条件（設計書 5-1）:
 * - ルール上その枠がある（期間内・何日先までの範囲内・休みの日でない）
 * - 締め切り前
 * - 残りの数 = 1枠の人数 − その枠の確定した申込数
 * - 枠の時間（前後の空き時間を足した範囲）に、ほかのイベントの時間・ほかの枠の確定した予約が重なれば、受付なし
 *   同じ枠の相乗り（グループ）は重なりに数えない。終日のイベントは数えない
 */

export type LoopEventInput = {
  id: number;
  startDate: string;
  endDate: string;
  capacity: number;
  rule: LoopRule;
};

/** 公開用の枠（残りの数だけ） */
export type OpenSlot = { date: string; start: string; end: string; remaining: number };

/** 枠1つのくわしい状態（管理画面用） */
export type SlotDetail = {
  date: string;
  start: string;
  end: string;
  /** 確定した申込数 */
  booked: number;
  /** キャンセルも含めた申込の数（申込者管理に行を出すかどうか） */
  total: number;
  /** ほかの予定・予約と重なっている */
  blocked: boolean;
  /** 締め切りを過ぎた（過去の枠も含む） */
  closed: boolean;
  /** 「何日先まで」より先で、まだ公開ページに出ていない */
  later: boolean;
  /** 休みの日 */
  dayOff: boolean;
};

function toMin(date: string, hhmm: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = hhmm.split(":").map(Number);
  return Date.UTC(y, m - 1, d, h, mi) / 60000;
}
function nowJstMin(): number {
  return Math.floor(Date.now() / 60000) + 9 * 60;
}
function todayJst(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
/** DB に入れる枠の開始・終了（日本時間を付ける） */
export function slotTimestamp(date: string, hhmm: string): string {
  return `${date}T${hhmm}:00+09:00`;
}

/** from〜to（両端を含む）の、ループ設定ごとの枠のくわしい状態。休みの日・締め切り後の枠も含めて返す */
export async function loopSlotDetails(proId: number, loops: LoopEventInput[], from: string, to: string): Promise<Map<number, SlotDetail[]>> {
  const out = new Map<number, SlotDetail[]>();
  if (loops.length === 0 || from > to) return out;
  const sql = db();
  const today = todayJst();
  const now = nowJstMin();
  // 前後の空き時間で日をまたぐことがあるので、重なりの材料は1日広く読む
  const wideFrom = addDays(from, -1);
  const wideTo = addDays(to, 1);

  const [offRows, timedRows, bookedRows] = await Promise.all([
    sql`SELECT to_char(day, 'YYYY-MM-DD') AS day FROM pro_day_off WHERE pro_id = ${proId} AND day BETWEEN ${from}::date AND ${to}::date`,
    // 時間のあるイベント（日時を決める・複数選択）。受付を止めていても、プロの予定なので枠は外す
    sql`
      SELECT to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date,
             to_char(start_time, 'HH24:MI') AS start_time, to_char(end_time, 'HH24:MI') AS end_time
      FROM pro_event
      WHERE pro_id = ${proId} AND schedule_type <> 'loop' AND start_time IS NOT NULL
        AND end_date >= ${wideFrom}::date AND start_date <= ${wideTo}::date`,
    // 枠の申込（数だけ。誰かは読まない）
    sql`
      SELECT event_id,
             to_char(slot_start AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD') AS d,
             to_char(slot_start AT TIME ZONE 'Asia/Tokyo', 'HH24:MI') AS s,
             to_char(slot_end AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD') AS ed,
             to_char(slot_end AT TIME ZONE 'Asia/Tokyo', 'HH24:MI') AS e,
             count(*) FILTER (WHERE status = 'accepted')::int AS n,
             count(*)::int AS total
      FROM pro_application
      WHERE pro_id = ${proId} AND slot_start IS NOT NULL
        AND slot_start >= ${slotTimestamp(wideFrom, "00:00")}::timestamptz
        AND slot_start < ${slotTimestamp(addDays(wideTo, 1), "00:00")}::timestamptz
      GROUP BY event_id, slot_start, slot_end`,
  ]);

  const daysOff = new Set(offRows.map((r) => String(r.day)));

  // 重なりの材料: [始まり, 終わり) の分。key は同じ枠の相乗りを見分けるため
  type Busy = { s: number; e: number; key?: string };
  const busy: Busy[] = [];
  for (const r of timedRows) {
    const st = String(r.start_time);
    // 終わりの時刻がないイベントは、始まりの時刻だけをふさぐ
    const en = r.end_time ? String(r.end_time) : null;
    for (let d = String(r.start_date), guard = 0; d <= String(r.end_date) && guard < 400; d = addDays(d, 1), guard++) {
      if (d < wideFrom || d > wideTo) continue;
      const s = toMin(d, st);
      busy.push({ s, e: en && en > st ? toMin(d, en) : s + 1 });
    }
  }
  const counts = new Map<string, { n: number; total: number }>();
  for (const r of bookedRows) {
    const key = `${r.event_id}|${r.d}T${r.s}`;
    counts.set(key, { n: Number(r.n), total: Number(r.total) });
    if (Number(r.n) > 0) busy.push({ s: toMin(String(r.d), String(r.s)), e: toMin(String(r.ed), String(r.e)), key });
  }

  for (const loop of loops) {
    const lastShown = addDays(today, loop.rule.showDays - 1);
    const buf = loop.rule.bufferMinutes ?? 0;
    const slots: SlotDetail[] = [];
    // 休みの日も含めて並べ、印を付ける（公開側で外す）
    for (const slot of expandLoop(loop.rule, loop.startDate, loop.endDate, from, to)) {
      const s = toMin(slot.date, slot.start);
      const e = toMin(slot.date, slot.end);
      const key = `${loop.id}|${slot.date}T${slot.start}`;
      const c = counts.get(key) ?? { n: 0, total: 0 };
      slots.push({
        ...slot,
        booked: c.n,
        total: c.total,
        blocked: busy.some((b) => b.key !== key && b.s < e + buf && b.e > s - buf),
        closed: s - loop.rule.deadlineHours * 60 <= now,
        later: slot.date > lastShown,
        dayOff: daysOff.has(slot.date),
      });
    }
    out.set(loop.id, slots);
  }
  return out;
}

/** 公開ページに出す枠。締め切り後・休みの日・まだ先の枠は出さない。重なっている枠は残り 0 */
export async function loopAvailability(proId: number, loops: LoopEventInput[], from: string, to: string): Promise<Map<number, OpenSlot[]>> {
  const today = todayJst();
  const details = await loopSlotDetails(proId, loops, from > today ? from : today, to);
  const out = new Map<number, OpenSlot[]>();
  for (const loop of loops) {
    out.set(
      loop.id,
      (details.get(loop.id) ?? [])
        .filter((x) => !x.closed && !x.later && !x.dayOff)
        .map((x) => ({ date: x.date, start: x.start, end: x.end, remaining: x.blocked ? 0 : Math.max(loop.capacity - x.booked, 0) })),
    );
  }
  return out;
}

/**
 * 枠の申込を1件保存する（公開ページ・プロの手入力の両方）。
 * プロ単位のロックの中で、枠の人数・同じメールの二重申込・ほかの枠の予約との重なりを確かめ直す。
 * 保存できたら id、できなければ null。
 */
export async function insertSlotApplication(a: {
  proId: number;
  eventId: number;
  slotStart: string;
  slotEnd: string;
  buffer: number;
  name: string;
  email: string | null;
  phone: string | null;
  answers: Record<string, string>;
  memo?: string | null;
  source: "web" | "manual" | "line";
  /** LINE で受けたときの LINE のユーザー ID（同じ人の二重の申込を断るのにも使う） */
  lineUserId?: string | null;
  ipHash?: string | null;
  /** 公開ページからは、受付中（is_open）のものだけ */
  openOnly: boolean;
}): Promise<string | null> {
  const sql = db();
  const [, inserted] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(${a.proId})`,
    sql`
      INSERT INTO pro_application (pro_id, event_id, slot_start, slot_end, name, email, phone, answers, memo, source, line_user_id, ip_hash)
      SELECT ${a.proId}, e.id, ${a.slotStart}::timestamptz, ${a.slotEnd}::timestamptz, ${a.name}, ${a.email}, ${a.phone},
             ${JSON.stringify(a.answers)}::jsonb, ${a.memo ?? null}, ${a.source}, ${a.lineUserId ?? null}, ${a.ipHash ?? null}
      FROM pro_event e
      WHERE e.id = ${a.eventId} AND e.pro_id = ${a.proId} AND e.schedule_type = 'loop' AND (${!a.openOnly} OR e.is_open)
        -- 枠の人数より少ない
        AND (SELECT count(*) FROM pro_application x
             WHERE x.event_id = e.id AND x.slot_start = ${a.slotStart}::timestamptz AND x.status = 'accepted') < COALESCE(e.capacity, 1)
        -- 同じプロのほかの枠の確定した予約と、前後の空き時間を含めて重ならない（同じ枠の相乗りは数えない）
        AND NOT EXISTS (SELECT 1 FROM pro_application x
             WHERE x.pro_id = ${a.proId} AND x.status = 'accepted' AND x.slot_start IS NOT NULL
               AND NOT (x.event_id = e.id AND x.slot_start = ${a.slotStart}::timestamptz)
               AND x.slot_start < ${a.slotEnd}::timestamptz + make_interval(mins => ${a.buffer})
               AND x.slot_end > ${a.slotStart}::timestamptz - make_interval(mins => ${a.buffer}))
        AND (${a.email}::text IS NULL OR NOT EXISTS (SELECT 1 FROM pro_application x
             WHERE x.event_id = e.id AND x.slot_start = ${a.slotStart}::timestamptz AND x.status = 'accepted' AND x.email = ${a.email}))
        AND (${a.lineUserId ?? null}::text IS NULL OR NOT EXISTS (SELECT 1 FROM pro_application x
             WHERE x.event_id = e.id AND x.slot_start = ${a.slotStart}::timestamptz AND x.status = 'accepted' AND x.line_user_id = ${a.lineUserId ?? null}))
      RETURNING id`,
  ]);
  return inserted.length > 0 ? String(inserted[0].id) : null;
}

