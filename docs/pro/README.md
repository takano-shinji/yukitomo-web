# プロ機能（yukitomo-web だけで動く版）

- データ: Neon（Vercel の Storage で作った `yukitomo-pro`）。表は `db/schema.sql`
- ログイン: Google（Auth.js）。運営が `pro_account` に登録したメールの人だけ管理画面に入れる
- 申込者の個人情報は持たない。申込はプロ本人の受け取り口（`docs/pro-receiver/receiver.gs`）→ 本人のスプレッドシートにだけ入る
- 今シーズンは雪ともアプリとつながない（グループのメンバー先行は使えない）

## 環境変数

| 名前 | 中身 |
|---|---|
| `DATABASE_URL` | Neon の接続文字列（Vercel が自動で入れる） |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Google Cloud `yukitomo-pro-login` の OAuth クライアント「yukitomo-web」 |
| `AUTH_SECRET` | ログインの Cookie を暗号化する値（`openssl rand -base64 32`） |

手元では `.env.local` に同じ名前で入れる。`AUTH_SECRET` は手元用に別の値を作ってよい。

## 表を作る・列を足す

```bash
pnpm db:migrate
```

何度流しても同じ結果になる。接続先は `.env.local` の `DATABASE_URL`。

## プロを登録する（運営の手作業）

Neon の SQL Editor で:

```sql
INSERT INTO pro_account (google_email, display_name) VALUES ('<Google のメール（小文字）>', '<公開ページに出す名前>');
```

公開ページは `/pros/<id>`、管理画面は `/pro`。止めるときは `UPDATE pro_account SET is_active = false WHERE id = <id>;`
