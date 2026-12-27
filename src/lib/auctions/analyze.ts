/*
 * 옥션원 상세 페이지에서 읽은 표 → AuctionDetail, 그리고 규칙 기반 권리분석.
 * Pure functions (no server-only imports) so scripts and tests can use them.
 * Names of private persons are masked (김** ); institutions are kept.
 */
import type { AuctionDetail, AuctionTenant, Registry, RegistryEntry, RightsAnalysis, RightStatus } from "./types";

export interface RawDetail {
  pid: string;
  tenants: string[][] | null;
  tenantTitle: string;
  registries: { title: string; rows: string[][] }[];
  notes: string;
  caution: string;
  summary: string[][] | null;
  malso: string | null;
  baedangEnd: string | null;
  banner: string;
}

const ORG = /(은행|금고|공단|보험|공사|주식회사|\(주\)|㈜|캐피탈|저축|신협|농협|수협|축협|산림조합|조합|대부|유한|에이엠씨|AMC|신탁|보증|펀드|투자|자산관리|회사|재단|법인|세무서|특별시|광역시|특별자치|구청|시청|군청|도청|\(.*(시|도|군|구)\)|^국\(|국가|대한민국|HUG|에스비아이|SBI|오케이|파이낸셜|카드|증권|생명|화재|리스|코리아|홀딩스|건설|개발|산업|상사|교회|학교|새마을|중앙회|진흥원|위원회)/;

export const isOrg = (name: string) => ORG.test(name.replace(/\s/g, ""));

const maskOne = (n: string) => {
  const s = n.trim();
  if (!s || isOrg(s) || !/[가-힣]/.test(s)) return s;
  return s.length <= 1 ? s : s[0] + "*".repeat(Math.min(s.length - 1, 3));
};

/** "김영자(임대성)", "노갑영,고순자" → each person masked. */
export const maskNames = (s: string) =>
  s
    .split(/([,()\s/·]+)/)
    .map((part) => (/^[가-힣]{2,4}$/.test(part) ? maskOne(part) : part))
    .join("");

const dateOf = (s: string | undefined | null) => {
  const m = s?.match(/(\d{4})[.-](\d{1,2})[.-](\d{1,2})/);
  return m && m[1] !== "0000" ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : null;
};
const manwon = (s: string | undefined) => {
  const m = s?.replace(/,/g, "").match(/(\d+)/);
  return m ? Math.round(Number(m[1]) / 10000) : null;
};

function parseTenants(rows: string[][] | null) {
  const tenants: AuctionTenant[] = [];
  const notes: string[] = [];
  for (const r of (rows ?? []).slice(1)) {
    if (r.length >= 5) {
      const dates = r[2] ?? "";
      const money = r[3] ?? "";
      tenants.push({
        name: r[0],
        part: r[1] ?? "",
        moveIn: dateOf(dates.match(/전입일자:\s*([^\n]+)/)?.[1]),
        fixedDate: dateOf(dates.match(/확정일자:\s*([^\n]+)/)?.[1]),
        claimDate: dateOf(dates.match(/배당요구:\s*([^\n]+)/)?.[1]),
        deposit: manwon(money.match(/보\s*([\d,]+)/)?.[1]),
        rent: manwon(money.match(/월\s*([\d,]+)/)?.[1]),
        opposable: (r[4] ?? "").trim(),
        expected: r[5] ?? "",
        etc: r[6] ?? "",
      });
    } else if (r.length === 1 && tenants.length && !/^(기타사항|임차인분석)/.test(r[0])) {
      const t = tenants[tenants.length - 1];
      t.etc = [t.etc, r[0]].filter(Boolean).join("\n");
    } else {
      notes.push(r.join("\n"));
    }
  }
  return { tenants, note: notes.join("\n").trim() };
}

/** Rights that are always extinguished by the sale (the earliest of them is the 말소기준권리). */
const EXTINGUISHED = /근저당|저당권|압류|가압류|경매|담보가등기|파산|회생/;

function parseRegistry(g: { title: string; rows: string[][] }, malso: string | null): Registry {
  const entries: RegistryEntry[] = g.rows
    .slice(1)
    .filter((r) => r.length >= 6)
    .map((r) => {
      const type = r[2] ?? "";
      const st = (r[6] ?? "").trim();
      const ownership = /소유권|보존|지분.*이전|이전$/.test(type) && !/가등기|가처분/.test(type);
      const date = dateOf(r[1]);
      const after = Boolean(malso && date && date >= malso);
      // 옥션원 leaves 소멸여부 blank on new items; fall back to the rules.
      const status: RightStatus = st.includes("소멸")
        ? "소멸"
        : ownership
          ? "-"
          : EXTINGUISHED.test(type) && !/가처분|가등기(?!.*담보)/.test(type.replace(/담보가등기/, ""))
            ? "소멸"
            : after && !/(주택|상가)?임차권/.test(type)
              ? "소멸"
              : "인수";
      return {
        no: r[0],
        date: date ?? r[1],
        type,
        holder: r[3] ?? "",
        amount: (r[4] ?? "").replace(/\n/g, " "),
        note: (r[5] ?? "").replace(/말소기준등기\n?/, "").trim(),
        status,
        isMalso: (r[5] ?? "").includes("말소기준"),
      };
    });
  return {
    title: g.title.split("\n")[0].trim(),
    totalClaims: g.title.match(/채권액합계\s*:\s*([\d,]+원)/)?.[1] ?? null,
    entries,
  };
}

/** 만원 → "1.74억" / "4,500만원" */
const won = (m: number) => (m >= 10000 ? `${(m / 10000).toFixed(2).replace(/\.?0+$/, "")}억` : `${m.toLocaleString("ko-KR")}만원`);

const FLAG_RULES: [RegExp, string, "danger" | "caution" | "good"][] = [
  [/유치권/, "유치권 신고 또는 여지", "danger"],
  [/법정지상권/, "법정지상권 성립 여지", "danger"],
  [/선순위\s*가처분|가처분.*인수/, "선순위 가처분", "danger"],
  [/선순위\s*가등기|가등기.*인수/, "선순위 가등기", "danger"],
  [/분묘/, "분묘기지권 여지", "danger"],
  [/대지권\s*미등기|대지권미등기/, "대지권 미등기", "caution"],
  [/토지별도등기/, "토지별도등기", "caution"],
  [/위반건축물|위반\(불법\)건축물/, "건축물대장상 위반건축물", "caution"],
  [/지분\s*매각|지분입찰|공유지분/, "지분 매각", "caution"],
  [/건물만\s*매각|건물만 입찰/, "건물만 매각", "danger"],
  [/토지만\s*매각|토지만 입찰/, "토지만 매각", "caution"],
  [/맹지/, "맹지", "caution"],
  [/농지취득자격/, "농지취득자격증명 필요", "caution"],
  [/재매각/, "재매각 (보증금 20%)", "caution"],
  [/공부상과 현황상|현황은 .{0,20}사용/, "공부와 현황이 다름", "caution"],
  [/대항력을\s*포기|대항력 포기|인수조건변경/, "임차인(HUG 등) 대항력 포기 확약", "good"],
];

export function analyze(d: Omit<AuctionDetail, "analysis">, text: string, minPrice: number | null = null): RightsAnalysis {
  const all = d.registries.flatMap((r) => r.entries);
  const malsoEntry = all.find((e) => e.isMalso) ?? null;
  const assumedRights = all
    .filter((e) => e.status === "인수")
    .map((e) => `${e.date} ${e.type}${e.amount ? ` ${e.amount}` : ""}${e.holder ? ` (${e.holder})` : ""}`);

  const flags: string[] = [];
  let flagDanger = false;
  let flagCaution = false;
  let waived = false;
  for (const [re, label, sev] of FLAG_RULES) {
    if (!re.test(text)) continue;
    flags.push(label);
    if (sev === "danger") flagDanger = true;
    if (sev === "caution") flagCaution = true;
    if (sev === "good") waived = true;
  }

  const malso = d.malsoDate ?? malsoEntry?.date ?? null;
  const tenantRisks: string[] = [];
  let assumeDeposit = 0;
  let partial = false;
  let partialDeposit = 0;
  for (const t of d.tenants) {
    const before = t.moveIn && malso ? t.moveIn < malso.replace(/\./g, "-") : false;
    const opp = t.opposable === "있음" || (t.opposable === "" && before);
    if (!opp) continue;
    const dep = t.deposit ?? 0;
    const full = /전액매수인인수/.test(t.expected + t.etc) || (!t.claimDate && dep > 0);
    const lateClaim = /배당종기일 후/.test(t.etc);
    if (waived && /주택도시보증|HUG/.test(text)) {
      tenantRisks.push(`${t.name} ${t.part}: 대항력 있으나 대항력 포기 확약 (인수 없음으로 보임)`);
      continue;
    }
    if (full || lateClaim) {
      assumeDeposit += dep;
      tenantRisks.push(`${t.name} ${t.part}: 대항력 있음, ${t.claimDate && !lateClaim ? "" : "배당요구 없음/늦음, "}보증금 ${dep ? won(dep) : "미상"} 전액 인수 예상`);
    } else {
      partial = true;
      partialDeposit += dep;
      tenantRisks.push(`${t.name} ${t.part}: 대항력 있음, 배당요구함 — 보증금 ${dep ? won(dep) : "미상"} 중 배당받지 못한 금액 인수`);
    }
  }

  const level: RightsAnalysis["level"] =
    assumedRights.length || assumeDeposit > 0 || flagDanger ? "danger" : partial || flagCaution ? "caution" : "safe";

  const summary: string[] = [];
  summary.push(
    malso
      ? `말소기준권리는 ${malso.replace(/\./g, "-")} ${malsoEntry?.type ?? ""}${malsoEntry?.holder ? `(${malsoEntry.holder})` : ""}입니다. 이보다 늦은 권리는 매각으로 소멸합니다.`
      : "말소기준권리가 확인되지 않았습니다. 법원 서류를 직접 확인하세요.",
  );
  if (assumedRights.length) summary.push(`매수인이 인수하는 등기상 권리가 ${assumedRights.length}건 있습니다.`);
  else summary.push("등기상 인수되는 권리는 없습니다.");
  if (assumeDeposit > 0) summary.push(`대항력 있는 임차인의 보증금 약 ${won(assumeDeposit)}을 매수인이 추가로 부담할 수 있습니다.`);
  if (partial) {
    const short = minPrice != null ? Math.max(0, partialDeposit - minPrice) : null;
    summary.push(
      `대항력 있는 임차인이 배당요구를 했습니다 (보증금 합계 ${won(partialDeposit)}). 배당받지 못한 금액은 매수인이 인수합니다` +
        (short ? `. 최저가에 낙찰되고 이 임차인들이 가장 먼저 배당받는다고 가정해도 약 ${won(short)}이 남습니다.` : ". 예상배당표를 확인하세요."),
    );
  }
  if (!assumeDeposit && !partial && d.tenants.length) summary.push("대항력 있는 임차인은 없는 것으로 보입니다 (인수 보증금 없음).");
  else if (!d.tenants.length) summary.push("등록된 임차인이 없습니다.");
  if (flags.length) summary.push(`특이사항: ${flags.join(", ")}.`);
  return { level, malso: { date: malso, type: malsoEntry?.type ?? null, holder: malsoEntry?.holder ?? null }, assumedRights, tenantRisks, assumeDeposit, flags, summary };
}

export function buildDetail(raw: RawDetail, collectedAt: string, minPrice: number | null = null): AuctionDetail {
  const { tenants, note } = parseTenants(raw.tenants);
  const malsoIso = raw.malso ? dateOf(raw.malso) : null;
  const registries = raw.registries.map((g) => parseRegistry(g, malsoIso));
  const caseInfo: Record<string, string> = {};
  for (const r of raw.summary ?? []) {
    for (let i = 0; i + 1 < r.length; i += 2) {
      const k = r[i].replace(/\s/g, "");
      if (["소유자", "채무자", "채권자", "사건명", "매각물건", "개시결정", "물건종별"].includes(k)) caseInfo[k] = r[i + 1].split("\n")[0];
    }
  }
  // A 임차권등기 survives only if its tenant has 대항력: settle blank ones against the tenant table.
  for (const r of registries) {
    for (const e of r.entries) {
      if (e.status !== "인수" || !/임차권/.test(e.type)) continue;
      const t = tenants.find((t) => e.holder && (t.name.includes(e.holder) || e.holder.includes(t.name.split("(")[0])));
      if (t && t.opposable && t.opposable !== "있음") e.status = "소멸";
    }
  }
  // Mask private persons everywhere (tables and free text).
  const people = new Set<string>();
  const collect = (s: string) =>
    s.split(/[,()\s/·]+/).forEach((p) => /^[가-힣]{2,4}$/.test(p) && !isOrg(p) && people.add(p));
  tenants.forEach((t) => collect(t.name));
  registries.forEach((r) => r.entries.forEach((e) => e.holder.split(",").forEach((h) => !isOrg(h) && collect(h))));
  ["소유자", "채무자", "채권자"].forEach((k) => caseInfo[k] && collect(caseInfo[k].replace(/^망\s*/, "").replace(/의\s*상속인/, " ")));
  const KEEP = new Set(["상속인", "승계인", "양수인", "양도인", "대리인", "관리인", "파산관재인", "회생", "임차인", "소유자", "채무자", "채권자", "점유자", "세대주", "미상", "없음", "있음", "주거용", "점포", "전부", "일부", "외국인", "공유자", "지분권자", "근저당권자", "가압류권자", "신청채권자", "전입", "확정", "배당"]);
  const names = [...people].filter((p) => !KEEP.has(p)).sort((a, b) => b.length - a.length);
  const scrub = (s: string) => names.reduce((acc, n) => acc.split(n).join(maskOne(n)), s);

  const base: Omit<AuctionDetail, "analysis"> = {
    productId: raw.pid,
    collectedAt,
    caseInfo: Object.fromEntries(Object.entries(caseInfo).map(([k, v]) => [k, scrub(v)])),
    malsoDate: raw.malso ? raw.malso.replace(/\./g, "-") : null,
    baedangEnd: raw.baedangEnd ? raw.baedangEnd.replace(/\./g, "-") : null,
    tenants: tenants.map((t) => ({ ...t, name: scrub(t.name), etc: scrub(t.etc) })),
    tenantNote: scrub(note),
    registries: registries.map((r) => ({ ...r, entries: r.entries.map((e) => ({ ...e, type: scrub(e.type), holder: scrub(e.holder), note: scrub(e.note) })) })),
    caution: scrub(raw.caution),
    notes: scrub(raw.notes),
    banner: raw.banner,
  };
  const text = [raw.caution, raw.notes, note, ...tenants.map((t) => t.etc), raw.banner].join("\n");
  return { ...base, analysis: analyze(base, text, minPrice) };
}
