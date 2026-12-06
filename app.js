import { loadDetector, decodeAudio, loudness } from './lid.js';

const LISTEN_SECONDS = 6;
const SILENCE = 0.005; // RMS below this counts as "heard nothing"

const button = document.getElementById('listen');
const fileInput = document.getElementById('file');
const status = document.getElementById('status');
const results = document.getElementById('results');

const progress = {};
const detect = await loadDetector((e) => {
  if (e.status !== 'progress' || !e.total) return;
  progress[e.file] = [e.loaded, e.total];
  const [loaded, total] = Object.values(progress).reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
  status.textContent = `Downloading the model… ${Math.round((100 * loaded) / total)}%`;
});

button.disabled = fileInput.disabled = false;
button.textContent = 'Listen';
status.textContent = `Press and let it hear ${LISTEN_SECONDS} seconds of speech.`;

button.addEventListener('click', async () => {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    status.textContent = 'Microphone access was blocked.';
    return;
  }
  results.replaceChildren();
  button.disabled = true;
  button.classList.add('recording');

  const recorder = new MediaRecorder(stream);
  const chunks = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  const stopped = new Promise((resolve) => (recorder.onstop = resolve));
  recorder.start();

  for (let s = LISTEN_SECONDS; s > 0; s--) {
    button.textContent = `${s}`;
    status.textContent = 'Listening…';
    await new Promise((r) => setTimeout(r, 1000));
  }
  recorder.stop();
  await stopped;
  stream.getTracks().forEach((t) => t.stop());
  button.classList.remove('recording');

  await identify(await new Blob(chunks).arrayBuffer());
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file) return;
  results.replaceChildren();
  button.disabled = true;
  await identify(await file.arrayBuffer());
  fileInput.value = '';
});

async function identify(arrayBuffer) {
  button.textContent = '…';
  status.textContent = 'Thinking…';
  try {
    const audio = await decodeAudio(arrayBuffer);
    if (loudness(audio) < SILENCE) {
      status.textContent = "I didn't hear anything. Try again closer to the sound.";
      return;
    }
    const t0 = performance.now();
    const ranked = await detect(audio);
    status.textContent = `Took ${((performance.now() - t0) / 1000).toFixed(1)} s.`;
    show(ranked.slice(0, 5));
  } catch (err) {
    console.error(err);
    status.textContent = `Something went wrong: ${err.message}`;
  } finally {
    button.disabled = false;
    button.textContent = 'Listen';
  }
}

function show(top) {
  results.replaceChildren(
    ...top.map(({ name, p }) => {
      const li = document.createElement('li');
      const fill = document.createElement('span');
      fill.className = 'fill';
      fill.style.width = `${Math.max(p * 100, 1)}%`;
      const pct = document.createElement('span');
      pct.className = 'pct';
      pct.textContent = `${(p * 100).toFixed(p < 0.1 ? 1 : 0)}%`;
      li.append(fill, name, pct);
      return li;
    }),
  );
}
