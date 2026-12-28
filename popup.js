const button = document.getElementById('toggle'), message = document.getElementById('message');
let recording = false;

function show(state) {
  recording = !!state.recording;
  button.textContent = recording ? 'Stop recording' : 'Start recording';
  button.classList.toggle('on', recording);
  button.disabled = false;
  message.textContent = state.error || (recording ? 'Recording your screen and voice.' : 'Not recording.');
}
const ask = (type) => chrome.runtime.sendMessage({ to: 'offscreen', type });

button.onclick = async () => {
  button.disabled = true;
  show(await ask(recording ? 'stop' : 'start').catch((e) => ({ error: e.message })));
};
chrome.runtime.sendMessage({ to: 'background', type: 'prepare' })
  .then((r) => (r.error ? r : ask('status'))).then(show, (e) => show({ error: e.message }));
