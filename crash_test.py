"""Records in headless Chromium, force-kills it, and checks what is left.

Windows only. Needs: pip install playwright && playwright install chromium
Uses Chrome's simulated screen and microphone, so nothing real is recorded.
"""
import json, os, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.abspath(__file__))

def launch(p, profile, surface="monitor"):
    c = p.chromium.launch_persistent_context(profile, headless=True, channel="chromium", args=[
        f"--disable-extensions-except={ROOT}", f"--load-extension={ROOT}",
        "--use-fake-ui-for-media-stream", f"--use-fake-device-for-media-stream=display-media-type={surface}"])
    sw = c.service_workers[0] if c.service_workers else c.wait_for_event("serviceworker", timeout=20000)
    return c, "chrome-extension://" + sw.url.split("/")[2]

def click_start(c, base):
    page = c.new_page(); page.goto(base + "/popup.html")
    page.click("#toggle:enabled"); page.wait_for_selector("#toggle:enabled")
    return page

def kill(profile):
    name = os.path.basename(profile)
    subprocess.run(["powershell", "-NoProfile", "-Command",
        "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | ?{$_.CommandLine -like '*" + name + "*'} | "
        "%{Stop-Process -Id $_.ProcessId -Force -EA SilentlyContinue}"], check=True, capture_output=True)

def drop_screen_hint(c, page):
    """The simulated picker follows the "entire screen" hint, a person may not. Remove the hint to get a window."""
    cdp = c.new_cdp_session(page)
    target = next(t for t in cdp.send("Target.getTargets")["targetInfos"] if t["url"].endswith("/offscreen.html"))
    session = cdp.send("Target.attachToTarget", {"targetId": target["targetId"], "flatten": False})["sessionId"]
    code = "const real = MediaDevices.prototype.getDisplayMedia; MediaDevices.prototype.getDisplayMedia = function () { return real.call(this, { video: true }); }"
    cdp.send("Target.sendMessageToTarget", {"sessionId": session, "message": json.dumps({"id": 1, "method": "Runtime.evaluate", "params": {"expression": code}})})

def setup(c, base, keyfile):
    page = c.new_page(); page.goto(base + "/setup.html")
    with page.expect_download() as d: page.click("#keys")
    d.value.save_as(keyfile); result(page, "Key pair created")

def result(page, done):
    page.wait_for_selector(f"#result:has-text('{done}')", timeout=15000)

tmp = tempfile.mkdtemp(prefix="rectest_"); key = os.path.join(tmp, "k.json")

with sync_playwright() as p:  # 1. sharing a window must be refused
    c, base = launch(p, os.path.join(tmp, "window_" + os.path.basename(tmp)), "window"); setup(c, base, key)
    page = c.new_page(); page.goto(base + "/popup.html"); page.wait_for_selector("#toggle:enabled")
    drop_screen_hint(c, page); page = click_start(c, base)
    assert "Entire screen" in page.inner_text("#message"), page.inner_text("#message")
    assert page.inner_text("#toggle") == "Start recording"
    print("OK  sharing a window is refused"); c.close()

profile = os.path.join(tmp, "crash_" + os.path.basename(tmp))
p = sync_playwright().start(); c, base = launch(p, profile); setup(c, base, key)
page = click_start(c, base); started = time.time()
assert page.inner_text("#toggle") == "Stop recording", page.inner_text("#message")
time.sleep(20); lived = time.time() - started; kill(profile); limit = time.time() - started
try: p.stop()
except Exception: pass
time.sleep(2)

with sync_playwright() as p:  # 2. after the crash
    c, base = launch(p, profile); page = c.new_page(); page.goto(base + "/setup.html")
    page.click("#open"); result(page, "cannot be opened"); print("OK  the PC cannot open its own recording")
    page.set_input_files("#key", key); result(page, "can be played")
    seconds = page.evaluate("""async () => { const v = document.querySelector('#player'); v.currentTime = 1e7;
        await new Promise(r => { v.onseeked = r; setTimeout(r, 8000); }); return v.currentTime; }""")
    print(f"OK  with the key it plays {seconds:.1f} s (killed between {lived:.1f} and {limit:.1f} s)")
    assert seconds > lived - 3, "more than 3 seconds lost"
    # 3. a normal stop still works after the crash
    page = click_start(c, base); time.sleep(5); page.click("#toggle"); page.wait_for_selector("#toggle:enabled:has-text('Start recording')")
    page = c.new_page(); page.goto(base + "/setup.html"); page.set_input_files("#key", key); result(page, "can be played")
    print("OK  normal start and stop"); c.close()
