"""Offline smoke test for the exported dashboard."""

import sys, os, shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path=os.getenv("CHROMIUM_PATH") or shutil.which("chromium")
    )
    for width in (1366, 390):
        p = b.new_page(viewport={"width": width, "height": 900})
        errors = []
        p.on("pageerror", lambda err: errors.append(str(err)))
        p.set_default_timeout(12000)
        p.goto(Path(sys.argv[1]).resolve().as_uri())
        p.locator("progress").wait_for()
        assert p.locator("#acct option").count() == 20
        p.select_option("#acct", "Band1_2")
        p.select_option("#bench", "SPY_2")
        p.fill("#start", "2026-12-28")
        for k in range(12):
            p.locator("nav button").nth(k).click()
            assert p.locator("article").count() and p.evaluate(
                "document.documentElement.scrollWidth<=innerWidth"
            )
        p.select_option("#kind", "RECONSTRUCTED")
        for fmt in ("json", "csv"):
            with p.expect_download() as download:
                p.click("#" + fmt)
            assert download.value.suggested_filename.endswith("." + fmt)
        p.locator("nav button").nth(12).click()
        if p.locator("iframe").count():
            old = p.frame_locator("iframe")
            old.locator("#panel").get_by_text("16.26%", exact=False).first.wait_for()
            old.locator("#cost").select_option("double")
            old.locator("#panel").get_by_text("16.12%", exact=False).first.wait_for()
            print(width, "history OK")
        p.locator("#archive button").click()
        assert not errors, errors
        print(width, "12 sections, filters and exports OK")
        p.close()
    b.close()
