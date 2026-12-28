from playwright.sync_api import sync_playwright
from pathlib import Path
import sys, os

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
    for w in [1380, 390]:
        p = b.new_page(viewport=dict(width=w, height=910))
        p.set_default_timeout(8000)
        err = []
        p.on("pageerror", lambda e: err.append(str(e)))
        p.on("console", lambda e: print(e.text[:150]) if e.type == "error" else None)
        p.goto(Path(sys.argv[1]).resolve().as_uri())
        p.wait_for_timeout(1500)
        print(w, err, p.locator("#panel").inner_text()[:120], flush=True)

        assert "9.72%" in p.locator(".stats").first.inner_text()
        p.locator("#plot").hover()
        assert "M35" in p.locator("#hover").inner_text()
        for k in range(8):
            p.locator("#metric").select_option(str(k))
        p.locator("#match").select_option("vol_SPY")
        p.wait_for_timeout(300)
        for k in ["double", "delay", "triple", "base"]:
            p.locator("#cost").select_option(k)
            p.wait_for_timeout(400)
        for u in ["Long", "Bridge", "NDX", "SP"]:
            p.locator("#univ").select_option(u)
            p.wait_for_timeout(300)
        p.locator("#family").select_option("多策略")
        p.locator("#pick").select_option("B")
        p.wait_for_timeout(200)
        p.locator("#state").select_option("bear")
        p.wait_for_timeout(200)
        p.locator("#all").click()
        p.wait_for_timeout(200)
        for fmt in ["csv", "json"]:
            with p.expect_download() as dl:
                p.locator("#" + fmt).click()
            assert dl.value.path().stat().st_size > 200
        for i in range(1, 8):
            p.locator("#tabs button").nth(i).click()
            p.wait_for_timeout(120)
            assert p.locator("main h2").count() and p.evaluate(
                "document.documentElement.scrollWidth<=innerWidth"
            ), (i, err)
            if i == 7:
                assert "JNPR" in p.locator("main").inner_text()
            if i == 5:
                p.locator("#mcPick").select_option("D")
        print(
            "PASS | width",
            w,
            "| all tabs, charts, filters, both downloads | page errors",
            err,
            flush=True,
        )
        assert not err
        p.close()
    b.close()
