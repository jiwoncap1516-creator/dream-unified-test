#!/usr/bin/env python3
"""로컬 사전 확인 (390x844) — 2. 아침포장 v45 카드 · 🔍 검색 · 썸네일 확대 · 📋 복사.
screenshots → work/dream-unified-test/shots/pk45_*.png
"""
import http.server, json, os, pathlib, socketserver, threading

_LIB = "/workspace/.pwlibs/root/usr/lib/x86_64-linux-gnu:/workspace/.pwlibs/root/usr/lib"
if os.path.isdir("/workspace/.pwlibs/root/usr/lib/x86_64-linux-gnu"):
    os.environ["LD_LIBRARY_PATH"] = _LIB + (":" + os.environ["LD_LIBRARY_PATH"] if os.environ.get("LD_LIBRARY_PATH") else "")
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent
SHOTS = ROOT / "shots"
SHOTS.mkdir(exist_ok=True)
PORT = 8934
errs, steps = [], []


def step(name, ok, detail=""):
    steps.append({"step": name, "ok": bool(ok), "detail": detail})
    print(("PASS " if ok else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def log_message(self, *a):
        pass


def ov(pg):
    return pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")


def main():
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", PORT), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = ctx.new_page()
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="networkidle")
        pg.wait_for_function("window.__DUT_READY__ === true")
        pg.wait_for_timeout(400)

        # ── 2. 아침포장 (오늘 12/31) ─────────────────────
        pg.click('[data-v="tab2"]')
        pg.wait_for_timeout(500)
        t2 = pg.inner_text("#screen")
        ncard = pg.locator(".v35-pcard").count()
        step("tab2: v45 카드 렌더", ncard > 0, ncard)
        step("tab2: 상단줄(📦 아침포장 · 검색 · ☰ 메뉴)", pg.locator(".v40-sbox #pkQ").count() == 1 and pg.locator(".v35-xbtn").count() == 1, t2.split("\n")[:3])
        step("tab2: 포장 합계줄", pg.locator(".v35-packsum").count() == 1, pg.inner_text(".v35-packsum") if pg.locator(".v35-packsum").count() else "none")
        step("tab2: overflow 0", ov(pg) <= 0, ov(pg))
        pg.screenshot(path=str(SHOTS / "pk45_local_today.png"))

        # 어제(12/30) — 도장 · 카뱅 · 스샷이 있는 날
        pg.click('[data-act="yday"]')
        pg.wait_for_timeout(600)
        stamps = pg.locator(".stamp-wm").count()
        banks = pg.locator(".v42-bank").count()
        thumbs = pg.locator(".v42-thumb").count()
        step("tab2 12/30: 도장(입금완료·발송/킵/바트)", stamps > 0, stamps)
        step("tab2 12/30: 🏦 카뱅 확인 줄", banks > 0, banks)
        step("tab2 12/30: 스샷 썸네일", thumbs > 0, thumbs)
        step("tab2 12/30: overflow 0", ov(pg) <= 0, ov(pg))
        pg.screenshot(path=str(SHOTS / "pk45_local_1230.png"))

        # 🔍 · 📋 위치 — 모든 카드에서 같은 X 인지
        xs = pg.evaluate("""() => {
          const out = [];
          document.querySelectorAll('.v35-pcard').forEach(c => {
            const f = c.querySelector('.pc-find'), k = c.querySelector('.pc-copy');
            if (f) out.push(Math.round(f.getBoundingClientRect().left));
          });
          return out;
        }""")
        step("🔍 아이콘 X 좌표 고정", len(xs) > 1 and len(set(xs)) == 1, sorted(set(xs)))

        # 썸네일 → 확대
        if thumbs:
            pg.locator(".v42-thumb").first.click()
            pg.wait_for_timeout(400)
            step("썸네일 탭 → 확대 라이트박스", pg.locator(".zov .zimg").count() == 1, "")
            pg.screenshot(path=str(SHOTS / "pk45_local_zoom.png"))
            pg.click('.zov .zclose')
            pg.wait_for_timeout(300)
            step("확대 닫기", pg.locator(".zov").count() == 0, "")

        # 📋 복사
        pg.evaluate("window.__copied=''; const o=document.execCommand.bind(document); document.execCommand=function(c){ if(c==='copy'){ window.__copied=document.activeElement && document.activeElement.value; return true;} return o(c); };")
        pg.locator(".pc-copy").first.click()
        pg.wait_for_timeout(400)
        shown = pg.inner_text("#toast")
        step("📋 복사 → 토스트", "복사" in shown, shown)

        # 🔍 → 검색 결과 카드
        pg.locator(".pc-find").first.click()
        pg.wait_for_timeout(600)
        res = pg.locator(".v40-res").count()
        step("🔍 → 검색 결과 화면", res == 1 and "검색 결과" in pg.inner_text("#screen"), pg.inner_text(".v40-rhead") if res else "none")
        step("검색: 구매기록 박스", pg.locator(".v40-hist").count() >= 1, pg.locator(".v40-hist").count())
        step("검색: 정산서 상자 없음", "정산서" not in pg.inner_text(".v40-res"), "")
        step("검색: overflow 0", ov(pg) <= 0, ov(pg))
        pg.screenshot(path=str(SHOTS / "pk45_local_search.png"))
        pg.click('[data-act="v40clear"]')
        pg.wait_for_timeout(400)
        step("✕ 닫기 → 카드 목록 복귀", pg.locator(".v40-res").count() == 0, "")

        # 검색창 직접 입력
        pg.fill("#pkQ", "Meaw")
        pg.wait_for_timeout(600)
        step("검색창 입력 → 결과", "검색 결과" in pg.inner_text("#screen"), pg.inner_text(".v40-rhead") if pg.locator(".v40-rhead").count() else "")
        pg.screenshot(path=str(SHOTS / "pk45_local_search_meaw.png"))
        pg.fill("#pkQ", "")
        pg.wait_for_timeout(400)

        # 포장 체크 토글
        first_key = pg.evaluate("document.querySelector('.v35-pcard').getAttribute('data-key')")
        pg.locator(".v35-pcard .pchk").first.click()
        pg.wait_for_timeout(400)
        cls = pg.evaluate("document.querySelector('.v35-pcard .pchk').className")
        step("포장완료 체크 토글", "on" in cls, cls)

        # 다른 탭 회귀
        for v in ["hub", "tab1", "tab3", "tab4", "tab5"]:
            pg.goto(f"http://127.0.0.1:{PORT}/index.html#{v}", wait_until="networkidle")
            pg.wait_for_timeout(350)
            step(f"{v}: overflow 0", ov(pg) <= 0, ov(pg))
        pg.goto(f"http://127.0.0.1:{PORT}/index.html#tab1", wait_until="networkidle")
        pg.wait_for_timeout(350)
        step("tab1: 하단 버튼 = 정산서", "정산서" in pg.inner_text(".botbar"), pg.inner_text(".botbar").replace("\n", " "))
        pg.screenshot(path=str(SHOTS / "pk45_local_tab1_botbar.png"))
        ctx.close(); b.close()
    srv.shutdown()
    json.dump({"steps": steps, "consoleErrors": errs, "pass": sum(1 for s in steps if s["ok"]), "fail": sum(1 for s in steps if not s["ok"])},
              open(ROOT / "_local_pk45_report.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("PASS", sum(1 for s in steps if s["ok"]), "FAIL", sum(1 for s in steps if not s["ok"]), "ERRORS", len(errs))
    for e in errs[:10]:
        print(" ERR:", e)


if __name__ == "__main__":
    main()
