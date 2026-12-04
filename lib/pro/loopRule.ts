/**
 * ループ設定（くり返しの受付枠）のルールと、ルールから枠を作る計算。
 * ブラウザ（入力中の見本）とサーバー（公開・予約）の両方で同じものを使う。データベースには触らない。
 *
 * 日付は "YYYY-MM-DD"、時刻は "HH:MM"。どちらも日本時間のまま文字列で扱う（タイムゾーンの変換をしない）。
 */

export type LoopFreq = "weekly" | "biweekly" | "monthly_nth";
export type LoopTime = { start: string; end: string };

export type LoopRule = {
  freq: LoopFreq;
  /** 0=日 … 6=土 */
  weekdays: number[];
  /** 毎月の第N週のときだけ。1〜5、-1 は最終 */
  nthWeeks: number[];
  /** 受け付ける時間帯（複数可） */
  times: LoopTime[];
  /** 1枠の長さ（分） */
  slotMinutes: number;
  /** 今日から何日先までの枠を出すか */
  showDays: number;
  /** 開始の何時間前まで受け付けるか */
  deadlineHours: number;
  /** 枠と枠・ほかの予定とのあいだに空ける時間（分） */
  bufferMinutes: number;
};

export type LoopSlot = { date: string; start: string; end: string };

/** 期間の終わりなし（end_date に入れる値） */
export const NO_END_DATE = "2099-12-31";

export const LOOP_DEFAULTS: LoopRule = {
  freq: "weekly",
  weekdays: [],
  nthWeeks: [],
  times: [{ start: "09:00", end: "12:00" }],
  slotMinutes: 60,
  showDays: 60,
  deadlineHours: 24,
  bufferMinutes: 0,
};

export const LOOP_LIMITS = {
  maxTimes: 5,
  minSlot: 10,
  maxSlot: 480,
  maxShowDays: 365,
  maxDeadlineHours: 168,
  maxBuffer: 180,
  /** 1日に作れる枠の数 */
  maxSlotsPerDay: 48,
};

export const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"];
export const FREQ_LABELS: Record<LoopFreq, string> = { weekly: "毎週", biweekly: "隔週", monthly_nth: "毎月の第N週" };

const HHMM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

function minutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}
function hhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}
function intIn(v: unknown, min: number, max: number): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;
}

/**
 * 受け取ったルールを確かめて整える。おかしいときは、どの項目かを文字列で返す。
 * （サーバーではこれを通ったものだけ保存する）
 */
export function parseLoopRule(v: unknown): LoopRule | { field: string } {
  if (!v || typeof v !== "object" || Array.isArray(v)) return { field: "loopRule" };
  const b = v as Record<string, unknown>;
  const freq = b.freq;
  if (freq !== "weekly" && freq !== "biweekly" && freq !== "monthly_nth") return { field: "loopFreq" };

  if (!Array.isArray(b.weekdays) || b.weekdays.length === 0) return { field: "loopWeekdays" };
  const weekdays = [...new Set(b.weekdays)];
  if (weekdays.some((d) => intIn(d, 0, 6) == null)) return { field: "loopWeekdays" };

  let nthWeeks: number[] = [];
  if (freq === "monthly_nth") {
    if (!Array.isArray(b.nthWeeks) || b.nthWeeks.length === 0) return { field: "loopNthWeeks" };
    nthWeeks = [...new Set(b.nthWeeks)] as number[];
    if (nthWeeks.some((n) => n !== -1 && intIn(n, 1, 5) == null)) return { field: "loopNthWeeks" };
  }

  const slotMinutes = intIn(b.slotMinutes, LOOP_LIMITS.minSlot, LOOP_LIMITS.maxSlot);
  if (slotMinutes == null || slotMinutes % 5 !== 0) return { field: "loopSlotMinutes" };
  const bufferMinutes = intIn(b.bufferMinutes ?? 0, 0, LOOP_LIMITS.maxBuffer);
  if (bufferMinutes == null || bufferMinutes % 5 !== 0) return { field: "loopBufferMinutes" };

  if (!Array.isArray(b.times) || b.times.length === 0 || b.times.length > LOOP_LIMITS.maxTimes) return { field: "loopTimes" };
  const times: LoopTime[] = [];
  for (const t of b.times) {
    const start = t && typeof t === "object" ? (t as Record<string, unknown>).start : null;
    const end = t && typeof t === "object" ? (t as Record<string, unknown>).end : null;
    if (typeof start !== "string" || typeof end !== "string" || !HHMM.test(start) || !HHMM.test(end)) return { field: "loopTimes" };
    // 1枠も取れない時間帯はおかしい
    if (minutes(end) - minutes(start) < slotMinutes) return { field: "loopTimes" };
    times.push({ start, end });
  }
  times.sort((a, c) => a.start.localeCompare(c.start));
  // 時間帯どうしが重なっていないか
  for (let i = 1; i < times.length; i++) {
    if (minutes(times[i].start) < minutes(times[i - 1].end)) return { field: "loopTimes" };
  }

  const showDays = intIn(b.showDays, 1, LOOP_LIMITS.maxShowDays);
  if (showDays == null) return { field: "loopShowDays" };
  const deadlineHours = intIn(b.deadlineHours ?? 0, 0, LOOP_LIMITS.maxDeadlineHours);
  if (deadlineHours == null) return { field: "loopDeadlineHours" };

  const rule: LoopRule = {
    freq,
    weekdays: (weekdays as number[]).sort(),
    nthWeeks: nthWeeks.sort((a, c) => (a === -1 ? 9 : a) - (c === -1 ? 9 : c)),
    times,
    slotMinutes,
    showDays,
    deadlineHours,
    bufferMinutes,
  };
  if (slotTimes(rule).length > LOOP_LIMITS.maxSlotsPerDay) return { field: "loopTimes" };
  return rule;
}

/** 1日の中の枠（時間帯を1枠の長さで区切る。枠のあいだに空き時間を入れる） */
export function slotTimes(rule: Pick<LoopRule, "times" | "slotMinutes" | "bufferMinutes">): LoopTime[] {
  const out: LoopTime[] = [];
  for (const t of rule.times) {
    const end = minutes(t.end);
    for (let m = minutes(t.start); m + rule.slotMinutes <= end; m += rule.slotMinutes + rule.bufferMinutes) {
      out.push({ start: hhmm(m), end: hhmm(m + rule.slotMinutes) });
      if (out.length > LOOP_LIMITS.maxSlotsPerDay) return out;
    }
  }
  return out;
}

function parts(ymd: string): { y: number; m: number; d: number } {
  const [y, m, d] = ymd.split("-").map(Number);
  return { y, m, d };
}
function weekday(ymd: string): number {
  const { y, m, d } = parts(ymd);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
export function addDays(ymd: string, days: number): string {
  const { y, m, d } = parts(ymd);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
/** その日を含む週の日曜日からの通し日数（隔週の判定用） */
function weekIndex(ymd: string): number {
  const { y, m, d } = parts(ymd);
  const days = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  // 1970-01-01 は木曜日。日曜日始まりの週にそろえる
  return Math.floor((days + 4) / 7);
}

/** その日がルールに当てはまる曜日・週か（期間・休みの日は見ない） */
export function ruleMatchesDate(rule: Pick<LoopRule, "freq" | "weekdays" | "nthWeeks">, from: string, date: string): boolean {
  if (!rule.weekdays.includes(weekday(date))) return false;
  if (rule.freq === "biweekly") return (weekIndex(date) - weekIndex(from)) % 2 === 0;
  if (rule.freq === "monthly_nth") {
    const { y, m, d } = parts(date);
    const nth = Math.ceil(d / 7);
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const isLast = d + 7 > daysInMonth;
    return rule.nthWeeks.includes(nth) || (isLast && rule.nthWeeks.includes(-1));
  }
  return true;
}

/**
 * ルールから、rangeFrom〜rangeTo（両端を含む）の枠を作る。
 * from〜until はルールの期間。daysOff は休みの日。
 */
export function expandLoop(
  rule: LoopRule,
  from: string,
  until: string,
  rangeFrom: string,
  rangeTo: string,
  daysOff: ReadonlySet<string> = new Set(),
): LoopSlot[] {
  const start = rangeFrom > from ? rangeFrom : from;
  const end = rangeTo < until ? rangeTo : until;
  const times = slotTimes(rule);
  const out: LoopSlot[] = [];
  for (let day = start, guard = 0; day <= end && guard < 400; day = addDays(day, 1), guard++) {
    if (daysOff.has(day) || !ruleMatchesDate(rule, from, day)) continue;
    for (const t of times) out.push({ date: day, start: t.start, end: t.end });
  }
  return out;
}

/** 一覧などに出す、ルールの短い説明（例: 毎週 土・日 9:00〜12:00 を60分ずつ（間15分）） */
export function loopSummary(rule: LoopRule): string {
  const t = (v: string) => v.replace(/^0(\d)/, "$1");
  const days = rule.weekdays.map((d) => WEEKDAY_LABELS[d]).join("・");
  const nth =
    rule.freq === "monthly_nth"
      ? `毎月 ${rule.nthWeeks.map((n) => (n === -1 ? "最終" : `第${n}`)).join("・")} `
      : `${FREQ_LABELS[rule.freq]} `;
  const times = rule.times.map((x) => `${t(x.start)}〜${t(x.end)}`).join("、");
  return `${nth}${days} ${times} を${rule.slotMinutes}分ずつ${rule.bufferMinutes > 0 ? `（間${rule.bufferMinutes}分）` : ""}`;
}
