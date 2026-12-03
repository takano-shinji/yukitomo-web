import { getProCalendar } from "@/lib/pro/service";

/** プロの公開カレンダー（ログイン不要）。ブラウザから月を切り替えるときに使う */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const accountId = params.get("accountId") ?? "";
  const month = params.get("month") ?? "";
  if (!/^[0-9]{1,9}$/.test(accountId) || !/^[0-9]{4}-[0-9]{2}$/.test(month)) {
    return Response.json({ errorCode: "invalidSearchCondition" }, { status: 400 });
  }
  const data = await getProCalendar(accountId, month);
  if (!data) return Response.json({ errorCode: "notFound" }, { status: 404 });
  return Response.json(data);
}
