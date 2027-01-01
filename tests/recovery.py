"""Fresh-profile browser recovery and layout checks. Synthetic data only."""
import argparse
import os
from pathlib import Path
from threading import Thread
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from browser import button, find, make_server, width


def check(engine, url, directory):
    options = {}
    if engine.name == "chromium" and os.environ.get("CHROMIUM"):
        options["executable_path"] = os.environ["CHROMIUM"]
    browser = engine.launch(**options)
    errors = []
    first = browser.new_context(timezone_id="Europe/Madrid")
    page = first.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)
    expect(page.locator("#add")).to_be_enabled()
    page.click("#demo")
    find(page, "¿Dónde dejé el adaptador?")
    for size in (320, 390, 1280):
        page.set_viewport_size({"width": size, "height": 844})
        width(page)
        page.screenshot(path=directory / f"{engine.name}-{size}.png", full_page=True)
    page.locator(".card").first.click()
    button(page, "Cerrar")
    find(page, "¿Dónde estaba antes del viaje?")
    expect(page.locator(".card")).to_contain_text("robot")
    page.click("#demo")
    page.click("#add")
    page.fill("#memo", "Prueba de interrupción")
    expect(page.locator("#draftStatus")).to_contain_text("Borrador guardado")
    page.close()
    page = first.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)
    page.click("#drafts button")
    expect(page.locator("#memo")).to_have_value("Prueba de interrupción")
    page.click("#save")
    expect(page.locator(".card")).to_have_count(1)
    page.click("#info")
    with page.expect_download() as save:
        button(page, "Exportar cuaderno")
    copy = directory / f"{engine.name}-synthetic.json"
    save.value.save_as(copy)
    first.close()

    clean = browser.new_context(timezone_id="Asia/Colombo")
    page = clean.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)
    expect(page.locator("#add")).to_be_enabled()
    expect(page.locator(".card")).to_have_count(0)
    page.click("#info")
    page.locator("#restore").set_input_files(copy)
    button(page, "Importar versiones")
    expect(page.locator(".card")).to_contain_text("Prueba de interrupción")
    page.reload()
    expect(page.locator(".card")).to_have_count(1)
    assert not errors, errors
    clean.close()
    browser.close()
    print("PASS", engine.name, "recovery, three viewport widths, two time zones")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, help="New directory for synthetic screenshots and backups")
    options = parser.parse_args()
    with TemporaryDirectory() as work, make_server(0) as server:
        output = options.out or Path(work) / "screens"
        output.mkdir(parents=True, exist_ok=False)
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                for engine in (pw.chromium, pw.webkit):
                    check(engine, f"http://127.0.0.1:{server.server_port}/", output)
        finally:
            server.shutdown()
