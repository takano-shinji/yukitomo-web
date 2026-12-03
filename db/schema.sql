-- プロ機能のデータベース（Neon / Postgres）。
-- 何度流しても同じ結果になるように書く（IF NOT EXISTS）。列を足すときは下に ALTER TABLE ... ADD COLUMN IF NOT EXISTS を足していく。
-- 申込者の個人情報はここに持たない。申込はプロ本人の受け取り口（Google スプレッドシート）にだけ入る。

-- プロ。運営が手で登録する（google_email でログインした人だけ管理画面に入れる）
CREATE TABLE IF NOT EXISTS pro_account (
  id                     serial PRIMARY KEY,
  google_email           text NOT NULL UNIQUE,          -- ログインに使う Google アカウントのメール（小文字）
  display_name           text NOT NULL,                 -- 公開ページに出す名前
  thumbnail_url          text,
  instagram_url          text,
  facebook_url           text,
  twitter_url            text,
  youtube_url            text,
  tiktok_url             text,
  receiver_url           text,                          -- 受け取り口（Apps Script の …/exec）
  activity_area          text,
  career                 text,
  greeting               text,
  video_url              text,
  line_url               text,
  faq                    jsonb NOT NULL DEFAULT '[]',   -- [{"q":"…","a":"…"}]
  default_reply_template text,
  is_active              boolean NOT NULL DEFAULT true, -- false にするとログインも公開ページも止まる
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now()
);

-- レッスンメニュー（論理削除）
CREATE TABLE IF NOT EXISTS pro_lesson (
  id             serial PRIMARY KEY,
  pro_id         integer NOT NULL REFERENCES pro_account(id),
  title          text NOT NULL,
  lesson_type    text,
  description    text,
  place          text,
  time_text      text,
  target         text,
  price_text     text,
  sort           integer NOT NULL DEFAULT 0,
  color          text,
  reply_template text,
  deleted        boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pro_lesson_pro_idx ON pro_lesson (pro_id, deleted, sort);

-- イベント（日程）。削除は物理削除
CREATE TABLE IF NOT EXISTS pro_event (
  id                 serial PRIMARY KEY,
  pro_id             integer NOT NULL REFERENCES pro_account(id),
  event_name         text NOT NULL,
  start_date         date NOT NULL,
  end_date           date NOT NULL,
  ski_area_id        integer,                           -- lib/pro/skiAreas.json の id
  free_ski_area_name text,
  contact_address    text,
  is_open            boolean NOT NULL DEFAULT true,     -- false は下書き（公開ページに出ない）
  comment            text,
  capacity           integer,                           -- NULL は定員なし
  lesson_id          integer REFERENCES pro_lesson(id) ON DELETE SET NULL,
  apply_fields       jsonb NOT NULL DEFAULT '[]',       -- [{"label":"お名前","required":true}]
  payment_type       smallint NOT NULL DEFAULT 0,       -- 0:記載なし 1:現地払い 2:事前払い
  payment_note       text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS pro_event_pro_date_idx ON pro_event (pro_id, start_date);

-- 2026-12-03 物販（形式が「物販」のメニュー）。支払い方法と決済リンク
ALTER TABLE pro_lesson ADD COLUMN IF NOT EXISTS payment_method text;  -- 'link': 支払いリンク
ALTER TABLE pro_lesson ADD COLUMN IF NOT EXISTS payment_url text;     -- 決済ページの URL（https のみ）

-- 2026-12-03 画像・動画・特長・セット内容・売り切れ
ALTER TABLE pro_lesson ADD COLUMN IF NOT EXISTS images jsonb NOT NULL DEFAULT '[]';    -- 画像の URL（Vercel Blob、pros/<pro_id>/ の下だけ）
ALTER TABLE pro_lesson ADD COLUMN IF NOT EXISTS video_url text;                         -- YouTube の URL
ALTER TABLE pro_lesson ADD COLUMN IF NOT EXISTS features jsonb NOT NULL DEFAULT '[]';  -- 物販だけ: 特長（文字列の配列）
ALTER TABLE pro_lesson ADD COLUMN IF NOT EXISTS includes jsonb NOT NULL DEFAULT '[]';  -- 物販だけ: セット内容（文字列の配列）
ALTER TABLE pro_lesson ADD COLUMN IF NOT EXISTS sold_out boolean NOT NULL DEFAULT false; -- 物販だけ: 売り切れ
