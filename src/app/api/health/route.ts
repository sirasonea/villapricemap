import { connection } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { fetchRhTrades } from "@/lib/datagokr";
import { geocodeAddress } from "@/lib/kakao";

type Check = { ok: boolean; detail: string };

async function run(fn: () => Promise<string>): Promise<Check> {
  try {
    return { ok: true, detail: await fn() };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

function lastMonth(): string {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * 개발용 연결 점검: GET http://localhost:3001/api/health
 * Checks every external service SETUP.md configures. Disabled (404) in production.
 */
export async function GET() {
  await connection();
  if (process.env.NODE_ENV === "production") {
    return new Response("Not Found", { status: 404 });
  }

  const ymd = lastMonth();
  const [firestore, dataGoKr, kakaoLocal] = await Promise.all([
    run(async () => {
      await adminDb().collection("_health").limit(1).get();
      return "Firestore 읽기 성공";
    }),
    run(async () => {
      // 11440 = 서울 마포구
      const page = await fetchRhTrades("11440", ymd, 1, 5);
      const sample = page.items[0] ? ` / 첫 항목 필드: ${Object.keys(page.items[0]).join(", ")}` : "";
      return `resultCode=${page.resultCode} (${page.resultMsg}), 마포구 ${ymd} 거래 ${page.totalCount}건${sample}`;
    }),
    run(async () => {
      const r = await geocodeAddress("서울 중구 세종대로 110");
      return r ? `${r.addressName} → ${r.lat}, ${r.lng}` : "응답은 성공, 결과 없음";
    }),
  ]);

  const kakaoMapKey: Check = process.env.NEXT_PUBLIC_KAKAO_MAP_KEY
    ? { ok: true, detail: "설정됨 (지도가 화면에 뜨는지 / 에서 확인)" }
    : { ok: false, detail: "NEXT_PUBLIC_KAKAO_MAP_KEY 가 비어 있습니다" };
  const cronSecret: Check =
    (process.env.CRON_SECRET ?? "").length >= 16
      ? { ok: true, detail: "설정됨" }
      : { ok: false, detail: "CRON_SECRET 이 없거나 16자 미만입니다" };

  const checks = { firestore, dataGoKr, kakaoLocal, kakaoMapKey, cronSecret };
  const allOk = Object.values(checks).every((c) => c.ok);
  return Response.json({ allOk, checks }, { status: allOk ? 200 : 500 });
}
