"""받은 정보몽땅 페이지에서 단계별 첫 날짜와 사업개요를 뽑아 projects.json 으로 저장합니다.
  python3 -I scripts/redev-parse.py data/redev
"""
import glob, gzip, html, json, re, sys

OUT = sys.argv[1]
# 추진경과 section → (stage, events that mean "reached"). Applications and notices before approval do not count.
SECTIONS = {
    "정비구역지정": ("zone", r"구역지정\(변경\)고시|재정비촉진계획\(변경\)안결정고시"),
    "조합설립추진위원회승인": ("committee", r"^\(변경\)승인$"),
    "조합설립인가": ("union", r"^\(변경\)인가$"),
    "사업시행자지정": ("union", r"^\(변경\)인가$"),
    "사업시행인가": ("permit", r"^\(변경\)인가(고시)?$"),
    "관리처분인가": ("dispose", r"^\(변경\)인가(고시)?$"),
    "이주": ("move", r"^이주개시$"),
    "착공신고": ("build", r"^착공신고$"),
    "준공인가": ("done", r"^(인가|인가고시|준공인가전사용허가)$"),
    "이전고시": ("transfer", r"^이전고시$"),
}


def text(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def num(s):
    m = re.search(r"\d[\d,]*\.?\d*", s or "")
    return float(m[0].replace(",", "")) if m else None


def dates(p):
    out = {}
    for x in re.split(r'<li class="foldings-li', p or "")[1:]:
        name = text(re.search(r"(?s)<span>(.*?)</span>", x)[1])
        if name not in SECTIONS:
            continue
        stage, ok = SECTIONS[name]
        for d, ev in re.findall(r'(?s)<h3 class="tit">(.*?)</h3>\s*\[(.*?)\]', x):
            d = re.sub(r"\s", "", d)
            if re.fullmatch(r"(19|20)\d\d-\d\d-\d\d", d) and re.search(ok, re.sub(r"\s", "", html.unescape(ev))):
                out[stage] = min(d, out.get(stage, d))
    return out


def summary(s):
    o = {}
    tables = [[[text(c) for c in re.findall(r"(?s)<t[hd].*?</t[hd]>", r)] for r in re.findall(r"(?s)<tr.*?</tr>", t)] for t in re.findall(r"(?s)<table.*?</table>", s or "")]
    supply = []
    for t in tables:
        if not t or not t[0]:
            continue
        h = t[0][0]
        if h == "정비구역 명칭":
            kv = {r[i]: r[i + 1] for r in t for i in range(0, len(r) - 1, 2)}
            o["zoneName"] = kv.get("정비구역 명칭", "")
            o["area"] = num(kv.get("정비구역 면적(㎡)"))
            o["members"] = num(kv.get("조합원 수")) or num(kv.get("토지등 소유자 수"))
        elif h == "주용도" and len(t) > 1 and len(t[1]) >= 8:
            o["far"], o["floors"] = num(t[1][5]), t[1][7]
        elif h == "대지면적(㎡)" and len(t[0]) > 4 and "세대수" in t[0][4]:
            # 대지, 건축, 연면적, 동수, 계, 3 size classes, 비고. 계 is often blank or filled in 비고.
            total = 0
            for r in t[2:]:
                if len(r) >= 8:
                    parts = sum(num(c) or 0 for c in r[5:8])
                    total += max(num(r[4]) or 0, parts)
            supply.append(total)
    if supply:
        o["unitsSale"] = supply[0]
        if len(supply) > 1:
            o["unitsRent"] = supply[1]
    return {k: v for k, v in o.items() if v}


out = []
for f in glob.glob(f"{OUT}/pages/*.gz"):
    d = json.loads(gzip.open(f, "rt").read())
    out.append({k: d[k] for k in ("no", "gu", "type", "name", "jibun", "stage", "cafe", "zone")} | {"dates": dates(d["prog"])} | summary(d["sumry"]))
json.dump(out, open(f"{OUT}/projects.json", "w"), ensure_ascii=False)
print(len(out), "projects;", {s: sum(s in x["dates"] for x in out) for s, _ in SECTIONS.values()}, "units", sum("unitsSale" in x for x in out))
