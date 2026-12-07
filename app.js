import { loadDetector, decodeAudio, loudness } from './lid.js';
import { createDial } from './dial.js';

const QUIET_SECONDS = 5; // stop by itself after this long without sound
const MAX_SECONDS = 30; // Whisper only hears the first 30 seconds anyway
const SOUND = 0.015; // mic RMS above this counts as someone speaking
const SILENCE = 0.005; // whole-file RMS below this counts as "heard nothing"
const READY = 'Press Listen, then Stop when they’ve finished.';

const knob = document.getElementById('listen');
const fileInput = document.getElementById('file');
const status = document.getElementById('status');
const results = document.getElementById('results');
const dial = createDial(document.querySelector('.glass'));

// The glass warms up as the model downloads.
const progress = {};
const detect = await loadDetector((e) => {
  if (e.status !== 'progress' || !e.total) return;
  progress[e.file] = [e.loaded, e.total];
  const [loaded, total] = Object.values(progress).reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
  dial.warm(loaded / total);
  status.textContent = `Downloading the model, ${Math.round((100 * loaded) / total)}%`;
});
dial.warm(1);

knob.disabled = fileInput.disabled = false;
knob.textContent = 'Listen';
status.textContent = READY;

let stopListening = null; // set while the mic is open

knob.addEventListener('click', () => (stopListening ? stopListening() : listen()));

async function listen() {
  let stream;
  knob.disabled = true; // while the browser asks for the mic
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    status.textContent = 'The microphone is blocked. Allow it in the browser’s site settings, or open a sound file.';
    knob.disabled = false;
    return;
  }
  knob.disabled = false;
  results.replaceChildren();
  fileInput.disabled = true;
  knob.textContent = 'Stop';

  // Mic loudness drives the needle's tremble and the stop-when-quiet timer.
  const meter = new AudioContext();
  const analyser = meter.createAnalyser();
  meter.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  let level = 0;
  dial.scan(() => Math.min(1, level * 8));

  const recorder = new MediaRecorder(stream);
  const chunks = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  const stopped = new Promise((resolve) => (recorder.onstop = resolve));
  recorder.start();

  const started = performance.now();
  let lastSound = started;
  let heard = false;
  await new Promise((done) => {
    const finish = () => {
      clearInterval(timer);
      done();
    };
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      level = loudness(samples);
      const now = performance.now();
      if (level > SOUND) {
        lastSound = now;
        heard = true;
      }
      const quiet = (now - lastSound) / 1000;
      if (quiet >= QUIET_SECONDS || now - started >= MAX_SECONDS * 1000) finish();
      else say(quiet >= 2 ? `Quiet. Stopping in ${Math.ceil(QUIET_SECONDS - quiet)}…` : 'Listening…');
    }, 50);
    stopListening = finish;
  });
  stopListening = null;
  knob.disabled = true;

  recorder.stop();
  await stopped;
  stream.getTracks().forEach((t) => t.stop());
  meter.close();

  if (!heard) {
    dial.rest();
    status.textContent = 'It heard only silence. Move closer to the speaker and try again.';
    setBusy(false);
    return;
  }
  setBusy(true);
  await identify(await new Blob(chunks).arrayBuffer());
}

// Change the status line only when the words change, so screen readers
// aren't flooded while the mic is open.
function say(text) {
  if (status.textContent !== text) status.textContent = text;
}

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file) return;
  setBusy(true);
  dial.scan();
  await identify(await file.arrayBuffer());
  fileInput.value = '';
});

function setBusy(busy) {
  knob.disabled = fileInput.disabled = busy;
  if (busy) results.replaceChildren();
  else knob.textContent = 'Listen';
}

async function identify(arrayBuffer) {
  knob.textContent = '…';
  status.textContent = 'Working out the language…';
  try {
    const audio = await decodeAudio(arrayBuffer);
    if (loudness(audio) < SILENCE) {
      dial.rest();
      status.textContent = 'It heard only silence. Move closer to the speaker and try again.';
      return;
    }
    const ranked = await detect(audio);
    dial.tune(ranked);
    show(ranked.slice(0, 5).filter((r, i) => i === 0 || r.p >= 0.01));
    status.textContent = 'Press Listen to try another.';
  } catch (err) {
    console.error(err);
    dial.rest();
    status.textContent = `That didn’t work: ${err.message}`;
  } finally {
    setBusy(false);
  }
}

function show(top) {
  results.replaceChildren(
    ...top.map(({ code, name, p }, i) => {
      const li = document.createElement('li');
      li.append(span('name', name), span('dots'), span('pct', percent(p)));
      const native = i === 0 && nativeName(code);
      if (native && native.toLowerCase() !== name.toLowerCase()) {
        const n = span('native', native);
        n.lang = code;
        li.append(n);
      }
      return li;
    }),
  );
}

function span(className, text = '') {
  const el = document.createElement('span');
  el.className = className;
  el.textContent = text;
  if (className === 'dots') el.setAttribute('aria-hidden', 'true');
  return el;
}

function percent(p) {
  if (p >= 0.995) return '99%+';
  if (p < 0.01) return 'under 1%';
  return `${Math.round(p * 100)}%`;
}

// The language's name for itself, e.g. "svenska" for Swedish.
function nativeName(code) {
  try {
    const own = new Intl.DisplayNames([code], { type: 'language' }).of(code);
    return own && own !== code ? own : null;
  } catch {
    return null;
  }
}
