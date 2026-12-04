import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";
import { expandLoop, parseLoopRule, type LoopRule } from "./loopRule";
import { insertSlotApplication, loopAvailability, slotTimestamp } from "./loopSlots";
import { lineApplyLiffId, verifyLiffIdToken } from "./lineLogin";
import { customFields, EMAIL_LABEL, MAX_ANSWER_LEN, NAME_LABEL, PHONE_LABEL, type ApplyField, type ProApplication } from "./shared";

/**
 * 申込（申込者の個人情報）の処理。
 * - 公開ページからの申込（ログイン不要）: applyToEvent
 *   公式 LINE をつないで LIFF も貼ってあるプロは、LINE の中の申し込みページからだけ受ける（ID トークンで本人を確かめ、LINE のユーザー ID を残す）
 * - 管理画面の申込者管理（ログイン中のプロ）: runApplicationAction
 *
 * 守ること:
 * - 定員・締め切りはブラウザから来た値を信じず、毎回 DB から読む
 * - 定員の判断と保存は、プロごとのロック（pg_advisory_xact_lock）の中で1つのトランザクションにする
 * - 申込の中身（名前・連絡先・回答）はログに出さない
 * - 管理画面の処理は、必ず「そのプロのイベント・申込か」を確かめる
 */

type Body = Record<string, unknown>;
export type AppResult = { status: number; data: unknown };

const MAX_NAME_LEN = 100;
const MAX_EMAIL_LEN = 254;
const MAX_MEMO_LEN = 1000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[0-9+\-() ]{6,20}$/;
/** 同じ IP から10分に何件まで申し込めるか（いたずらで枠を埋められないように） */
const RATE_LIMIT = 10;
const RATE_WINDOW_MIN = 10;

function str(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t;
}
function positiveInt(v: unknown): number | null {
  const s = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : "";
  if (!/^[0-9]{1,15}$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && Number.isSafeInteger(n) ? n : null;
}
function todayJst(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
/** 全角の数字・記号を半角に（電話番号用） */
function toHalfWidth(v: string): string {
  return v.replace(/[０-９＋－（）]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[ー−‐]/g, "-");
}
function asFields(v: unknown): ApplyField[] {
  return Array.isArray(v)
    ? v.filter((f) => f && typeof f.label === "string").map((f) => ({ label: String(f.label).trim(), required: Boolean(f.required) }))
    : [];
}
/** IP はそのまま持たず、秘密の値を混ぜたハッシュにする（回数制限にだけ使う） */
function ipHash(ip: string): string | null {
  if (!ip) return null;
  return createHash("sha256").update(`${process.env.AUTH_SECRET ?? ""}:${ip}`).digest("hex").slice(0, 32);
}

type Parsed = { name: string; email: string | null; phone: string | null; answers: Record<string, string> };

/**
 * 申込の中身を確かめる。fields はイベントの「申込で聞く項目」。
 * - web: メールは必須、必須の項目も確かめる
 * - line: メールは聞かない（LINE でつながる）。電話番号は必須、必須の項目も確かめる
 * - manual: プロが手で足すときは、どれも任意
 */
type ApplyMode = "web" | "line" | "manual";
function parseApplicant(b: Body, fields: ApplyField[], mode: ApplyMode): Parsed | { error: string; field: string } {
  const requireEmail = mode === "web";
  const checkRequired = mode !== "manual";
  const name = str(b.name);
  if (!name) return { error: "missing", field: NAME_LABEL };
  if (name.length > MAX_NAME_LEN) return { error: "too_long", field: NAME_LABEL };

  const email = mode === "line" ? null : str(b.email);
  if (!email && requireEmail) return { error: "missing", field: EMAIL_LABEL };
  if (email && (email.length > MAX_EMAIL_LEN || !EMAIL.test(email))) return { error: "email", field: EMAIL_LABEL };

  const custom = customFields(fields);
  const phoneField = custom.find((f) => f.label === PHONE_LABEL);
  let phone: string | null = null;
  const rawPhone = str(b.phone);
  if (rawPhone) {
    phone = toHalfWidth(rawPhone);
    if (!PHONE.test(phone)) return { error: "phone", field: PHONE_LABEL };
  } else if (mode === "line" || (phoneField?.required && checkRequired)) {
    return { error: "missing", field: PHONE_LABEL };
  }

  // プロが作った項目だけを受け取る（知らない項目は捨てる）
  const inAnswers = b.answers && typeof b.answers === "object" && !Array.isArray(b.answers) ? (b.answers as Body) : {};
  const answers: Record<string, string> = {};
  for (const f of custom) {
    if (f.label === PHONE_LABEL) continue;
    const v = str(inAnswers[f.label]);
    if (!v) {
      if (f.required && checkRequired) return { error: "missing", field: f.label };
      continue;
    }
    if (v.length > MAX_ANSWER_LEN) return { error: "too_long", field: f.label };
    answers[f.label] = v;
  }
  return { name, email: email?.toLowerCase() ?? null, phone, answers };
}

// ---------------------------------------------------------------------------
// 公開ページからの申込
// ---------------------------------------------------------------------------

const fail = (status: number, error: string, field?: string): AppResult => ({ status, data: { ok: false, error, ...(field ? { field } : {}) } });

export async function applyToEvent(proIdText: string, body: Body | null, ip: string): Promise<AppResult> {
  const proId = positiveInt(proIdText);
  if (proId == null || !body || typeof body !== "object") return fail(400, "invalid");
  // 人には見えない欄に何か入っていたら機械の送信。保存せず、成功したように見せる
  if (str(body.website)) return { status: 200, data: { ok: true } };

  const eventId = positiveInt(body.eventId);
  if (eventId == null) return fail(400, "invalid");
  const sql = db();
  const today = todayJst();
  const events = await sql`
    SELECT e.id, e.apply_fields, e.place_type, e.meet_url, e.schedule_type, e.loop_rule, e.capacity,
           to_char(e.start_date, 'YYYY-MM-DD') AS start_date, to_char(e.end_date, 'YYYY-MM-DD') AS end_date
    FROM pro_event e JOIN pro_account p ON p.id = e.pro_id AND p.is_active
    WHERE e.id = ${eventId} AND e.pro_id = ${proId} AND e.is_open AND e.end_date >= ${today}::date`;
  if (events.length === 0) return fail(400, "closed");
  const ev = events[0];
  const isLoop = ev.schedule_type === "loop";

  // ループ設定は、どの枠か（日にちと開始の時刻）が要る。枠がルール上あって、締め切り前で、空いているかをここで確かめる
  let slot: { start: string; end: string; buffer: number } | null = null;
  if (isLoop) {
    const slotDate = typeof body.slotDate === "string" ? body.slotDate : "";
    const slotStart = typeof body.slotStart === "string" ? body.slotStart : "";
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(slotDate) || !/^[0-9]{2}:[0-9]{2}$/.test(slotStart)) return fail(400, "invalid");
    const rule = parseLoopRule(ev.loop_rule);
    if ("field" in rule) return fail(400, "closed");
    const capacity = Number(ev.capacity ?? 1);
    const found = (
      await loopAvailability(proId, [{ id: eventId, startDate: String(ev.start_date), endDate: String(ev.end_date), capacity, rule }], slotDate, slotDate)
    )
      .get(eventId)
      ?.find((x) => x.start === slotStart);
    if (!found) return fail(400, "closed");
    if (found.remaining === 0) return fail(409, "full");
    slot = { start: slotTimestamp(slotDate, found.start), end: slotTimestamp(slotDate, found.end), buffer: rule.bufferMinutes };
  }

  // LINE で受けるプロは、LINE の中の申し込みページからだけ（ID トークンで本人を確かめる）
  const liffId = await lineApplyLiffId(proId);
  let lineUserId: string | null = null;
  if (liffId) {
    if (body.idToken === undefined) return fail(400, "lineRequired");
    const who = await verifyLiffIdToken(body.idToken, liffId);
    if (who === "unavailable") return fail(503, "busy");
    if (who === "invalid") return fail(401, "lineAuth");
    lineUserId = who.userId;
  } else if (body.idToken !== undefined) {
    return fail(400, "invalid");
  }

  const p = parseApplicant(body, asFields(ev.apply_fields), lineUserId ? "line" : "web");
  if ("error" in p) return fail(400, p.error, p.field);

  const hash = ipHash(ip);
  if (hash) {
    const recent = await sql`
      SELECT count(*)::int AS n FROM pro_application
      WHERE ip_hash = ${hash} AND created_at > now() - make_interval(mins => ${RATE_WINDOW_MIN})`;
    if (recent[0].n >= RATE_LIMIT) return fail(429, "busy");
  }

  // ロックの中で、締め切り・定員・同じメールの重なり（ループ設定はほかの予約との時間の重なりも）をもう一度確かめてから保存する
  let insertedOk: boolean;
  if (slot) {
    insertedOk =
      (await insertSlotApplication({
        proId,
        eventId,
        slotStart: slot.start,
        slotEnd: slot.end,
        buffer: slot.buffer,
        name: p.name,
        email: p.email,
        phone: p.phone,
        answers: p.answers,
        source: lineUserId ? "line" : "web",
        lineUserId,
        ipHash: hash,
        openOnly: true,
      })) != null;
  } else {
    const [, inserted] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(${proId})`,
      sql`
        INSERT INTO pro_application (pro_id, event_id, name, email, phone, answers, source, line_user_id, ip_hash)
        SELECT ${proId}, e.id, ${p.name}, ${p.email}, ${p.phone}, ${JSON.stringify(p.answers)}::jsonb, ${lineUserId ? "line" : "web"}, ${lineUserId}, ${hash}
        FROM pro_event e
        WHERE e.id = ${eventId} AND e.pro_id = ${proId} AND e.is_open AND e.end_date >= ${today}::date AND e.schedule_type <> 'loop'
          AND (e.capacity IS NULL OR (SELECT count(*) FROM pro_application a WHERE a.event_id = e.id AND a.status = 'accepted') < e.capacity)
          -- 同じ人の二重の申込を断る（LINE なら LINE のユーザー ID、WEB ならメール）
          AND NOT EXISTS (SELECT 1 FROM pro_application a WHERE a.event_id = e.id AND a.status = 'accepted'
                          AND (a.email = ${p.email} OR a.line_user_id = ${lineUserId}))
        RETURNING id`,
    ]);
    insertedOk = inserted.length > 0;
  }
  if (insertedOk) {
    // オンラインの1回きりのイベントなら、受け付けた人にだけ会議の URL を返す（完了画面に出す）。
    // ループ設定は枠ごとに別の URL を、支払いの確認後に送る決まりなので、共通の URL は返さない
    const meetUrl = !isLoop && ev.place_type === "online" && ev.meet_url ? String(ev.meet_url) : undefined;
    return { status: 200, data: { ok: true, ...(meetUrl ? { meetUrl } : {}) } };
  }

  // 保存できなかった理由を調べて返す
  if (slot) {
    const rows = await sql`
      SELECT count(*) FILTER (WHERE a.email = ${p.email} OR a.line_user_id = ${lineUserId})::int AS mine, count(*)::int AS n, max(e.capacity) AS capacity
      FROM pro_event e LEFT JOIN pro_application a ON a.event_id = e.id AND a.slot_start = ${slot.start}::timestamptz AND a.status = 'accepted'
      WHERE e.id = ${eventId}`;
    if (rows[0].mine > 0) return fail(409, "already");
    if (rows[0].n >= Number(rows[0].capacity ?? 1)) return fail(409, "full");
    return fail(409, "taken");
  }
  const dup = await sql`
    SELECT 1 FROM pro_application WHERE event_id = ${eventId} AND status = 'accepted' AND (email = ${p.email} OR line_user_id = ${lineUserId})`;
  if (dup.length > 0) return fail(409, "already");
  return fail(409, "full");
}

// ---------------------------------------------------------------------------
// 管理画面の申込者管理
// ---------------------------------------------------------------------------

export const APPLICATION_ACTIONS = {
  getApplicationList: "GET",
  updApplication: "POST",
  addApplication: "POST",
  delApplication: "POST",
} as const;
export type ApplicationAction = keyof typeof APPLICATION_ACTIONS;

const ok = (data: unknown): AppResult => ({ status: 200, data });
const inputError = (field: string): AppResult => ({ status: 400, data: { errorCode: "invalidInput", field } });
const error = (errorCode: string, status = 400): AppResult => ({ status, data: { errorCode } });

function toApplication(r: Record<string, unknown>): ProApplication {
  const answers = r.answers && typeof r.answers === "object" ? (r.answers as Record<string, unknown>) : {};
  return {
    id: String(r.id),
    name: (r.name as string) ?? "",
    email: (r.email as string) ?? "",
    phone: (r.phone as string) ?? "",
    answers: Object.fromEntries(Object.entries(answers).filter(([, v]) => typeof v === "string")) as Record<string, string>,
    status: r.status === "canceled" ? "canceled" : "accepted",
    attendance: r.attendance === "came" || r.attendance === "absent" ? r.attendance : "",
    memo: (r.memo as string) ?? "",
    source: r.source === "manual" ? "manual" : "web",
    createdAt: String(r.created_at),
    purged: r.purged_at != null,
    slotDate: (r.slot_date as string) ?? undefined,
    slotStart: (r.slot_start_hm as string) ?? undefined,
    slotEnd: (r.slot_end_hm as string) ?? undefined,
    paidAt: (r.paid_at as string) ?? undefined,
  };
}

/** 申込者の一覧。slot（"YYYY-MM-DDTHH:MM"）を渡すと、ループ設定のその枠の申込者だけ */
async function listFor(proId: number, eventId: number, slot?: string | null): Promise<ProApplication[]> {
  const slotTs = slot ? slotTimestamp(slot.slice(0, 10), slot.slice(11, 16)) : null;
  const rows = await db()`
    SELECT id, name, email, phone, answers, status, attendance, memo, source,
           to_char(created_at AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI') AS created_at, purged_at,
           to_char(slot_start AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD') AS slot_date,
           to_char(slot_start AT TIME ZONE 'Asia/Tokyo', 'HH24:MI') AS slot_start_hm,
           to_char(slot_end AT TIME ZONE 'Asia/Tokyo', 'HH24:MI') AS slot_end_hm,
           to_char(paid_at AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI') AS paid_at
    FROM pro_application
    WHERE pro_id = ${proId} AND event_id = ${eventId}
      AND (${slotTs}::timestamptz IS NULL OR slot_start = ${slotTs}::timestamptz)
    ORDER BY created_at, id`;
  return rows.map(toApplication);
}

/** "YYYY-MM-DDTHH:MM" の形か（枠の指定） */
const SLOT_KEY = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$/;
function slotKeyOf(v: unknown): string | null {
  return typeof v === "string" && SLOT_KEY.test(v) ? v : null;
}

type OwnEvent = {
  id: number;
  applyFields: ApplyField[];
  isLoop: boolean;
  rule: LoopRule | null;
  startDate: string;
  endDate: string;
};
async function ownEvent(proId: number, id: unknown): Promise<OwnEvent | null> {
  const eventId = positiveInt(id);
  if (eventId == null) return null;
  const rows = await db()`
    SELECT id, apply_fields, schedule_type, loop_rule,
           to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date
    FROM pro_event WHERE id = ${eventId} AND pro_id = ${proId}`;
  const r = rows[0];
  if (!r) return null;
  const isLoop = r.schedule_type === "loop";
  const parsed = isLoop ? parseLoopRule(r.loop_rule) : null;
  return {
    id: Number(r.id),
    applyFields: asFields(r.apply_fields),
    isLoop,
    rule: parsed && !("field" in parsed) ? parsed : null,
    startDate: String(r.start_date),
    endDate: String(r.end_date),
  };
}

export async function runApplicationAction(proId: number, action: ApplicationAction, query: URLSearchParams, body: Body | null): Promise<AppResult> {
  const sql = db();
  switch (action) {
    case "getApplicationList": {
      const ev = await ownEvent(proId, query.get("eventId"));
      if (!ev) return error("invalidScheduleId");
      // ループ設定は枠ごとに見る
      const slot = ev.isLoop ? slotKeyOf(query.get("slot")) : null;
      if (ev.isLoop && !slot) return inputError("slot");
      return ok({ applicationList: await listFor(proId, ev.id, slot) });
    }
    case "addApplication": {
      // プロが電話などで受けた申込を手で足す。定員には数える
      const ev = await ownEvent(proId, body?.eventId);
      if (!ev) return error("invalidScheduleId");
      const p = parseApplicant(body ?? {}, ev.applyFields, "manual");
      if ("error" in p) return inputError(p.field === NAME_LABEL ? "name" : p.field === EMAIL_LABEL ? "email" : p.field === PHONE_LABEL ? "phone" : "answers");
      const memo = str(body?.memo);
      if (memo && memo.length > MAX_MEMO_LEN) return inputError("memo");
      if (ev.isLoop) {
        // ループ設定: ルール上ある枠だけ。締め切り後・休みの日でも、プロの判断で足せる。人数と時間の重なりはロックの中で確かめる
        const slot = slotKeyOf(body?.slot);
        if (!slot || !ev.rule) return inputError("slot");
        const date = slot.slice(0, 10);
        const found = expandLoop(ev.rule, ev.startDate, ev.endDate, date, date).find((x) => x.start === slot.slice(11, 16));
        if (!found) return inputError("slot");
        const id = await insertSlotApplication({
          proId,
          eventId: ev.id,
          slotStart: slotTimestamp(date, found.start),
          slotEnd: slotTimestamp(date, found.end),
          buffer: ev.rule.bufferMinutes,
          name: p.name,
          email: p.email,
          phone: p.phone,
          answers: p.answers,
          memo,
          source: "manual",
          openOnly: false,
        });
        if (id == null) return error("slotUnavailable", 409);
        return ok({ applicationList: await listFor(proId, ev.id, slot) });
      }
      const [, inserted] = await sql.transaction([
        sql`SELECT pg_advisory_xact_lock(${proId})`,
        sql`
          INSERT INTO pro_application (pro_id, event_id, name, email, phone, answers, memo, source)
          SELECT ${proId}, e.id, ${p.name}, ${p.email}, ${p.phone}, ${JSON.stringify(p.answers)}::jsonb, ${memo}, 'manual'
          FROM pro_event e
          WHERE e.id = ${ev.id} AND e.pro_id = ${proId}
            AND (e.capacity IS NULL OR (SELECT count(*) FROM pro_application a WHERE a.event_id = e.id AND a.status = 'accepted') < e.capacity)
          RETURNING id`,
      ]);
      if (inserted.length === 0) return error("applicationFull", 409);
      return ok({ applicationList: await listFor(proId, ev.id) });
    }
    case "updApplication": {
      const id = positiveInt(body?.id);
      const rows =
        id == null
          ? []
          : await sql`
              SELECT a.id, a.event_id, a.status, a.slot_start::text AS slot_start, a.slot_end::text AS slot_end,
                     to_char(a.slot_start AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD"T"HH24:MI') AS slot_key, e.loop_rule
              FROM pro_application a JOIN pro_event e ON e.id = a.event_id
              WHERE a.id = ${id} AND a.pro_id = ${proId}`;
      if (rows.length === 0) return inputError("applicationId");
      const current = rows[0];
      const eventId = Number(current.event_id);
      const slotKey = (current.slot_key as string | null) ?? null;

      if (body?.paid !== undefined) {
        // 入金の確認（事前払い）。押した日時を残す。外すと空に戻す
        if (typeof body.paid !== "boolean") return inputError("paid");
        await sql`UPDATE pro_application SET paid_at = ${body.paid ? new Date().toISOString() : null}::timestamptz, updated_at = now() WHERE id = ${id} AND pro_id = ${proId}`;
      }

      if (body?.attendance !== undefined) {
        const a = body.attendance;
        if (a !== null && a !== "" && a !== "came" && a !== "absent") return inputError("attendance");
        await sql`UPDATE pro_application SET attendance = ${a === "" ? null : a}, updated_at = now() WHERE id = ${id} AND pro_id = ${proId}`;
      }
      if (body?.memo !== undefined) {
        if (body.memo !== null && typeof body.memo !== "string") return inputError("memo");
        const memo = str(body.memo);
        if (memo && memo.length > MAX_MEMO_LEN) return inputError("memo");
        await sql`UPDATE pro_application SET memo = ${memo}, updated_at = now() WHERE id = ${id} AND pro_id = ${proId}`;
      }
      if (body?.status !== undefined) {
        const s = body.status;
        if (s !== "accepted" && s !== "canceled") return inputError("status");
        if (s === "canceled") {
          await sql`UPDATE pro_application SET status = 'canceled', updated_at = now() WHERE id = ${id} AND pro_id = ${proId}`;
        } else if (current.status === "canceled" && current.slot_start) {
          // ループ設定の枠: その枠の人数と、ほかの枠の予約との重なりを確かめる
          const parsed = parseLoopRule(current.loop_rule);
          const buffer = "field" in parsed ? 0 : parsed.bufferMinutes;
          const start = String(current.slot_start);
          const end = String(current.slot_end);
          const [, updated] = await sql.transaction([
            sql`SELECT pg_advisory_xact_lock(${proId})`,
            sql`
              UPDATE pro_application SET status = 'accepted', updated_at = now()
              WHERE id = ${id} AND pro_id = ${proId} AND status = 'canceled' AND purged_at IS NULL
                AND EXISTS (
                  SELECT 1 FROM pro_event e WHERE e.id = ${eventId}
                    AND (SELECT count(*) FROM pro_application x
                         WHERE x.event_id = e.id AND x.slot_start = ${start}::timestamptz AND x.status = 'accepted') < COALESCE(e.capacity, 1)
                    AND NOT EXISTS (SELECT 1 FROM pro_application x
                         WHERE x.pro_id = ${proId} AND x.status = 'accepted' AND x.slot_start IS NOT NULL
                           AND NOT (x.event_id = e.id AND x.slot_start = ${start}::timestamptz)
                           AND x.slot_start < ${end}::timestamptz + make_interval(mins => ${buffer})
                           AND x.slot_end > ${start}::timestamptz - make_interval(mins => ${buffer})))
              RETURNING id`,
          ]);
          if (updated.length === 0) return error("slotUnavailable", 409);
        } else if (current.status === "canceled") {
          // キャンセルを受付に戻すときは、定員を超えないか確かめる
          const [, updated] = await sql.transaction([
            sql`SELECT pg_advisory_xact_lock(${proId})`,
            sql`
              UPDATE pro_application SET status = 'accepted', updated_at = now()
              WHERE id = ${id} AND pro_id = ${proId} AND status = 'canceled' AND purged_at IS NULL
                AND EXISTS (
                  SELECT 1 FROM pro_event e WHERE e.id = ${eventId}
                    AND (e.capacity IS NULL OR (SELECT count(*) FROM pro_application a WHERE a.event_id = e.id AND a.status = 'accepted') < e.capacity))
              RETURNING id`,
          ]);
          if (updated.length === 0) return error("applicationFull", 409);
        }
      }
      return ok({ applicationList: await listFor(proId, eventId, slotKey) });
    }
    case "delApplication": {
      const id = positiveInt(query.get("id"));
      const rows =
        id == null
          ? []
          : await sql`
              DELETE FROM pro_application WHERE id = ${id} AND pro_id = ${proId}
              RETURNING event_id, to_char(slot_start AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD"T"HH24:MI') AS slot_key`;
      if (rows.length === 0) return inputError("applicationId");
      return ok({ applicationList: await listFor(proId, Number(rows[0].event_id), (rows[0].slot_key as string | null) ?? null) });
    }
  }
}
