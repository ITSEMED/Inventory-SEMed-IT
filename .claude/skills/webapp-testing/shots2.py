from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
OUT = r"C:\Users\IT\AppData\Local\Temp\claude\c--Users-IT-Documents-GitHub-Inventory-SEMed-IT\4512d387-9769-4e86-b989-9a44332f36e8\scratchpad"

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()

    page.goto(BASE + "/login")
    page.wait_for_load_state("networkidle")
    page.fill("#lgc-email", "admin@semed.co.th")
    page.fill("#lgc-password", "1234")
    page.click("button[type=submit]")
    page.wait_for_timeout(4000)
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1500)
    print("URL after login:", page.url)
    page.screenshot(path=f"{OUT}/04b-after-login.png")

    page.goto(BASE + "/dashboard")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    page.screenshot(path=f"{OUT}/05-dashboard.png", full_page=True)

    page.goto(BASE + "/assets/computers")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    page.screenshot(path=f"{OUT}/06-assets-computers.png", full_page=False)
    page.screenshot(path=f"{OUT}/06b-assets-computers-full.png", full_page=True)

    page.goto(BASE + "/budget")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    page.screenshot(path=f"{OUT}/07-budget.png", full_page=True)

    page.goto(BASE + "/reports/lifecycle")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    page.screenshot(path=f"{OUT}/08-lifecycle.png", full_page=True)

    page.goto(BASE + "/assets/computers")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1500)
    links = page.locator("a[href*='/assets/item/']")
    count = links.count()
    print("item links found:", count)
    if count > 0:
        href = links.first.get_attribute("href")
        print("item href:", href)
        page.goto(BASE + href)
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1200)
        page.screenshot(path=f"{OUT}/09-item-detail.png", full_page=True)

    # stock detail alt
    page.goto(BASE + "/stock")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1000)
    page.screenshot(path=f"{OUT}/09b-stock-list.png", full_page=False)

    browser.close()
    print("DONE")
