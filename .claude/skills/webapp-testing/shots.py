from playwright.sync_api import sync_playwright
import time

BASE = "http://localhost:3000"
OUT = r"C:\Users\IT\AppData\Local\Temp\claude\c--Users-IT-Documents-GitHub-Inventory-SEMed-IT\4512d387-9769-4e86-b989-9a44332f36e8\scratchpad"

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()

    # login page (dark, unauthenticated)
    page.goto(BASE + "/login")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(800)
    page.screenshot(path=f"{OUT}/01-login.png")

    # public service page
    page.goto(BASE + "/service")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(500)
    page.screenshot(path=f"{OUT}/02-service.png", full_page=True)

    # public report-issue page
    try:
        page.goto(BASE + "/report-issue")
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(500)
        page.screenshot(path=f"{OUT}/03-report-issue.png", full_page=True)
    except Exception as e:
        print("report-issue failed", e)

    # login
    page.goto(BASE + "/login")
    page.wait_for_load_state("networkidle")
    page.fill("#lgc-email", "admin@semed.co.th")
    page.fill("#lgc-password", "1234")
    page.click("button[type=submit]")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1500)
    page.screenshot(path=f"{OUT}/04-after-login.png")
    print("URL after login:", page.url)

    # dashboard
    page.goto(BASE + "/dashboard")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1000)
    page.screenshot(path=f"{OUT}/05-dashboard.png", full_page=True)

    # assets/computers
    page.goto(BASE + "/assets/computers")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    page.screenshot(path=f"{OUT}/06-assets-computers.png", full_page=False)

    # budget
    page.goto(BASE + "/budget")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    page.screenshot(path=f"{OUT}/07-budget.png", full_page=True)

    # reports/lifecycle
    try:
        page.goto(BASE + "/reports/lifecycle")
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1200)
        page.screenshot(path=f"{OUT}/08-lifecycle.png", full_page=True)
    except Exception as e:
        print("lifecycle failed", e)

    # a stock/item detail page - try to find one from assets/computers first row
    page.goto(BASE + "/assets/computers")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1000)
    try:
        link = page.locator("a[href*='/assets/item/']").first
        href = link.get_attribute("href")
        print("item href:", href)
        page.goto(BASE + href)
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1000)
        page.screenshot(path=f"{OUT}/09-item-detail.png", full_page=True)
    except Exception as e:
        print("item detail failed", e)

    # light mode toggle test on dashboard
    page.goto(BASE + "/dashboard")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(800)
    try:
        toggle = page.locator("button[aria-label*='ธีม'], button[aria-label*='theme' i]").first
        toggle.click()
        page.wait_for_timeout(600)
        page.screenshot(path=f"{OUT}/10-dashboard-light.png", full_page=True)
    except Exception as e:
        print("theme toggle failed", e)

    browser.close()
    print("DONE")
