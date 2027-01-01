"""Private on-device notebook smoke tests. Requires Python Playwright, Chromium.

CHROMIUM=/path/to/chromium python3 tests/browser.py [path/to/standalone.html]
Never uses real microphones, glasses, credentials, or remote endpoints.
"""
import base64
import json
import os
import sys
from datetime import datetime
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from serve import make_server

BRIDGE = """
window.testRequests = [];
window.webkit = {messageHandlers: {wearables: {
  postMessage(body) {
    window.testRequests.push(body.action);
    if (body.action === "photo") window.photoRequest = body;
    if (body.action !== "embed") return;
    // Controlled fixture vectors, not a model-quality evaluation.
    const vector = /pasaporte|itinerario/i.test(body.text) ? [1,0] : [0,1];
    window.dispatchEvent(new CustomEvent("wearables:embedding", {
      detail:{...body, provider:"fixture", model:"fixture", dimensions:vector.length, vector}
    }));
  }
}}};
window.givePhoto = (valid=true) => {
  const c=document.createElement("canvas");
  c.width=1600; c.height=120;
  const asset=valid ? c.toDataURL("image/jpeg") : "data:text/html;base64,NA==";
  window.dispatchEvent(new CustomEvent("wearables:capture", {
    detail:{...window.photoRequest,source:"glasses",kind:"photo",id:crypto.randomUUID(),
            occurredAt:"2026-03-26T14:00:00Z",asset}
  }));
}
"""


def width(page):
    assert page.evaluate("""() => {
      const d=document.documentElement, m=document.querySelector('dialog');
      return d.scrollWidth<=innerWidth+1&&(!m.open||m.scrollWidth<=m.clientWidth+1);
    }"""), (page.viewport_size, "content overflow")


def button(page, title):
    page.get_by_role("button", name=title, exact=True).click()


def find(page, query):
    page.fill("#q", query)
    page.click("#lookup button")
    expect(page.locator("#count")).not_to_have_text("Buscando…")


def test_notebook(browser, url, native):
    ctx = browser.new_context(viewport={"width": 320, "height": 760}, timezone_id="Europe/Madrid")
    page = ctx.new_page()
    page.set_default_timeout(4500)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    outside = []

    def local_only(route):
        if route.request.url.startswith(("http://127.0.0.1:", "file:", "data:", "blob:")):
            route.continue_()
        else:
            outside.append(route.request.url)
            route.abort()

    ctx.route("**/*", local_only)
    if native:
        page.add_init_script(BRIDGE)
    # A local silent audio stream to verify recording is stopped and discarded.
    page.add_init_script("""
    if (navigator.mediaDevices && window.MediaRecorder) {
      navigator.mediaDevices.getUserMedia = async () => {
        const c = new AudioContext();
        const dest = c.createMediaStreamDestination();
        const samples = c.createBufferSource();
        samples.buffer = c.createBuffer(1, c.sampleRate, c.sampleRate);
        samples.loop = true; samples.connect(dest); samples.start();
        window.syntheticMic = dest.stream;
        return dest.stream;
      };
    }
    """)
    page.clock.set_fixed_time(datetime.fromisoformat("2026-03-26T14:00:00+00:00"))
    page.goto(url)
    sel = page.locator
    cards = sel("#feed .card")
    expect(sel("#add")).to_be_enabled()
    width(page)
    if url.startswith("http:"):
        page.wait_for_function("() => navigator.serviceWorker.controller?.state === 'activated'")
        ctx.set_offline(True)
        page.reload()
        expect(sel("#add")).to_be_enabled()

    # Examples are read-only and do not enter the actual database.
    page.click("#demo")
    expect(sel("#add")).to_be_disabled()
    find(page, "documentación")
    expect(cards).to_have_count(1)
    expect(cards).to_contain_text("segundo cajón")
    page.fill("#day", "2026-03-14")
    expect(cards).to_contain_text("mochila roja")
    page.click("#demo")
    expect(cards).to_have_count(0)
    expect(sel("#add")).to_be_enabled()
    page.click("#add")
    width(page)
    if sel("#record").is_visible():
        page.click("#record")
        expect(sel("#record")).to_contain_text("Parar")
        expect(sel("#save")).to_be_disabled()
        page.click("#close")
        page.wait_for_function("() => syntheticMic.getTracks().every(t=>t.readyState==='ended')")
        page.click("#add")
        expect(sel("#preview audio")).to_have_count(0)
        page.click("#record")
        expect(sel("#record")).to_contain_text("Parar")
        page.evaluate("window.dispatchEvent(new Event('pagehide'))")
        page.wait_for_function("() => syntheticMic.getTracks().every(t=>t.readyState==='ended')")
        expect(sel("#save")).to_be_enabled()
        expect(sel("#preview audio")).to_have_count(0)
        # Permission granted after the pagehide event must not restart capture.
        page.evaluate("""() => {
          const acquire = navigator.mediaDevices.getUserMedia;
          navigator.mediaDevices.getUserMedia = () => new Promise(resolve => {
            window.grantPermission = async () => resolve(await acquire());
          });
        }""")
        page.click("#record")
        page.evaluate("window.dispatchEvent(new Event('pagehide')); window.grantPermission()")
        expect(sel("#record")).to_be_enabled()
        page.wait_for_function("() => syntheticMic.getTracks().every(t=>t.readyState==='ended')")
        expect(sel("#preview audio")).to_have_count(0)
    page.fill("#memo", "Pasaporte en el cajón. <b>Mi nota</b>")
    page.fill("#place", "Dormitorio")
    page.fill("#tags", "bolsillo turquesa")
    if native:
        # Unsolicited photos have no effect, failures release the save lock.
        page.evaluate("givePhoto()")
        expect(sel("#preview img")).to_have_count(0)
        page.click("#glasses")
        expect(sel("#save")).to_be_disabled()
        page.evaluate("""() => {
          window.dispatchEvent(new CustomEvent('wearables:error', {detail:{...photoRequest,request:'old'}}));
          window.dispatchEvent(new CustomEvent('wearables:capture', {detail:{kind:'note',text:'toxic'}}));
        }""")
        expect(sel("#save")).to_be_disabled()
        assert sel("#memo").input_value().startswith("Pasaporte")
        page.evaluate("givePhoto(false)")
        expect(sel("#warning")).not_to_be_empty()
        expect(sel("#save")).to_be_enabled()
        page.click("#glasses")
        page.evaluate("window.dispatchEvent(new CustomEvent('wearables:error', {detail:photoRequest}))")
        expect(sel("#save")).to_be_enabled()
        page.click("#glasses")
        assert page.evaluate("testRequests.filter(x=>x==='photo').length") == 3
        page.evaluate("givePhoto()")
    else:
        expect(sel("#glasses")).to_be_hidden()
        pic = page.evaluate("""() => {
          const c=document.createElement("canvas");c.width=1600;c.height=120;
          return c.toDataURL("image/png").split(",")[1]
        }""")
        sel("#file").set_input_files({
            "name": "fixture.png", "mimeType": "image/png", "buffer": base64.b64decode(pic)
        })
    expect(sel("#preview img")).to_be_visible()
    width(page)
    page.click("#save")
    expect(cards).to_have_count(1)
    page.reload()
    expect(cards).to_have_count(1)
    expect(sel(".card b")).to_have_count(0)
    expect(cards).to_contain_text("<b>Mi nota</b>")
    find(page, "turquesa")
    expect(cards).to_have_count(1)
    find(page, "albatros")
    expect(cards).to_have_count(0)
    expect(sel("#feed")).to_contain_text("Sin evidencia")
    if native:
        find(page, "itinerario")  # no common keywords
        expect(cards).to_have_count(1)
        expect(sel("#engine")).to_contain_text("fixture")
    else:
        find(page, "documentación")
    cards.first.click()
    expect(sel("#detail img")).to_be_visible()
    assert page.eval_on_selector("#detail img","async img=>{await img.decode();return img.naturalWidth}") == 1440
    width(page)
    with page.expect_download() as save:
        button(page,"Exportar")
    payload = json.loads(save.value.path().read_bytes())
    original = payload["record"]
    assert original["place"] == "Dormitorio" and original["photo"].startswith("data:image/jpeg;base64,")
    assert original["source"] == ("Gafas" if native else "Foto adjunta")
    assert "model" not in original and "vector" not in original

    page.clock.set_fixed_time(datetime.fromisoformat("2026-03-29T22:30:00+00:00"))
    button(page, "Actualizar")
    page.fill("#memo", "Pasaporte en la caja nueva.")
    page.click("#save")
    expect(cards).to_have_count(1)
    expect(cards).to_contain_text("caja nueva")
    page.set_viewport_size({"width": 1280, "height": 870})
    width(page)
    page.check("#history")
    expect(cards).to_have_count(2)
    page.uncheck("#history")
    # Europe/Madrid has crossed midnight although UTC date is March 29.
    page.fill("#day", "2026-03-29")
    expect(cards).to_contain_text("cajón")
    cards.first.click()
    expect(page.get_by_role("button", name="Actualizar", exact=True)).to_have_count(0)
    page.click("#close")
    page.fill("#day", "2026-03-30")
    expect(cards).to_contain_text("caja nueva")
    page.click("#clear")
    cards.first.click()
    expect(sel("#detail img")).to_have_count(0)
    button(page, "Ver versión anterior")
    expect(sel("#detail img")).to_be_visible()
    expect(sel("#detail")).to_contain_text("cajón")
    page.click("#close")
    page.click("#demo")
    expect(sel("#feed")).not_to_contain_text("caja nueva")
    page.click("#demo")
    expect(cards).to_have_count(1)
    # Remove the middle version A → B → C. C must still link directly to A.
    page.clock.set_fixed_time(datetime.fromisoformat("2026-04-04T10:30:00+00:00"))
    cards.first.click()
    button(page, "Actualizar")
    page.fill("#memo", "Pasaporte ahora en el armario.")
    page.click("#save")
    expect(cards).to_contain_text("armario")
    page.check("#history")
    expect(cards).to_have_count(3)
    cards.filter(has_text="caja nueva").click()
    button(page, "Borrar")
    button(page, "Sí, borrar")
    expect(cards).to_have_count(2)
    page.uncheck("#history")
    expect(cards).to_have_count(1)
    expect(cards).to_contain_text("armario")
    cards.first.click()
    button(page, "Ver versión anterior")
    expect(sel("#detail")).to_contain_text("cajón")
    page.click("#close")
    cards.first.click()
    button(page, "Borrar")
    button(page, "Sí, borrar")
    expect(cards).to_contain_text("cajón")
    page.click("#info")
    button(page, "Borrar todo el cuaderno")
    button(page, "Borrar todo")
    expect(cards).to_have_count(0)
    page.reload()
    expect(sel("#add")).to_be_enabled()
    expect(cards).to_have_count(0)
    assert page.evaluate("""() => new Promise(resolve=>{
      const r=indexedDB.open('real-world-memory-v1');
      r.onsuccess=()=>{const q=r.result.transaction('events').objectStore('events').count();
       q.onsuccess=()=>resolve(q.result)};
    })""") == 0
    assert not errors, errors
    assert not outside, outside
    print("PASS", "mocked glasses" if native else "browser", url.split(":")[0])
    ctx.close()


if __name__ == "__main__":
    with make_server(0) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None, args=["--disable-gpu"])
            test_notebook(browser, f"http://127.0.0.1:{server.server_port}/", True)
            test_notebook(browser, f"http://127.0.0.1:{server.server_port}/", False)
            for path in sys.argv[1:]:
                test_notebook(browser, Path(path).resolve().as_uri(), False)
            browser.close()
        server.shutdown()
