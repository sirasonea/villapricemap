"""
옥션원 목록에서 읽은 행(raw rows) → RawAuctionItem JSON (src/lib/auctions/types.ts).
  python3 scripts/auctions-parse.py <kind> <raw-dir> <out.json>
raw-dir holds <kind>-<court>.json files ({"total", "items": [{pid, c, a, p, s, d, court}]})
written by the Aside collection step (SETUP.md "경매 물건 수집"). Keeps only the service area.
"""
import glob, json, re, sys

kind, raw_dir, out_path = sys.argv[1:4]
SCOPE = re.compile(r"^(서울특별시|인천광역시|경기도 (수원시|성남시|하남시|부천시|과천시))")
REGULATION = re.compile(r"투기|조정대상|과열")

def num(s):
    return float(s.replace(",", ""))

def parse(r):
    m = re.match(r"^(\d{2,4})-(\d+)(?:\s*\((\d+)\))?\s*(.*)$", r["c"])
    if not m:
        return None
    yy, no, item, usage = m.groups()
    year = yy if len(yy) == 4 else f"20{yy}"
    address = r["a"].split(" [")[0].strip()
    brackets = re.findall(r"\[(.*?)\]", r["a"])
    land = building = None
    notes = []
    for i, b in enumerate(brackets):
        lm = re.search(r"(?:대지권|토지)\s*([\d,.]+)㎡", b)
        bm = re.search(r"건물\s*([\d,.]+)㎡", b)
        if lm or bm:
            land = num(lm.group(1)) if lm else land
            building = num(bm.group(1)) if bm else building
            rest = [t.strip() for t in b.split("/") if not re.search(r"㎡|평형", t)]
            notes += [t for t in rest if t]
        elif not REGULATION.search(b):
            notes.append(b.strip())
    prices = [int(x.replace(",", "")) for x in re.findall(r"\d{1,3}(?:,\d{3})+", r["p"])]
    appraisal = round(prices[0] / 10000) if len(prices) > 0 else None
    min_price = round(prices[1] / 10000) if len(prices) > 1 else None
    status = re.sub(r"\s*\(\d+%\)", "", r["s"]).strip()
    fm = re.search(r"유찰\s*(\d+)회", r["s"])
    dm = re.search(r"(\d{4})\.(\d{2})\.(\d{2})", r["d"])
    return {
        "productId": r["pid"],
        "court": r["court"],
        "caseNo": f"{year}타경{no}",
        "itemNo": item or "1",
        "usage": usage.strip(),
        "address": address,
        "buildingArea": building,
        "landArea": land,
        "appraisal": appraisal,
        "minPrice": min_price,
        "status": status,
        "failCount": int(fm.group(1)) if fm else 0,
        "saleDate": f"{dm.group(1)}-{dm.group(2)}-{dm.group(3)}" if dm else None,
        "note": " / ".join(notes),
    }

items, seen, skipped, failed, totals = [], set(), 0, 0, 0
for f in sorted(glob.glob(f"{raw_dir}/{kind}-*.json")):
    d = json.load(open(f))
    totals += d["total"] or 0
    for r in d["items"]:
        it = parse(r)
        if it is None:
            failed += 1
            continue
        if not SCOPE.match(it["address"]):
            skipped += 1
            continue
        if it["productId"] in seen:
            continue
        seen.add(it["productId"])
        items.append(it)
json.dump(items, open(out_path, "w"), ensure_ascii=False, indent=1)
print(f"{kind}: 법원 합계 {totals}건, 읽음 {len(items) + skipped + failed}건 → 대상 지역 {len(items)}건 (지역 밖 {skipped}, 해석 실패 {failed})")
