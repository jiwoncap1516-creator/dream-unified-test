#!/usr/bin/env python3
"""Clean 390x844 @2x screenshots of the live app: hub, tab1, tab2, tab5(owner)."""
import os, pathlib
_LIB = "/workspace/.pwlibs/root/usr/lib/x86_64-linux-gnu:/workspace/.pwlibs/root/usr/lib"
if os.path.isdir("/workspace/.pwlibs/root/usr/lib/x86_64-linux-gnu"):
    os.environ["LD_LIBRARY_PATH"] = _LIB + (":" + os.environ["LD_LIBRARY_PATH"] if os.environ.get("LD_LIBRARY_PATH") else "")
from playwright.sync_api import sync_playwright
URL = "https://jiwoncap1516-creator.github.io/dream-unified-test/"
SHOTS = pathlib.Path(__file__).resolve().parent / "shots"
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = ctx.new_page()
    errs = []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL, wait_until="networkidle"); pg.wait_for_function("window.__DUT_READY__ === true"); pg.wait_for_timeout(2400)
    pg.screenshot(path=str(SHOTS / "live_hub_390.png"))
    pg.click('.mcard[data-v="tab1"]'); pg.wait_for_timeout(2300)
    pg.screenshot(path=str(SHOTS / "live_tab1_390.png"))
    pg.click('.slimbar .menub[data-v="hub"]'); pg.wait_for_timeout(300)
    pg.click('.mcard[data-v="tab2"]'); pg.wait_for_timeout(2300)
    pg.screenshot(path=str(SHOTS / "live_tab2_390.png"))
    pg.click('.packtop .menub[data-v="hub"]'); pg.wait_for_timeout(300)
    pg.click('.mcard[data-v="tab5"]'); pg.wait_for_timeout(300)
    pg.click('.lockpanel [data-act="pin"]'); pg.wait_for_timeout(300)
    pg.fill("#pinIn", "3535"); pg.click('[data-act="pinauth"]'); pg.wait_for_timeout(2300)
    pg.screenshot(path=str(SHOTS / "live_tab5_owner_390.png"))
    # restore staff mode state for clean start next time
    pg.click('.modebar .obtn[data-act="lockbtn"]'); pg.wait_for_timeout(300)
    print("clean shots done · console errors", len(errs))
    b.close()
