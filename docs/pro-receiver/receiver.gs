/**
 * 雪とも プロ用「受け取り口」v3（雪ともの公開ページから申込を受ける。シートに「雪とも」メニュー付き）
 *
 * プロ本人のスプレッドシートに付けて使う Apps Script。v1 と違い、イベントの設定シートは不要。
 * イベントは雪ともの WEB で登録し、申込は「申込_<イベントID>」シートに1行ずつ入る。
 * 申込の中身（氏名・電話番号など）はこのシートにだけ書き込まれ、雪ともサーバーには送られない。
 *
 * - GET  ?action=counts&ids=1,2,3 … イベントごとの申込数だけを返す（個人情報なし）
 * - POST {eventId, eventName, capacity, fields, answers, website} … 申込を1行追加（定員を超えるときは断る）
 *
 * 【試作の制限】定員と項目は、申込のときに公開ページから一緒に届く値を使っている。
 * ブラウザで値を書き換えれば定員を超えて申し込めてしまうので、stg に出すときに
 * 「受け取り口が雪ともの公開 API（/web/getProCalendar）から定員と項目を読む」形に変える。
 *
 * 守ること: 申込の中身をログ（console / Logger）に出さない。返す値にも含めない。
 *
 * プロに配るときは、このコードを入れたスプレッドシートを「ひな形」にして、コピーしてもらう。
 * 受け取り口の URL をそのまま開く（デプロイ直後の画面のリンクを押す）か、シートのメニュー「雪とも」→「雪ともにつなぐ」で、
 * 雪ともの管理画面に受け取り口の URL を渡せる。
 *
 * @OnlyCurrentDoc
 */

/** 雪ともの管理画面（申込の届け先）。本番の URL に変えてからひな形にする */
const YUKITOMO_PRO_PAGE = 'http://localhost:3100/pro';

const ENTRY_SHEET_PREFIX = '申込_';
const FIXED_HEADERS = ['受付日時', 'イベント名'];
const MAX_VALUE_LENGTH = 200;
const MAX_FIELDS = 20;
const MAX_IDS = 100;
const RATE_LIMIT_PER_MINUTE = 30;
const LOCK_WAIT_MS = 10000;

function doGet(e) {
  try {
    const action = String((e && e.parameter && e.parameter.action) || '');
    if (action === 'counts') {
      const ids = String(e.parameter.ids || '')
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^[0-9]{1,9}$/.test(s))
        .slice(0, MAX_IDS);
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const counts = {};
      ids.forEach((id) => {
        const sheet = ss.getSheetByName(ENTRY_SHEET_PREFIX + id);
        counts[id] = sheet ? countEntries_(sheet) : 0;
      });
      return json_({ ok: true, counts: counts });
    }
    if (action === '') {
      // URL をそのまま開いたとき（デプロイ直後の画面のリンクなど）は、雪ともにつなぐボタンを出す
      return connectPage_();
    }
    return json_({ ok: false, error: 'unknown_action' });
  } catch (err) {
    return json_({ ok: false, error: 'server_error' });
  }
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (_) {
    return json_({ ok: false, error: 'invalid' });
  }

  // 人には見えない欄（website）が埋まっていたら機械の送信とみなし、書かずに成功のふりをする
  if (body.website) {
    return json_({ ok: true, status: 'accepted' });
  }
  if (!withinRateLimit_()) {
    return json_({ ok: false, error: 'busy' });
  }

  const eventId = String(body.eventId || '');
  if (!/^[0-9]{1,9}$/.test(eventId)) {
    return json_({ ok: false, error: 'invalid' });
  }
  const eventName = String(body.eventName || '').slice(0, MAX_VALUE_LENGTH);
  const capacity = Number(body.capacity) > 0 ? Math.floor(Number(body.capacity)) : 0;
  const fields = (Array.isArray(body.fields) ? body.fields : [])
    .slice(0, MAX_FIELDS)
    .map((f) => ({ label: String((f && f.label) || '').trim().slice(0, 50), required: !!(f && f.required) }))
    .filter((f) => f.label !== '' && FIXED_HEADERS.indexOf(f.label) < 0);
  const answers = (body.answers && typeof body.answers === 'object') ? body.answers : {};

  const values = {};
  for (const field of fields) {
    const value = String(answers[field.label] == null ? '' : answers[field.label]).trim();
    if (field.required && !value) {
      return json_({ ok: false, error: 'missing', field: field.label });
    }
    if (value.length > MAX_VALUE_LENGTH) {
      return json_({ ok: false, error: 'too_long', field: field.label });
    }
    values[field.label] = neutralizeFormula_(value);
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_WAIT_MS)) {
    return json_({ ok: false, error: 'busy' });
  }
  try {
    const sheet = entrySheet_(eventId, fields);
    const count = countEntries_(sheet);
    if (capacity > 0 && count >= capacity) {
      return json_({ ok: false, error: 'full', remaining: 0 });
    }
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    const row = headers.map((h) => {
      if (h === '受付日時') return new Date();
      if (h === 'イベント名') return neutralizeFormula_(eventName);
      return values[h] == null ? '' : values[h];
    });
    sheet.appendRow(row);
    SpreadsheetApp.flush();
    return json_({
      ok: true,
      status: 'accepted',
      remaining: capacity > 0 ? capacity - count - 1 : null,
    });
  } finally {
    lock.releaseLock();
  }
}

// ---- 以下、内部の処理 ----

/** イベントのシートを用意する。項目が増えていたら見出しを右に足す（今ある列は動かさない） */
function entrySheet_(eventId, fields) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const name = ENTRY_SHEET_PREFIX + eventId;
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(FIXED_HEADERS.concat(fields.map((f) => f.label)));
    sheet.setFrozenRows(1);
    return sheet;
  }
  const headers = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0];
  const missing = fields.map((f) => f.label).filter((l) => headers.indexOf(l) < 0);
  if (missing.length > 0) {
    sheet.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]);
  }
  return sheet;
}

/** 1列目（受付日時）が入っている行を数える。プロが行を消せば減り、手で足せば増える */
function countEntries_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return 0;
  }
  return sheet.getRange(2, 1, lastRow - 1, 1).getValues()
    .filter((r) => String(r[0]).trim() !== '').length;
}

/** 「=」などで始まる入力を式として動かさない */
function neutralizeFormula_(value) {
  return /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
}

/** 1分あたりの送信数のおおよその上限（いたずら対策。厳密ではない） */
function withinRateLimit_() {
  const cache = CacheService.getScriptCache();
  const key = 'rl_' + Math.floor(Date.now() / 60000);
  const current = Number(cache.get(key) || 0);
  if (current >= RATE_LIMIT_PER_MINUTE) {
    return false;
  }
  cache.put(key, String(current + 1), 120);
  return true;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/** 受け取り口の URL を付けて雪ともの管理画面を開くボタン（文面は connectToYukitomo と同じ） */
function connectHtml_() {
  const url = ScriptApp.getService().getUrl() || '';
  if (!/\/exec$/.test(url)) {
    return '<p style="font-family:sans-serif;font-size:14px;line-height:1.6">' +
      'まだ公開（デプロイ）されていません。<br>' +
      '「拡張機能」→「Apps Script」→ 右上の「デプロイ」→「新しいデプロイ」で、' +
      '種類「ウェブアプリ」、次のユーザーとして実行「自分」、アクセスできるユーザー「全員」にして公開してから、もう一度このメニューを押してください。</p>';
  }
  const link = YUKITOMO_PRO_PAGE + '?receiver=' + encodeURIComponent(url);
  return '<p style="font-family:sans-serif;font-size:14px;line-height:1.6">' +
    '受け取り口は動いています。<br>下のボタンで雪ともの管理画面が開き、受け取り口の URL が入った状態になります。「保存」を押せば完了です。</p>' +
    '<p><a href="' + link + '" target="_blank" rel="noopener" ' +
    'style="display:inline-block;padding:10px 18px;background:#1a3060;color:#fff;border-radius:8px;text-decoration:none;font-family:sans-serif;font-weight:bold">雪ともの管理画面を開く</a></p>';
}

/** 受け取り口の URL を直接開いたときのページ */
function connectPage_() {
  return HtmlService.createHtmlOutput(
    '<div style="max-width:480px;margin:40px auto;padding:0 16px">' +
    '<h1 style="font-family:sans-serif;font-size:20px">雪とも 受け取り口</h1>' + connectHtml_() + '</div>')
    .setTitle('雪とも 受け取り口');
}

// ---- シートの「雪とも」メニュー ----

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('雪とも')
    .addItem('雪ともにつなぐ', 'connectToYukitomo')
    .addItem('使い方', 'showHelp')
    .addToUi();
}

/** 受け取り口の URL を付けて、雪ともの管理画面を開くリンクを出す */
function connectToYukitomo() {
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(connectHtml_()).setWidth(420).setHeight(220), '雪ともにつなぐ');
}

function showHelp() {
  const html = '<div style="font-family:sans-serif;font-size:14px;line-height:1.7">' +
    '<p>このシートは、雪ともの公開ページから届いたレッスンの申込を受け取ります。</p>' +
    '<ul><li>申込は「申込_イベントID」というシートに1行ずつ入ります。</li>' +
    '<li>キャンセルの人の行を消すと、公開ページの残り人数が戻ります。</li>' +
    '<li>電話などで受けた予約を手で1行足すと、その分も人数に入ります。</li>' +
    '<li>申込の内容は、このシートにだけ入り、雪ともには送られません。</li></ul></div>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(460).setHeight(260), '使い方');
}
