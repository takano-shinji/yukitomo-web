// db/schema.sql をデータベースに流す。何度流しても同じ結果になる。
//   node --env-file=.env.local scripts/db-migrate.mjs
// 接続先は DATABASE_URL。接続文字列は表示しない。
import { readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL がありません（.env.local を確認してください）");
  process.exit(1);
}
const sql = neon(url);
const text = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
// 「--」のコメントを外し、; で区切って1文ずつ流す（この schema.sql は文字列の中に ; を含まない）
const statements = text
  .split("\n")
  .map((line) => line.replace(/--.*$/, ""))
  .join("\n")
  .split(";")
  .map((s) => s.trim())
  .filter(Boolean);
for (const s of statements) {
  await sql.query(s);
  console.log("OK:", s.split("\n")[0]);
}
const host = new URL(url).hostname;
console.log(`完了（${statements.length} 文, 接続先 ${host}）`);
