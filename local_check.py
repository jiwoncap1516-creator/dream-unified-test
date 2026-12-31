#!/usr/bin/env python3
"""Local sanity check (390x844) for dream-unified-test — screenshots to work/dream-unified-test/shots/."""
import http.server, json, os, pathlib, socketserver, threading, sys

_LIB = "/workspace/.pwlibs/root/usr/lib/x86_64-linux-gnu:/workspace/.pwlibs/root/usr/lib"
if os.path.isdir("/workspace/.pwlibs/root/usr/lib/x86_64-linux-gnu"):
    os.environ["LD_LIBRARY_PATH"] = _LIB + (":" + os.environ["LD_LIBRARY_PATH"] if os.environ.get("LD_LIBRARY_PATH") else "")
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent
SHOTS = ROOT / "shots"
SHOTS.mkdir(exist_ok=True)
PORT = 8931


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def log_message(self, *a):
        pass


def main():
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", PORT), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    errors = []
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="networkidle")
        pg.wait_for_timeout(400)
        pg.screenshot(path=str(SHOTS / "_local_hub.png"))
        print("hub overflow", pg.evaluate("document.documentElement.scrollWidth"), pg.evaluate("document.body.innerText.slice(0,200)"))
        # tab1
        pg.click('[data-v="tab1"]')
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(SHOTS / "_local_tab1.png"))
        print("tab1 overflow", pg.evaluate("document.documentElement.scrollWidth"))
        # add sale
        pg.fill("#v2Tt", "테스트틱톡")
        pg.fill("#v2Fb", "Test Face")
        pg.fill("#v2Amt", "8=8000")
        pg.click('[data-act="addsale"]')
        pg.wait_for_timeout(300)
        print("after add:", pg.evaluate("document.querySelector('.slimbar').innerText"))
        # tab2
        pg.click('[data-act="go"][data-v="hub"]')
        pg.wait_for_timeout(200)
        pg.click('[data-v="tab2"]')
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(SHOTS / "_local_tab2.png"))
        print("tab2 has new cust:", pg.evaluate("document.body.innerText.includes('Test Face')"), pg.evaluate("document.querySelector('.psum').innerText"))
        # toggle first pack card
        pg.click('.pkring')
        pg.wait_for_timeout(200)
        pg.click('.badge')
        pg.wait_for_timeout(200)
        print("tab2 after toggles:", pg.evaluate("document.querySelector('.psum').innerText"))
        # back to tab1 check sync
        pg.goto(f"http://127.0.0.1:{PORT}/index.html#tab1", wait_until="networkidle")
        pg.wait_for_timeout(300)
        print("tab1 after tab2 toggles:", pg.evaluate("document.querySelector('.split').innerText").replace("\n", " | "))
        pg.click('[data-act="sub1"][data-s="cust"]')
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(SHOTS / "_local_tab1cust.png"))
        # tab3
        pg.goto(f"http://127.0.0.1:{PORT}/index.html#tab3", wait_until="networkidle")
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(SHOTS / "_local_tab3.png"))
        # tab4
        pg.goto(f"http://127.0.0.1:{PORT}/index.html#tab4", wait_until="networkidle")
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(SHOTS / "_local_tab4.png"))
        # tab5 locked
        pg.goto(f"http://127.0.0.1:{PORT}/index.html#tab5", wait_until="networkidle")
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(SHOTS / "_local_tab5_locked.png"))
        pg.click('[data-act="pin"]')
        pg.wait_for_timeout(200)
        pg.fill("#pinIn", "3535")
        pg.click('[data-act="pinauth"]')
        pg.wait_for_timeout(400)
        pg.screenshot(path=str(SHOTS / "_local_tab5_owner.png"))
        print("tab5 owner text:", pg.evaluate("document.body.innerText.slice(0,300).replace(/\\n/g,' ')"))
        print("overflow final", pg.evaluate("document.documentElement.scrollWidth"))
        b.close()
    srv.shutdown()
    print("CONSOLE ERRORS:", len(errors))
    for e in errors[:20]:
        print(" ERR:", e)


if __name__ == "__main__":
    main()
