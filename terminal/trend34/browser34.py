"""Offline smoke check."""

from playwright.sync_api import sync_playwright
from pathlib import Path
import os, sys, shutil

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or shutil.which("chromium"))
    for width in [1380, 390]:
        p = b.new_page(viewport={"width": width, "height": 900})
        errs = []
        p.on("pageerror", lambda e: errs.append(str(e)))
        p.set_default_timeout(12000)
        p.goto(Path(sys.argv[1]).resolve().as_uri())

        def ready(s):
            p.locator("#panel").get_by_text(s, exact=False).first.wait_for()

        ready("16.26%")
        assert p.locator("#pick").input_value() == "Weekly200"
        for m in range(8):
            p.select_option("#metric", str(m))
        p.select_option("#match", "vol_SPY")
        p.select_option("#cost", "double")
        ready("16.12%")
        p.select_option("#cost", "delay")
        ready("16.61%")
        p.select_option("#cost", "base")
        p.select_option("#univ", "Long")
        p.select_option("#pick", "Long_Band1")
        ready("10.29%")
        p.select_option("#univ", "SP")
        p.select_option("#pick", "T90M10")
        ready("16.30%")
        p.select_option("#state", "bear")
        p.wait_for_timeout(500)
        p.click("#all")
        p.wait_for_timeout(500)
        for fmt in ["csv", "json"]:
            with p.expect_download() as d:
                p.click("#" + fmt)
            assert d.value.path().stat().st_size > 100
        for i in range(1, 9):
            p.locator("#tabs button").nth(i).click()
            p.wait_for_timeout(270)
            assert p.locator("main h2").count() > 0 and p.evaluate(
                "document.documentElement.scrollWidth<=innerWidth"
            ), (i, errs, p.locator("main").inner_text()[:120])
        ready("10,000")
        ready("JNPR")
        assert not errs, errs
        print("PASS", width, "nine tabs, filters, cost, downloads and new data")
        p.close()
    b.close()
