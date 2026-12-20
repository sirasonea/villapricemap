/**
 * 실거래가 적재 (로컬 실행).
 *   npm run ingest -- --sgg 11440                       # 최근 60개월
 *   npm run ingest -- --sgg 11440 --from 202501 --to 202511
 * 시군구 코드(5자리)는 법정동코드 앞 5자리. 예) 11440 서울 마포구
 */
import { parseArgs } from "node:util";
import { ingestSigungu, lastMonth, monthRange } from "@/lib/ingest/pipeline";
import { rebuildRegionIndex } from "@/lib/ingest/summaries";

const { values } = parseArgs({
  options: {
    sgg: { type: "string" },
    from: { type: "string" },
    to: { type: "string" },
    months: { type: "string", default: "60" },
  },
});

if (!values.sgg || !/^\d{5}$/.test(values.sgg)) {
  console.error("사용법: npm run ingest -- --sgg 11440 [--from YYYYMM] [--to YYYYMM] [--months 60]");
  process.exit(1);
}

const to = values.to ?? lastMonth();
let from = values.from;
if (!from) {
  const n = Number(values.months);
  const d = new Date(Number(to.slice(0, 4)), Number(to.slice(4)) - n, 1);
  from = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
}
const months = monthRange(from, to);

console.log(`시군구 ${values.sgg}: ${from} ~ ${to} (${months.length}개월)`);
const started = Date.now();
const result = await ingestSigungu({ sggCd: values.sgg, months, log: (m) => console.log(m) });
console.log(JSON.stringify({ ...result, geocodeFailed: result.geocodeFailed.length, seconds: Math.round((Date.now() - started) / 1000) }, null, 2));
console.log(`지역 인덱스 변경 저장 ${await rebuildRegionIndex()}건`);
if (result.geocodeFailed.length) console.log("지오코딩 실패:", result.geocodeFailed.slice(0, 20).join(" / "));
process.exit(0);
