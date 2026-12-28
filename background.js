// Opens the offscreen page that records, and shows the state on the icon.
// Recording does not depend on this worker: Chrome may stop it at any time.
let creating;
async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  creating ??= chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['DISPLAY_MEDIA', 'USER_MEDIA'],
    justification: 'Record the screen and the microphone',
  }).finally(() => { creating = undefined; });
  await creating;
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.to !== 'background') return;
  if (message.type === 'prepare') {
    ensureOffscreen().then(() => reply({ ok: true }), (e) => reply({ error: String(e) }));
    return true;
  }
  if (message.type === 'state') {
    chrome.action.setBadgeText({ text: message.recording ? 'REC' : '' });
    chrome.action.setBadgeBackgroundColor({ color: '#c62828' });
  }
});
