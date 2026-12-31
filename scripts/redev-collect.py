"""정비사업 정보몽땅(cleanup.seoul.go.kr)에서 서울 정비사업 목록과 사업장별 추진경과·사업개요를 받습니다.
  python3 -I scripts/redev-collect.py data/redev
One request at a time, about 2 s apart. Pages already saved are skipped (delete `pages/` for a full refresh).
Stops at an access warning or after 4 failures in a row: do not rerun right away, wait.
Files are named by `cafe`: the list's number (`no`) repeats across projects. Two cafes can differ only in case
(myeonmok / Myeonmok), which is one file on macOS, so those get a suffix.
"""
import collections, gzip, html, json, os, re, sys, time, urllib.request, zlib

B = "https://cleanup.seoul.go.kr"
OUT = sys.argv[1]
ORDER = ["재개발(주택정비형)", "재개발(도시정비형)", "소규모재개발", "가로주택정비", "소규모재건축", "재건축"]
os.makedirs(f"{OUT}/pages", exist_ok=True)
bad = 0


def get(path):
    global bad
    time.sleep(1.5)
    try:
        t = urllib.request.urlopen(B + path, timeout=30).read().decode("utf-8", "replace")
    except Exception as e:
        bad += 1
        print("fail", path, e, flush=True)
        if bad >= 4:
            sys.exit("STOP: 4 failures in a row")
        time.sleep(5)
        return None
    if "비정상적인" in t or "접근이 차단" in t:
        sys.exit("STOP: access warning")
    bad = 0
    return t


def text(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def list_page(p):
    t = get(f"/cleanup/bsnssttus/lscrMainIndx.do?cpage={p}&pageSize=100")
    if t is None:
        sys.exit("list page failed")
    out = []
    for tr in re.findall(r"(?s)<tr>(.*?)</tr>", t[t.find("<tbody>") : t.find("</tbody>")]):
        td = [text(x) for x in re.findall(r"(?s)<td[^>]*>(.*?)</td>", tr)]
        if len(td) < 7:
            continue
        c = re.search(r"cafeOpenPopup\('([^']+)'", tr)
        z = re.search(r"mapOpenPopup\('([^']+)'", tr)
        out.append(dict(no=td[0], gu=td[1], type=td[2], name=td[3], jibun=td[4], stage=td[5], cafe=c and c[1], zone=z and z[1]))
    return out


# The site sometimes answers with a short page (10 rows instead of 100), so only an empty page ends the
# list, and a short page is accepted only as the last one.
rows, short = [], None
for p in range(1, 100):
    page = list_page(p)
    for _ in range(2):
        if len(page) == 100:
            break
        again = list_page(p)
        if len(again) == len(page):
            break
        page = max(page, again, key=len)
    if not page:
        break
    if short:
        sys.exit(f"STOP: list page {short} was short but page {p} is not empty")
    if len(page) < 100:
        short = p
    rows += page
if len({x["cafe"] for x in rows}) != len(rows):
    sys.exit("STOP: the list repeats projects")
json.dump(rows, open(f"{OUT}/list.json", "w"), ensure_ascii=False)
print("list", len(rows), flush=True)

todo = sorted((x for x in rows if x["type"] in ORDER and x["cafe"]), key=lambda x: ("해산" in x["stage"] or "청산" in x["stage"], ORDER.index(x["type"])))
folded = collections.Counter(x["cafe"].lower() for x in todo)


def page_file(cafe):
    suffix = f"~{zlib.crc32(cafe.encode()):08x}" if folded[cafe.lower()] > 1 else ""
    return f"{OUT}/pages/{cafe}{suffix}.json.gz"


for i, x in enumerate(todo):
    f = page_file(x["cafe"])
    if os.path.exists(f):
        continue
    m = get("/cafe/mainIndx.do?cafeUrl=" + x["cafe"])
    if not m:
        continue
    a = re.search(r'"(/cafe/[^"]*prtnelapse/vscr\.do\?[^"]*)"', m)
    b = re.search(r'"(/cafe/[^"]*bsnsSumry/execute\.do\?[^"]*div=sumry)"', m)
    out = dict(x, prog=a and get(html.unescape(a[1])), sumry=b and get(html.unescape(b[1])))
    if a and out["prog"] is None:
        continue
    gzip.open(f, "wt").write(json.dumps(out, ensure_ascii=False))
    if i % 25 == 0:
        print(time.strftime("%H:%M:%S"), i, len(todo), flush=True)
got = sum(os.path.exists(page_file(x["cafe"])) for x in todo)
print("done", got, "of", len(todo), flush=True)
