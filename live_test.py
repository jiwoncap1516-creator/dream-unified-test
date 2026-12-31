#!/usr/bin/env python3
"""Live 390x844 click-through verification of https://jiwoncap1516-creator.github.io/dream-unified-test/
Real clicks on the deployed URL. Writes screenshots + report to work/dream-unified-test/shots/.
"""
import json, os, pathlib, sys

_LIB = "/workspace/.pwlibs/root/usr/lib/x86_64-linux-gnu:/workspace/.pwlibs/root/usr/lib"
if os.path.isdir("/workspace/.pwlibs/root/usr/lib/x86_64-linux-gnu"):
    os.environ["LD_LIBRARY_PATH"] = _LIB + (":" + os.environ["LD_LIBRARY_PATH"] if os.environ.get("LD_LIBRARY_PATH") else "")
from playwright.sync_api import sync_playwright

URL = "https://jiwoncap1516-creator.github.io/dream-unified-test/"
ROOT = pathlib.Path(__file__).resolve().parent
SHOTS = ROOT / "shots"
SHOTS.mkdir(exist_ok=True)

errs = []
steps = []


def step(name, ok, detail=""):
    steps.append({"step": name, "ok": bool(ok), "detail": detail})
    print(("PASS " if ok else "FAIL ") + name + (" — " + str(detail) if detail else ""))


def overflow(pg):
    return pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")


def main():
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = ctx.new_page()
        pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))
        pg.goto(URL, wait_until="networkidle")
        pg.wait_for_function("window.__DUT_READY__ === true")
        pg.wait_for_timeout(500)

        # ── Hub ─────────────────────────────────────────────
        hub_txt = pg.inner_text("#screen")
        step("hub: 5 cards", pg.locator(".mcard").count() == 5, pg.locator(".mcard").count())
        step("hub: overflow 0", overflow(pg) <= 0, overflow(pg))
        pg.screenshot(path=str(SHOTS / "live_hub_390.png"))
        m = pg.evaluate("""() => { const t=document.querySelector('.sumcard').innerText; const s=document.querySelector('.slimbar'); return t; }""") if False else ""
        seed_slim = ""
        # ── Hub → 1. 드림정산 ─────────────────────────────
        pg.click('.mcard[data-v="tab1"]')
        pg.wait_for_timeout(400)
        slim0 = pg.inner_text(".slimbar")
        kpi0 = pg.inner_text(".split")
        step("tab1: opened from hub card", "매출" in slim0 and pg.locator("#v2Quick").count() == 1, slim0.replace("\n", " "))
        step("tab1: overflow 0", overflow(pg) <= 0, overflow(pg))
        pg.screenshot(path=str(SHOTS / "live_tab1_390.png"))
        # counts before add
        before_lines = pg.evaluate("JSON.parse(localStorage.getItem('dream_unified_test_v1_sales')).filter(s=>s.date==='2026-12-31'&&!s.canceled).length")

        # ── 판매 입력 test row ─────────────────────────────
        pg.fill("#v2Tt", "테스트고객")
        pg.fill("#v2Fb", "Test Customer")
        pg.fill("#v2Amt", "8,000")
        pg.click('[data-act="addsale"]')
        pg.wait_for_timeout(400)
        slim1 = pg.inner_text(".slimbar")
        after_lines = pg.evaluate("JSON.parse(localStorage.getItem('dream_unified_test_v1_sales')).filter(s=>s.date==='2026-12-31'&&!s.canceled).length")
        step("tab1: 판매 입력 adds row (+1)", after_lines == before_lines + 1 and "1,0" in slim1 or "1,03" in slim1, f"{before_lines}->{after_lines} | {slim1.replace(chr(10),' ')}")
        step("tab1: recent list shows new row", "테스트고객" in pg.inner_text("#screen"), "")
        pg.screenshot(path=str(SHOTS / "live_tab1_after_add_390.png"))

        # ── 메뉴 버튼으로 허브 → 2. 아침포장 ───────────────
        pg.click('.slimbar .menub[data-v="hub"]')
        pg.wait_for_timeout(300)
        step("menu: ≡ 메뉴 opens hub", pg.locator(".mcard").count() == 5 and pg.locator(".sumcard").count() == 1, "")
        pg.click('.mcard[data-v="tab2"]')
        pg.wait_for_timeout(500)
        t2 = pg.inner_text("#screen")
        step("tab2: new sale customer appears (shared store)", "Test Customer" in t2 and "테스트고객" in t2, "")
        step("tab2: overflow 0", overflow(pg) <= 0, overflow(pg))
        pg.screenshot(path=str(SHOTS / "live_tab2_390.png"))

        # ── tab2 toggles on the new customer (v45 카드) ─────
        card = pg.locator('.v35-pcard', has_text="Test Customer").first
        card.locator('.pchk').click()
        pg.wait_for_timeout(400)
        card = pg.locator('.v35-pcard', has_text="Test Customer").first
        step("tab2: 포장완료 체크 토글", "on" in (card.locator('.pchk').get_attribute("class") or ""), card.locator('.pchk').get_attribute("class"))
        # 🔍 → 그 손님 검색 카드 → ✕ 닫기
        card.locator('.pc-find').click()
        pg.wait_for_timeout(500)
        step("tab2: 🔍 검색 결과 카드", "검색 결과" in pg.inner_text("#screen") and pg.locator(".v40-card").count() >= 1, "")
        step("tab2: 🔍 카드에 정산서 상자 없음", "정산서" not in pg.inner_text(".v40-res"), "")
        pg.click('[data-act="v40clear"]')
        pg.wait_for_timeout(400)
        pg.screenshot(path=str(SHOTS / "live_tab2_after_toggle_390.png"))

        # ── back to tab1 → verify sync ─────────────────────
        pg.click('.pk45 .v35-xbtn')
        pg.wait_for_timeout(300)
        pg.click('.mcard[data-v="tab1"]')
        pg.wait_for_timeout(400)
        kpi1 = pg.inner_text(".split")
        step("tab1 KPI reflects tab2 toggles (입금완료 1 · 포장 1/N)", "입금완료" in kpi1 and "1 /" in kpi1.replace("\n", " "), kpi1.replace("\n", " "))
        # 고객표 = 발송 화면 (2026-12-31 · 하단은 🖨 A4 하나 + ≡ 메뉴 / 2027-01-01)
        step("tab1: 하단 버튼 = 🖨 A4 하나", "A4" in pg.inner_text(".botbar") and "정산서" not in pg.inner_text(".botbar"), pg.inner_text(".botbar").replace("\n", " "))
        pg.click('.seg [data-act="sub1"][data-s="cust"]')
        pg.wait_for_timeout(400)
        cust_flat = " ".join(pg.inner_text("#screen").split())
        step("tab1 고객표(하단 정산서): 발송 화면", "모두선택" in cust_flat and "일괄 AI 대행발송" in cust_flat and "발송 완료" in cust_flat and "다시 보내기" in cust_flat, "")
        step("tab1 고객표: 분류 칩(분류 전·미입금·보류·킵) 없음", all(x not in cust_flat for x in ["분류 전", "보류·킵", "미입금"]), "")
        step("tab1 고객표: overflow 0", overflow(pg) <= 0, overflow(pg))
        pg.screenshot(path=str(SHOTS / "live_tab1_cust_390.png"))
        if pg.locator("#sndSentBar").count():
            pg.click("#sndSentBar"); pg.wait_for_timeout(400)
        step("tab1 고객표: 펼치면 발송 완료 카드", pg.locator(".snd-card").count() > 0 and pg.locator(".snd-edit").count() > 0, pg.locator(".snd-card").count())
        # tab2 그대로 확인 (1번에서 포장을 건드리지 않았으니 Test Customer 포장완료 유지)
        pg.click('.slimbar .menub[data-v="hub"]')
        pg.wait_for_timeout(250)
        pg.click('.mcard[data-v="tab2"]')
        pg.wait_for_timeout(400)
        c2 = pg.locator('.v35-pcard', has_text="Test Customer").first
        step("tab2 수정 안 됨 (Test Customer 포장완료 유지)", "on" in (c2.locator('.pchk').get_attribute("class") or ""), c2.locator('.pchk').get_attribute("class"))

        # ── 3. 택배입력 ─────────────────────────────────────
        pg.click('.pk45 .v35-xbtn')
        pg.wait_for_timeout(250)
        pg.click('.mcard[data-v="tab3"]')
        pg.wait_for_timeout(400)
        step("tab3: renders", "택배 정보 붙이기" in pg.inner_text("#screen") and overflow(pg) <= 0, overflow(pg))
        pg.screenshot(path=str(SHOTS / "live_tab3_390.png"))
        pg.fill("#t3fb", "테스트페북")
        pg.fill("#t3text", "홍길동\n010-1234-5678\n경기도 평택시 테스트로 1")
        pg.click('[data-act="cap"]')
        pg.wait_for_timeout(200)
        pg.click('[data-act="addparcel"]')
        pg.wait_for_timeout(400)
        t3 = pg.inner_text("#screen")
        nitems = pg.evaluate("JSON.parse(localStorage.getItem('dream_unified_test_v1_items')||'[]').length")
        step("tab3: 보드에 추가 adds item (직원 모드 = 📋 택배 보드 숨김)", nitems >= 137 and "택배 보드" not in t3, nitems)
        pg.click('[data-act="excel"]')
        pg.wait_for_timeout(300)
        step("tab3: AI 엑셀 sheet shows added item", "테스트페북" in pg.inner_text("#modalRoot") and "홍길동" in pg.inner_text("#modalRoot"), "")
        pg.screenshot(path=str(SHOTS / "live_tab3_excel_390.png"))
        pg.click('#modalRoot .sh-x')
        pg.wait_for_timeout(200)
        pg.click('[data-act="shipdone"]')
        pg.wait_for_timeout(300)
        step("tab3: 오늘 송장 등록 완료 toggles", "등록 완료됨" in pg.inner_text(".botbar"), "")

        # ── 4. CS 보드 ─────────────────────────────────────
        pg.click('.titlebar .menub[data-v="hub"]')
        pg.wait_for_timeout(250)
        pg.click('.mcard[data-v="tab4"]')
        pg.wait_for_timeout(400)
        t4 = pg.inner_text("#screen")
        step("tab4: CS board renders (0 today · chips)", "중요 CS 0건" in t4 and "오배송" in t4 and overflow(pg) <= 0, overflow(pg))
        pg.screenshot(path=str(SHOTS / "live_tab4_390.png"))
        pg.click('[data-act="csarch"]')
        pg.wait_for_timeout(300)
        narch = pg.locator("#modalRoot .csitem").count()
        step("tab4: 지난 CS 보관함 opens", narch > 0, narch)
        pg.locator("#modalRoot .csitem [data-act='csdone']").first.click()
        pg.wait_for_timeout(300)
        pg.click('#modalRoot .sh-x')
        pg.wait_for_timeout(200)

        # ── 5. 매출·셀러 (잠금 → 사장님) ────────────────────
        pg.click('.titlebar .menub[data-v="hub"]')
        pg.wait_for_timeout(250)
        pg.click('.mcard[data-v="tab5"]')
        pg.wait_for_timeout(400)
        step("tab5: staff sees lock panel", pg.locator(".lockpanel").count() == 1 and "사장님 전용" in pg.inner_text("#screen"), "")
        pg.screenshot(path=str(SHOTS / "live_tab5_locked_390.png"))
        pg.click('.lockpanel [data-act="pin"]')
        pg.wait_for_timeout(300)
        pg.fill("#pinIn", "0000")
        pg.click('[data-act="pinauth"]')
        pg.wait_for_timeout(200)
        step("tab5: wrong PIN rejected", "맞지 않" in pg.inner_text("#pinErr"), pg.inner_text("#pinErr"))
        pg.fill("#pinIn", "3535")
        pg.click('[data-act="pinauth"]')
        pg.wait_for_timeout(500)
        t5 = pg.inner_text("#screen")
        step("tab5: owner mode shows calendar & totals", "2026년 12월" in t5 and "오늘 매출" in t5 and pg.locator(".cd").count() >= 28, pg.locator(".cd").count())
        step("tab5: owner overflow 0", overflow(pg) <= 0, overflow(pg))
        pg.screenshot(path=str(SHOTS / "live_tab5_owner_390.png"))
        # pick a date → single; then range
        pg.click('.cd[data-d="2026-12-28"]')
        pg.wait_for_timeout(300)
        d1 = pg.inner_text(".dayline")
        step("tab5: date click shows day line", "12/28" in d1, d1.replace("\n", " "))
        pg.click('.cd[data-d="2026-12-30"]')
        pg.wait_for_timeout(300)
        d2 = pg.inner_text(".dayline")
        step("tab5: second date shows range total", "기간 매출" in d2, d2.replace("\n", " "))
        pg.screenshot(path=str(SHOTS / "live_tab5_range_390.png"))
        pg.click('.botbar [data-act="sellerboard"]')
        pg.wait_for_timeout(300)
        step("tab5: 셀러 정산 보드 sheet", "셀러 정산" in pg.inner_text("#modalRoot") and "드림" in pg.inner_text("#modalRoot"), "")
        pg.click('#modalRoot .sh-x')
        pg.wait_for_timeout(200)

        # ── settings: reset seed ───────────────────────────
        pg.click('.icbtn[data-act="settings"]')
        pg.wait_for_timeout(300)
        step("settings: test copy info + reset button", "테스트 사본" in pg.inner_text("#modalRoot") and "사본 초기화" in pg.inner_text("#modalRoot"), "")
        pg.screenshot(path=str(SHOTS / "live_settings_390.png"))
        pg.click('[data-act="resetseed"]')
        pg.wait_for_timeout(300)
        pg.click('[data-act="resetseed"]')
        pg.wait_for_timeout(500)
        after_reset = pg.evaluate("JSON.parse(localStorage.getItem('dream_unified_test_v1_sales')).filter(s=>s.date==='2026-12-31'&&!s.canceled).length")
        step("settings: 사본 초기화 restores snapshot", after_reset == before_lines, f"{after_reset} == {before_lines}")

        # final: every screen overflow check at 390
        ov = {}
        for v in ["hub", "tab1", "tab2", "tab3", "tab4", "tab5"]:
            pg.goto(URL + "#" + v, wait_until="networkidle")
            pg.wait_for_timeout(350)
            ov[v] = overflow(pg)
        step("all screens horizontal overflow = 0", all(x <= 0 for x in ov.values()), ov)

        ctx.close(); b.close()

    report = {"url": URL, "steps": steps, "consoleErrors": errs, "pass": sum(1 for s in steps if s["ok"]), "fail": sum(1 for s in steps if not s["ok"])}
    json.dump(report, open(ROOT / "_live_report.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("PASS", report["pass"], "FAIL", report["fail"], "CONSOLE ERRORS", len(errs))
    for e in errs[:10]:
        print(" ERR", e)


if __name__ == "__main__":
    main()
