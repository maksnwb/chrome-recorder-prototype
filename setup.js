const $ = (id) => document.getElementById(id);
const say = (text) => { $('result').textContent = text; };
const guard = (work) => async (event) => { try { await work(event); } catch (e) { say(`Error: ${e.message || e.name}`); } };
const RSA = { name: 'RSA-OAEP', modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };

$('mic').onclick = guard(async () => {
  (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop());
  say('Microphone allowed.');
});

$('keys').onclick = guard(async () => {
  if ((await allChunks()).length && !confirm('The current recording cannot be opened with a new key. Continue?')) return;
  const pair = await crypto.subtle.generateKey(RSA, true, ['wrapKey', 'unwrapKey']);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey))]));
  link.download = 'private-key.json';
  link.click();
  await setSetting('publicKey', await crypto.subtle.exportKey('jwk', pair.publicKey));
  say('Key pair created. The private key was downloaded.');
});

function play(parts) {
  const player = $('player');
  player.hidden = false;
  player.onloadedmetadata = () => say('The recording can be played.');
  player.onerror = () => { player.hidden = true; say('The recording cannot be opened.'); };
  player.src = URL.createObjectURL(new Blob(parts, { type: 'video/webm' }));
}

async function chunksOrFail() {
  const chunks = await allChunks();
  if (chunks.length < 2) throw new Error('There is no recording on this PC.');
  return chunks;
}

$('open').onclick = guard(async () => play((await chunksOrFail()).slice(1)));

$('key').onchange = guard(async (event) => {
  const [wrapped, ...locked] = await chunksOrFail();
  const privateKey = await crypto.subtle.importKey('jwk', JSON.parse(await event.target.files[0].text()), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['unwrapKey']);
  const key = await crypto.subtle.unwrapKey('raw', wrapped, privateKey, 'RSA-OAEP', 'AES-GCM', false, ['decrypt']);
  play(await Promise.all(locked.map((c) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: c.slice(0, 12) }, key, c.slice(12)))));
});
