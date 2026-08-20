from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
OUT = r"C:\Users\IT\AppData\Local\Temp\claude\c--Users-IT-Documents-GitHub-Inventory-SEMed-IT\4512d387-9769-4e86-b989-9a44332f36e8\scratchpad"

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={"width": 375, "height": 812})
    page = ctx.new_page()

    page.goto(BASE + "/report-issue")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(600)
    page.screenshot(path=f"{OUT}/11-report-issue-mobile.png")

    page.goto(BASE + "/login")
    page.wait_for_load_state("networkidle")
    page.fill("#lgc-email", "admin@semed.co.th")
    page.fill("#lgc-password", "1234")
    page.click("button[type=submit]")
    page.wait_for_timeout(4000)
    page.wait_for_load_state("networkidle")
    page.goto(BASE + "/assets/computers")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    page.screenshot(path=f"{OUT}/12-assets-computers-mobile.png")

    page.goto(BASE + "/dashboard")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1000)
    page.screenshot(path=f"{OUT}/13-dashboard-mobile.png")

    browser.close()
    print("DONE")
