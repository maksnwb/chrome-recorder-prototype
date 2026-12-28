const PART_MS = 2000; // at most this much, plus the write time, is lost in a crash
let recorder, tracks = [], failure = '', writes = Promise.resolve();

const tellBackground = (recording) =>
  chrome.runtime.sendMessage({ to: 'background', type: 'state', recording }).catch(() => {});

// One new AES key per recording. It is saved only in wrapped form,
// so opening the parts needs the private key, which never reaches this PC.
async function createLock(publicJwk) {
  const publicKey = await crypto.subtle.importKey('jwk', publicJwk, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['wrapKey']);
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  await addChunk(await crypto.subtle.wrapKey('raw', key, publicKey, 'RSA-OAEP'));
  let part = 0;
  return async (bytes) => {
    const iv = new Uint8Array(12);
    new DataView(iv.buffer).setUint32(8, part++); // unique per part, the key is used for one recording only
    return new Blob([iv, await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes)]).arrayBuffer();
  };
}

function release() {
  tracks.forEach((t) => t.stop());
  tracks = [];
}

async function start() {
  if (recorder?.state === 'recording') throw new Error('Already recording.');
  failure = '';
  const publicJwk = await getSetting('publicKey');
  if (!publicJwk) throw new Error('Open the setup page first: there is no key yet.');
  try {
    const screen = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'monitor', frameRate: 10 }, audio: false });
    tracks = screen.getTracks();
    const [video] = screen.getVideoTracks();
    if (video.getSettings().displaySurface !== 'monitor') throw new Error('Please choose "Entire screen", not a window or a tab.');
    const voice = await navigator.mediaDevices.getUserMedia({ audio: true });
    tracks.push(...voice.getTracks());

    await clearChunks(); // prototype: one recording at a time, a real version uploads the old one first
    const lock = await createLock(publicJwk);
    recorder = new MediaRecorder(new MediaStream(tracks), { mimeType: 'video/webm;codecs=vp9,opus', videoBitsPerSecond: 800_000 });
    recorder.ondataavailable = ({ data }) => {
      if (!data.size) return;
      writes = writes.then(async () => addChunk(await lock(await data.arrayBuffer())))
        .catch((e) => { failure = `Saving failed: ${e.message}`; if (recorder.state === 'recording') recorder.stop(); });
    };
    recorder.onstop = () => { release(); tellBackground(false); };
    tracks.forEach((t) => { t.onended = () => { if (recorder.state === 'recording') recorder.stop(); }; });
    recorder.start(PART_MS);
    tellBackground(true);
  } catch (e) { release(); throw e; }
}

async function stop() {
  if (recorder?.state === 'recording') {
    const stopped = new Promise((r) => recorder.addEventListener('stop', r, { once: true }));
    recorder.stop();
    await stopped;
  }
  await writes;
}

const actions = { start, stop, status: async () => {} };
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.to !== 'offscreen' || !actions[message.type]) return;
  actions[message.type]().then(
    () => reply({ recording: recorder?.state === 'recording', error: failure }),
    (e) => reply({ recording: false, error: e.message }));
  return true;
});
