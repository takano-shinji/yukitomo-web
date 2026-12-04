-- プロ機能のデータベース（Neon / Postgres）。
-- 何度流しても同じ結果になるように書く（IF NOT EXISTS）。列を足すときは下に ALTER TABLE ... ADD COLUMN IF NOT EXISTS を足していく。
-- 2026-12-04 から申込者の情報もここに持つ（pro_application）。持つ項目は最小限にし、期限が来たら中身を消す。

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

-- 2026-12-04 サービスごとの公開・非公開（false は公開ページに出ない。複製したものは非公開で作る）
ALTER TABLE pro_lesson ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT true;

-- 2026-12-04 日程の選択（日時を決める / 複数選択 / ループ設定）。段階1は時間と複数選択
ALTER TABLE pro_event ADD COLUMN IF NOT EXISTS schedule_type text NOT NULL DEFAULT 'single'; -- 'single' 日時を決める / 'multi' 複数選択 / 'loop' ループ設定（段階2）
ALTER TABLE pro_event ADD COLUMN IF NOT EXISTS start_time time;                             -- 空なら終日
ALTER TABLE pro_event ADD COLUMN IF NOT EXISTS end_time time;
ALTER TABLE pro_event ADD COLUMN IF NOT EXISTS series_id uuid;                              -- 複数選択で一緒に作ったものに同じ値
CREATE INDEX IF NOT EXISTS pro_event_series_idx ON pro_event (pro_id, series_id);

-- 2026-12-04: 公開ページの一番上に出すトップ画像（横長）。顔写真は thumbnail_url を使う
ALTER TABLE pro_account ADD COLUMN IF NOT EXISTS hero_url text;

-- 2026-12-04 申込（申込者の個人情報）。見られるのはそのプロだけ。期限が来たら name などを消して purged_at を入れる（人数は残る）
CREATE TABLE IF NOT EXISTS pro_application (
  id          bigserial PRIMARY KEY,
  pro_id      integer NOT NULL REFERENCES pro_account(id),
  event_id    integer NOT NULL REFERENCES pro_event(id) ON DELETE CASCADE,
  slot_start  timestamptz,                             -- ループ設定の枠のときだけ（これから）
  slot_end    timestamptz,
  name        text NOT NULL,
  email       text,                                    -- WEB の申込では必須。プロが手で足したときは空でもよい
  phone       text,
  answers     jsonb NOT NULL DEFAULT '{}',             -- プロが作った項目への回答 {"レベル":"中級"}
  status      text NOT NULL DEFAULT 'accepted',        -- accepted 受付 / canceled キャンセル
  attendance  text,                                    -- null 未 / came 来た / absent 来なかった
  memo        text,                                    -- プロだけが見る
  source      text NOT NULL DEFAULT 'web',             -- web / manual（プロが手で足した）
  ip_hash     text,                                    -- 回数制限用（IP をそのまま持たない）
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  purged_at   timestamptz,
  CHECK (status IN ('accepted', 'canceled')),
  CHECK (attendance IS NULL OR attendance IN ('came', 'absent')),
  CHECK (source IN ('web', 'manual'))
);
CREATE INDEX IF NOT EXISTS pro_application_event_idx ON pro_application (pro_id, event_id, status);
CREATE INDEX IF NOT EXISTS pro_application_ip_idx ON pro_application (ip_hash, created_at);

-- 2026-12-04 ループ設定（毎週・隔週・第N週の受付枠）。ルールだけを持ち、枠はその場で計算する（lib/pro/loopRule.ts）。
-- schedule_type = 'loop' のとき: start_date = 期間の始まり、end_date = 期間の終わり（終わりなしは 2099-12-31）、start_time/end_time は使わない、capacity = 1枠の人数
ALTER TABLE pro_event ADD COLUMN IF NOT EXISTS loop_rule jsonb;

-- 2026-12-04 休みの日（その日はループ設定の枠を出さない）
CREATE TABLE IF NOT EXISTS pro_day_off (
  pro_id      integer NOT NULL REFERENCES pro_account(id),
  day         date NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (pro_id, day)
);

-- 2026-12-05: 公開ページの並び順（"lessons" "calendar" "products" の3つ）。空なら レッスン → カレンダー → 販売アイテム
ALTER TABLE pro_account ADD COLUMN IF NOT EXISTS section_order jsonb;

-- 2026-12-05: イベントの場所の種類。'ski'（スキー場）か 'online'（オンライン）。オンラインのときは ski_area_id を空にして meet_url を入れる
-- meet_url は申し込みが受け付けられた人と、そのプロにだけ見せる（公開ページ・カレンダーには出さない）
ALTER TABLE pro_event ADD COLUMN IF NOT EXISTS place_type text NOT NULL DEFAULT 'ski' CHECK (place_type IN ('ski', 'online'));
ALTER TABLE pro_event ADD COLUMN IF NOT EXISTS meet_url text;

-- 2026-12-05: オンラインの会議の URL の用意の仕方。'url'（プロが Meet・Zoom・Teams の URL を貼る）か 'auto'（雪ともが Google カレンダー経由で Meet を作る。カレンダー連携のあと）
-- meet_url には Meet だけでなく Zoom・Teams の URL も入る
ALTER TABLE pro_event ADD COLUMN IF NOT EXISTS meet_mode text NOT NULL DEFAULT 'url' CHECK (meet_mode IN ('auto', 'url'));

-- 2026-12-05 ループ設定の枠の予約。枠ごとの申込数と、ほかの枠との時間の重なりを速く調べるため
CREATE INDEX IF NOT EXISTS pro_application_slot_idx ON pro_application (pro_id, slot_start) WHERE slot_start IS NOT NULL AND status = 'accepted';

-- 2026-12-05 入金の確認（事前払い）。プロが申込者管理で「入金を確認した」を押した日時。押していなければ空
ALTER TABLE pro_application ADD COLUMN IF NOT EXISTS paid_at timestamptz;

-- 2026-12-05 レッスンの受け付け方。schedule スケジュールから申し込み / line 公式 LINE で問い合わせ / both 両方
ALTER TABLE pro_lesson ADD COLUMN IF NOT EXISTS accept_mode text NOT NULL DEFAULT 'schedule' CHECK (accept_mode IN ('schedule', 'line', 'both'));

-- 2026-12-05 note の URL（ほかの SNS と同じくページ情報でプロが入れる）
ALTER TABLE pro_account ADD COLUMN IF NOT EXISTS note_url text;
-- 2026-12-05 公式 LINE のリッチメニューの下の段に出す SNS（2つまで。例 ["instagram","note"]）
ALTER TABLE pro_account ADD COLUMN IF NOT EXISTS menu_sns jsonb NOT NULL DEFAULT '[]';

-- 2026-12-05 公式 LINE 連携（段階1: つなぐ）。鍵はアプリで暗号化してから入れる（lib/pro/secretBox.ts）
CREATE TABLE IF NOT EXISTS pro_line_channel (
  pro_id            integer PRIMARY KEY REFERENCES pro_account(id),
  webhook_key       text NOT NULL UNIQUE,            -- 受け口の URL に入れる、推測できない文字列
  bot_user_id       text NOT NULL,                   -- 公式 LINE の ID（Webhook の destination と同じ）
  bot_basic_id      text,                            -- @xxxx
  bot_name          text,
  channel_secret    text NOT NULL,                   -- 暗号化したチャネルシークレット（署名の確認に使う）
  access_token      text NOT NULL,                   -- 暗号化したチャネルアクセストークン
  connected_at      timestamptz NOT NULL DEFAULT now(),
  last_webhook_at   timestamptz                      -- 最後に受け口へ届いた日時（つながっているかの目安）
);

-- 2026-12-05 公式 LINE の友だち（連携してから友だち追加・ブロックした人）。名前は LINE の表示名だけ
CREATE TABLE IF NOT EXISTS pro_line_friend (
  pro_id        integer NOT NULL REFERENCES pro_account(id),
  line_user_id  text NOT NULL,
  display_name  text,
  followed_at   timestamptz,
  blocked_at    timestamptz,                         -- ブロック中なら日時、解除・追加し直しで空に戻す
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (pro_id, line_user_id)
);

-- 2026-12-04 公式 LINE のリッチメニュー。雪とも公式（雪ともが API で設定）か、オリジナル（LINE の管理画面で作ったもの）か
CREATE TABLE IF NOT EXISTS pro_line_rich_menu (
  pro_id        integer PRIMARY KEY REFERENCES pro_account(id),
  mode          text NOT NULL DEFAULT 'original' CHECK (mode IN ('yukitomo', 'original')),
  hidden        jsonb NOT NULL DEFAULT '[]',         -- 出さない項目（例 ["shop","question"]）
  rich_menu_id  text,                                -- 雪ともが LINE に作ったメニューの ID
  applied_hash  text,                                -- 最後に反映した中身の印（同じなら作り直さない）
  applied_at    timestamptz,                         -- 最後に LINE へ反映した日時
  last_error    text,                                -- 反映できなかったときの理由（errorCode）
  updated_at    timestamptz NOT NULL DEFAULT now()
);
-- 2026-12-04 「ご質問・ご相談」ボタンで、打つ欄に入れておくキーワード（NULL は「ご質問」）。返す文は自動メッセージで決める
ALTER TABLE pro_line_rich_menu ADD COLUMN IF NOT EXISTS question_keyword text;

-- 2026-12-04 公式 LINE の自動メッセージ（どれも返信の仕組みで送るので、送信数に数えない）
-- 初回のあいさつ（友だち追加・ブロック解除のとき）。行は管理画面を開いたときなどに作る（そのとき「ご質問」のキーワードも1件入れる）
CREATE TABLE IF NOT EXISTS pro_line_auto_message (
  pro_id            integer PRIMARY KEY REFERENCES pro_account(id),
  greeting_enabled  boolean NOT NULL DEFAULT false,
  greeting_text     text NOT NULL DEFAULT '',
  updated_at        timestamptz NOT NULL DEFAULT now()
);
-- キーワード自動メッセージ（上から順に見て、最初に合ったものを返す）
CREATE TABLE IF NOT EXISTS pro_line_keyword_reply (
  id          serial PRIMARY KEY,
  pro_id      integer NOT NULL REFERENCES pro_account(id),
  keyword     text NOT NULL,
  match       text NOT NULL DEFAULT 'prefix' CHECK (match IN ('prefix', 'contains')),  -- で始まる／を含む
  reply_text  text NOT NULL,
  enabled     boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pro_line_keyword_reply_pro ON pro_line_keyword_reply (pro_id, id);

-- 2026-12-04 LINE の中の申し込みページ（LIFF）。プロが自分の LINE ログインチャネルに作った LIFF の ID。
-- 公式 LINE をつないでいて（pro_line_channel）、ここに LIFF があるプロは、申し込みを必ず LINE で受ける。つなぎを外しても残す（つなぎ直したら戻る）
CREATE TABLE IF NOT EXISTS pro_line_liff (
  pro_id      integer PRIMARY KEY REFERENCES pro_account(id),
  liff_id     text NOT NULL,                           -- <LINE ログインのチャネル ID>-<8文字>。秘密ではない
  updated_at  timestamptz NOT NULL DEFAULT now()
);
-- LINE で受けた申し込みは、その人の LINE のユーザー ID（プロのプロバイダーの中での ID）を持つ
ALTER TABLE pro_application ADD COLUMN IF NOT EXISTS line_user_id text;
ALTER TABLE pro_application DROP CONSTRAINT IF EXISTS pro_application_source_check;
ALTER TABLE pro_application ADD CONSTRAINT pro_application_source_check CHECK (source IN ('web', 'manual', 'line'));
CREATE INDEX IF NOT EXISTS pro_application_line_user_idx ON pro_application (pro_id, line_user_id) WHERE line_user_id IS NOT NULL;

-- 2026-12-04 顧客管理（公式 LINE 連携）。お客さんは LINE のユーザー ID で1人。プロが付けるタグとメモだけを持つ
-- （名前・電話・参加回数などは pro_line_friend と pro_application からその場で数える）
CREATE TABLE IF NOT EXISTS pro_line_customer (
  pro_id        integer NOT NULL REFERENCES pro_account(id),
  line_user_id  text NOT NULL,
  tags          jsonb NOT NULL DEFAULT '[]',           -- ["中級","月額検討中"]
  memo          text,                                  -- プロだけが見る
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (pro_id, line_user_id)
);

-- 2026-12-04 流入経路（公式 LINE 連携）。経路ごとの URL（LIFF に ?route=<route_key>）から来て友だちになった人に、経路のメッセージを返信で送る
CREATE TABLE IF NOT EXISTS pro_line_route (
  id               serial PRIMARY KEY,
  pro_id           integer NOT NULL REFERENCES pro_account(id),
  route_key        text NOT NULL UNIQUE,                 -- URL に入れる英小文字と数字8文字
  name             text NOT NULL,                        -- プロが付ける名前（例: チラシ 12月）
  message          text NOT NULL DEFAULT '',             -- 友だちになった人へ返す文
  message_enabled  boolean NOT NULL DEFAULT true,
  deleted          boolean NOT NULL DEFAULT false,       -- 消しても記録のために行は残す
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pro_line_route_pro_idx ON pro_line_route (pro_id, deleted, id);
-- 経路の URL を開いた記録。直後に友だちになったら follow_matched_at（＝その経路から友だちになった）、文を送ったら message_sent_at
CREATE TABLE IF NOT EXISTS pro_line_route_visit (
  id                 bigserial PRIMARY KEY,
  pro_id             integer NOT NULL REFERENCES pro_account(id),
  route_id           integer NOT NULL REFERENCES pro_line_route(id),
  line_user_id       text NOT NULL,
  visited_at         timestamptz NOT NULL DEFAULT now(),
  follow_matched_at  timestamptz,
  message_sent_at    timestamptz
);
CREATE INDEX IF NOT EXISTS pro_line_route_visit_user_idx ON pro_line_route_visit (pro_id, line_user_id, visited_at);
CREATE INDEX IF NOT EXISTS pro_line_route_visit_route_idx ON pro_line_route_visit (route_id);
