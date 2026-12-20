/**
 * 자동 수집을 로컬에서 실행/점검 (Vercel Cron 이 부르는 /api/cron/sync 와 같은 로직).
 *   npm run sync                                   # 한 번 실행 (갱신 → 적재, 시간 예산 안에서)
 *   npm run sync -- --status                       # 시군구별 진행 상태만 보기
 *   npm run sync -- --only 11440                   # 한 시군구만
 *   npm run sync -- --budget 600                   # 시간 예산(초), 기본 200
 *   npm run sync -- --mark-loaded 11440 --from 202112 --to 202611   # 손으로 적재한 구 기록
 */
import { parseArgs } from "node:util";
import { markLoaded, readSyncStates, runSync } from "@/lib/ingest/sync";

const { values } = parseArgs({
  options: {
    status: { type: "boolean", default: false },
    only: { type: "string" },
    budget: { type: "string", default: "200" },
    "mark-loaded": { type: "string" },
    from: { type: "string" },
    to: { type: "string" },
  },
});

if (values["mark-loaded"]) {
  if (!values.from || !values.to) {
    console.error("--mark-loaded 에는 --from YYYYMM --to YYYYMM 이 필요합니다");
    process.exit(1);
  }
  await markLoaded(values["mark-loaded"], values.from, values.to);
  console.log(`${values["mark-loaded"]}: ${values.from}~${values.to} 적재됨으로 기록`);
} else if (values.status) {
  for (const s of await readSyncStates()) {
    console.log(
      `${s.sggCd} ${s.name.padEnd(5)} ${s.complete ? "완료" : s.loadedFrom ? "적재중" : "대기"}  ${s.loadedFrom ?? "-"}~${s.loadedTo ?? "-"}  갱신 ${s.refreshedOn ?? "-"}`,
    );
  }
} else {
  const report = await runSync({ budgetMs: Number(values.budget) * 1000, only: values.only, log: (m) => console.log(m) });
  console.log(JSON.stringify(report, null, 2));
}
process.exit(0);
