# Screen and voice recorder (Chrome extension, prototype)

A small Manifest V3 extension that records the full screen and the microphone. It was built to answer two questions:

1. What is left of a recording if Chrome crashes in the middle?
2. Who can open what is left on a shared PC?

## How it works

- Recording runs in an offscreen page, so it does not depend on the service worker.
- A part is saved to disk about every 2 seconds.
- Each part is encrypted (AES-256-GCM) before it is saved. The AES key is stored only in wrapped form (RSA-OAEP, 3072 bit), so opening the parts needs the private key.
- If someone shares a window or a tab instead of the entire screen, recording does not start.

## Try it

1. Open `chrome://extensions`, switch on Developer mode, choose **Load unpacked** and select this folder. Chrome 116 or newer.
2. Open the extension's options page. Allow the microphone and create a key pair. The private key is downloaded.
3. Click the extension icon and press **Start recording**.
4. On the options page, try to play the recording without the key, then with it.

## Test

`crash_test.py` (Windows, needs Playwright) starts a recording, force-kills the browser after about 20 seconds and checks:

- sharing a window is refused
- the PC cannot open its own recording
- with the private key, the recording plays and no more than 3 seconds are missing
- a normal start and stop still works after the crash

The test uses Chrome's simulated screen and microphone.

## Limits

- One recording at a time. A new one replaces the old one.
- No upload and no server. The key pair is created in the browser only for the demo. In real use it belongs on the server.
- If the private key is lost, the recording cannot be opened by anyone.
- Tested in headless Chromium on Windows, not on a real screen share. Not in the Chrome Web Store.
