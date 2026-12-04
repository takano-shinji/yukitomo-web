import { ImageResponse } from "next/og";
import { auth } from "@/auth";
import { findProByEmail, richMenuModel } from "@/lib/pro/service";
import { RICH_MENU_HEIGHT, RICH_MENU_WIDTH, richMenuAreas, type RichMenuArea } from "@/lib/pro/richMenu";

export const dynamic = "force-dynamic";

/**
 * 公式 LINE のリッチメニューの画像（PNG 2500×1686）。ログイン中のプロの分だけ作る。
 * 区切りは lib/pro/richMenu.ts と同じ計算なので、管理画面に出す位置の数字と必ずそろう。
 */
const NAVY = "#1a3060";
const COLORS: Record<string, { bg: string; fg: string; subFg: string }> = {
  schedule: { bg: "#E8492F", fg: "#ffffff", subFg: "#ffe3dc" },
  shop: { bg: "#F2A33A", fg: "#ffffff", subFg: "#fff1dc" },
  about: { bg: NAVY, fg: "#ffffff", subFg: "#c9d4ea" },
  question: { bg: "#D5E7F4", fg: NAVY, subFg: "#4a5f86" },
};
const SNS_COLOR = { bg: "#F4F7FB", fg: NAVY, subFg: NAVY };
/** 区切りの線の太さ（押せる場所は線の上も含めてすき間なく並べる） */
const LINE = 8;

/** 日本語のフォント（Google Fonts から、使う文字だけ取り寄せる） */
async function loadFont(text: string, weight: number): Promise<ArrayBuffer | null> {
  try {
    const css = await (
      await fetch(`https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@${weight}&text=${encodeURIComponent(text)}`)
    ).text();
    const m = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/);
    if (!m) return null;
    const res = await fetch(m[1]);
    return res.ok ? await res.arrayBuffer() : null;
  } catch {
    return null;
  }
}

function Icon({ k, color, size }: { k: string; color: string; size: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: color, strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (k) {
    case "schedule":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M3 10h18M8 3v4M16 3v4M7 14h2M11 14h2M15 14h2M7 18h2M11 18h2" />
        </svg>
      );
    case "shop":
      return (
        <svg {...common}>
          <path d="M5 8h14l-1 13H6L5 8z" />
          <path d="M9 8V6a3 3 0 0 1 6 0v2" />
        </svg>
      );
    case "about":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v6M12 7.5v.5" />
        </svg>
      );
    case "question":
      return (
        <svg {...common}>
          <path d="M4 5h16v11H9l-5 4V5z" />
          <path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
          <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
        </svg>
      );
  }
}

function Cell({ a }: { a: RichMenuArea }) {
  const c = COLORS[a.key] ?? SNS_COLOR;
  const big = a.key === "schedule" || a.key === "shop";
  const sns = !(a.key in COLORS);
  // 上の段が半分の幅のときは、アイコンを文字の上に置いて文字を大きく保つ
  const stacked = big && a.w <= 2000;
  const titleSize = sns ? 96 : big ? (stacked ? 112 : 150) : 100;
  const iconSize = sns ? 96 : big ? (stacked ? 170 : 220) : 150;
  return (
    <div
      style={{
        position: "absolute",
        left: a.x + LINE / 2,
        top: a.y + LINE / 2,
        width: a.w - LINE,
        height: a.h - LINE,
        background: c.bg,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexDirection: stacked ? "column" : "row",
        gap: stacked ? 28 : sns ? 36 : 56,
      }}
    >
      <Icon k={a.key} color={c.fg} size={iconSize} />
      <div style={{ display: "flex", flexDirection: "column", alignItems: stacked ? "center" : "flex-start", gap: 16 }}>
        <div style={{ fontSize: titleSize, fontWeight: 700, color: c.fg, lineHeight: 1.15 }}>{a.title}</div>
        {a.sub && <div style={{ fontSize: big ? 64 : 56, fontWeight: 700, color: c.subFg }}>{a.sub}</div>}
      </div>
    </div>
  );
}

export async function GET() {
  const session = await auth();
  const pro = await findProByEmail(session?.user?.email);
  if (!pro) return Response.json({ errorCode: "invalidAuth" }, { status: 401, headers: { "Cache-Control": "no-store" } });

  const model = await richMenuModel(pro.id);
  const areas = richMenuAreas(model);
  const text = areas.map((a) => a.title + a.sub).join("");
  const font = await loadFont(text, 700);
  if (!font) return Response.json({ errorCode: "fontUnavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });

  return new ImageResponse(
    (
      <div style={{ width: RICH_MENU_WIDTH, height: RICH_MENU_HEIGHT, display: "flex", position: "relative", background: "#ffffff" }}>
        {areas.map((a) => (
          <Cell key={a.key} a={a} />
        ))}
      </div>
    ),
    {
      width: RICH_MENU_WIDTH,
      height: RICH_MENU_HEIGHT,
      fonts: [{ name: "Noto Sans JP", data: font, weight: 700, style: "normal" }],
      headers: { "Cache-Control": "no-store" },
    },
  );
}
