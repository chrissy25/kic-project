"""Run with both local backends and the frontend up (see docs/TRAINING.md)."""

from playwright.sync_api import expect, sync_playwright


def check_estimates(page):
    page.goto("http://127.0.0.1:8180/", wait_until="domcontentloaded")
    submit = page.locator("#submit-btn")
    result = page.locator("#result-content")
    comparison = page.locator("#result-compare")

    def expect_empty():
        expect(page.locator("#result-empty")).to_be_visible()
        expect(result).to_be_hidden()
        expect(comparison).to_be_hidden()
        expect(submit).to_be_enabled()

    # An unchanged vehicle can be compared across backends.
    page.locator('[data-preset="coupe"]').click()
    submit.click()
    expect(result).to_be_visible()
    page.locator("#backend-trigger").click()
    page.locator("#backend-opt-1").click()
    submit.click()
    expect(comparison).to_contain_text("Vergleich zu")

    page.locator('[data-preset="suv"]').click()
    expect_empty()
    submit.click()
    expect(result).to_be_visible()
    expect(comparison).to_be_hidden()
    page.locator("#milage").fill("0")
    expect_empty()
    submit.click()
    expect(result).to_be_visible()
    page.locator("#milage").fill("")
    expect_empty()

    # Let the previous vehicle's response arrive after a new estimate.
    pending = []
    page.route("**/predict", pending.append, times=1)
    page.locator('[data-preset="coupe"]').click()
    with page.expect_request("**/predict"):
        submit.click()
    expect(page.locator("#result-loading")).to_be_visible()
    page.locator('[data-preset="suv"]').click()
    expect_empty()
    submit.click()
    expect(result).to_be_visible()
    price = page.locator("#predicted-price").inner_text()
    with page.expect_response("**/predict") as delayed:
        pending[0].fulfill(
            json={"predicted_price": 1, "model_name": "Stale", "latency_ms": 1},
            headers={"Access-Control-Allow-Origin": "http://127.0.0.1:8180"},
        )
    delayed.value.finished()
    page.evaluate("() => new Promise(requestAnimationFrame)")
    expect(page.locator("#predicted-price")).to_have_text(price)
    expect(page.locator("#meta-backend")).not_to_have_text("Stale")


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            check_estimates(browser.new_page(reduced_motion="reduce"))
        finally:
            browser.close()
    print("Preisvergleich und Fahrzeugwechsel erfolgreich geprüft.")
