"""Browser test: landing (desktop + mobile), nav links, register -> dashboard,
login errors, auth redirect, 404, keyboard focus, console errors.

OUT OF DATE as of the fix/audit-and-landing merge (roadmap step 2.4). It was
written against the auth pages and `lib/api.ts` that the merge deleted, so it
still expects the `fm_token` localStorage key and the old AuthForm markup. The
app now stores its token via `lib/auth-context.tsx` (`token`, in localStorage
and a cookie) and serves /login, /register and /dashboard from the pages that
were already on main. Rewritten in Phase 6 as the full-flow Playwright test;
do not rely on it before then.
"""
import sys, time
from playwright.sync_api import sync_playwright

WEB = "http://localhost:3000"
import os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "screenshots")
os.makedirs(OUT, exist_ok=True)
results = []
console_errors = []


def check(name, cond, detail=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"  -> {detail}"))


with sync_playwright() as p:
    b = p.chromium.launch()

    # ---------- Desktop landing
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    page.on("console", lambda m: m.type == "error" and console_errors.append(m.text))
    page.on("pageerror", lambda e: console_errors.append(str(e)))
    page.goto(WEB)
    page.wait_for_timeout(3300)  # let the invoice animation finish
    page.screenshot(path=f"{OUT}/landing-desktop-hero.png")
    page.screenshot(path=f"{OUT}/landing-desktop-full.png", full_page=True)
    check("landing h1 present", page.locator("h1").inner_text().startswith("From first brief"))
    check("title set", "Freelance Manager" in page.title(), page.title())
    check("paid stamp visible after animation",
          float(page.locator(".invoice-stamp").evaluate("e => getComputedStyle(e).opacity")) > 0.9)
    overflow = page.evaluate("document.documentElement.scrollWidth > window.innerWidth")
    check("no horizontal overflow (desktop)", not overflow)
    imgs_without_alt = page.evaluate("[...document.images].filter(i=>!i.alt).length")
    check("all images have alt", imgs_without_alt == 0)

    # anchor links
    page.click("text=See how it works")
    page.wait_for_timeout(400)
    check("'See how it works' scrolls to section", page.evaluate("location.hash") == "#how")

    # keyboard focus visible
    page.goto(WEB)
    page.keyboard.press("Tab")
    outline = page.evaluate("getComputedStyle(document.activeElement).outlineStyle")
    check("keyboard focus ring visible", outline not in ("none", ""), outline)

    # every internal link resolves
    hrefs = set(page.eval_on_selector_all("a[href^='/']", "els => els.map(e => e.getAttribute('href'))"))
    for h in sorted(hrefs):
        r = page.request.get(WEB + h)
        check(f"link {h} -> 200", r.status == 200, r.status)

    # ---------- Reduced motion: invoice is fully shown immediately
    rm = b.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    rp = rm.new_page()
    rp.goto(WEB)
    check("reduced motion: stamp shown without animation",
          float(rp.locator(".invoice-stamp").evaluate("e => getComputedStyle(e).opacity")) > 0.9)
    rm.close()

    # ---------- Auth guard
    page.goto(WEB + "/dashboard")
    page.wait_for_url("**/login", timeout=8000, wait_until="commit")
    check("dashboard without session redirects to /login", page.url.endswith("/login"))

    # ---------- Register -> dashboard
    email = f"browser{int(time.time())}@test.com"
    page.goto(WEB + "/register")
    page.screenshot(path=f"{OUT}/register.png")
    page.fill("input[name=fullName]", "Mariam Test")
    page.fill("input[name=email]", email)
    page.fill("input[name=password]", "secret123")
    page.click("button[type=submit]")
    page.wait_for_url("**/dashboard", timeout=8000, wait_until="commit")
    page.wait_for_selector("text=Earned", timeout=8000)
    check("register lands on dashboard", "/dashboard" in page.url)
    check("dashboard greets user", "Hello, Mariam" in page.locator("h1").inner_text())

    # seed some data through the API with the stored token, then reload
    token = page.evaluate("localStorage.getItem('fm_token')")
    api = "http://localhost:3001"
    H = {"Authorization": f"Bearer {token}"}
    c = page.request.post(api + "/clients", headers=H, data={"fullName": "Atlas Café", "company": "Atlas"}).json()
    pr = page.request.post(api + "/projects", headers=H, data={"title": "Café website", "clientId": c["id"], "status": "in_progress", "budget": 1200}).json()
    for st, due, price in [("paid", "2026-12-20", 755), ("sent", "2026-11-20", 360), ("draft", "2026-12-30", 90)]:
        page.request.post(api + "/invoices", headers=H, data={"clientId": c["id"], "projectId": pr["id"], "dueDate": due, "status": st,
                                                               "items": [{"description": "Work", "quantity": 1, "unitPrice": price}]})
    page.reload()
    page.wait_for_selector("text=INV-2026-001", timeout=8000)
    page.screenshot(path=f"{OUT}/dashboard-desktop.png", full_page=True)
    body = page.inner_text("body")
    check("dashboard shows earned 755.00", "755.00" in body)
    check("dashboard shows overdue invoice (auto-flagged)", "Overdue" in body)

    # sign out
    page.click("text=Sign out")
    page.wait_for_url(WEB + "/", timeout=8000, wait_until="commit")
    check("sign out returns to landing and clears token", page.evaluate("localStorage.getItem('fm_token')") is None)

    # ---------- Login errors
    page.goto(WEB + "/login")
    page.fill("input[name=email]", email)
    page.fill("input[name=password]", "wrong-password")
    page.click("button[type=submit]")
    page.wait_for_selector("p[role=alert]", timeout=5000)
    page.screenshot(path=f"{OUT}/login-error.png")
    check("wrong password shows clear error", "don't match" in page.inner_text("p[role=alert]"))
    page.fill("input[name=password]", "secret123")
    page.click("button[type=submit]")
    page.wait_for_url("**/dashboard", timeout=8000, wait_until="commit")
    check("login with correct password works", True)

    # ---------- 404
    r = page.goto(WEB + "/nope")
    check("unknown route -> 404 page", r.status == 404 and "doesn't exist" in page.inner_text("body"))
    ctx.close()

    # ---------- Mobile
    m = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    mp = m.new_page()
    mp.on("pageerror", lambda e: console_errors.append(str(e)))
    mp.goto(WEB)
    mp.wait_for_timeout(3300)
    mp.screenshot(path=f"{OUT}/landing-mobile-hero.png")
    mp.screenshot(path=f"{OUT}/landing-mobile-full.png", full_page=True)
    check("no horizontal overflow (mobile)", not mp.evaluate("document.documentElement.scrollWidth > window.innerWidth"),
          mp.evaluate("document.documentElement.scrollWidth"))
    mp.goto(WEB + "/login")
    mp.screenshot(path=f"{OUT}/login-mobile.png")
    m.close()

    # ---------- API down: friendly error
    d = b.new_context()
    dp = d.new_page()
    dp.route("http://localhost:3001/**", lambda route: route.abort())
    dp.goto(WEB + "/login")
    dp.fill("input[name=email]", "x@y.com")
    dp.fill("input[name=password]", "whatever1")
    dp.click("button[type=submit]")
    dp.wait_for_selector("p[role=alert]", timeout=5000)
    check("API unreachable shows helpful message", "Can't reach the server" in dp.inner_text("p[role=alert]"))
    d.close()
    b.close()

real_errors = [e for e in console_errors if "401" not in e and "ERR_FAILED" not in e and "404" not in e]
check("no JS errors in console", not real_errors, real_errors[:3])
print(f"\n{sum(r for _, r in results)}/{len(results)} passed")
