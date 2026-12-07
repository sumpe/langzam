// The radio dial: every language Whisper knows is a station on the band,
// ordered west to east by roughly where it is spoken, so that neighbours
// (Swedish, Norwegian, Danish) sit next to each other on the glass.

import { languageName } from './lid.js';

// Approximate longitude of each language's home ground.
const LONGITUDE = {
  haw: -157, ht: -72, is: -19, fo: -7, pt: -8.5, gl: -8, br: -3.3, cy: -3.6, es: -3.7,
  en: -1.5, eu: -2, oc: 1.2, ca: 1.6, fr: 2.5, yo: 4, nl: 5, lb: 6.1, nn: 7, ha: 8,
  de: 10, no: 10.5, da: 10.8, la: 12.5, it: 12.8, mt: 14.4, cs: 15.4, sl: 15, ln: 15.5,
  hr: 16, sv: 16.5, bs: 18, pl: 19.2, hu: 19.3, sk: 19.6, sq: 20, sr: 20.5, mk: 21.6,
  af: 22, el: 23, lt: 24, lv: 24.2, et: 25, fi: 25.5, ro: 25.2, bg: 25.4, yi: 26,
  be: 28, sn: 31, uk: 31.2, tr: 33, he: 35, ru: 37.6, sw: 37, am: 38.6, ar: 40,
  ka: 43.5, hy: 44.5, so: 45, mg: 47, az: 48, tt: 49, fa: 53, ba: 56, tk: 59,
  uz: 64, ps: 67, kk: 68, sd: 68.5, tg: 69, gu: 72, ur: 73, pa: 75, mr: 75.5,
  kn: 76, ml: 76.3, hi: 78, sa: 78.6, ta: 78.8, te: 79.5, si: 80.7, ne: 84, bo: 89,
  bn: 90, as: 92, my: 96, th: 101, ms: 102, lo: 103, mn: 104, km: 105, vi: 106,
  su: 107, jw: 110, id: 113, zh: 114, tl: 121, ko: 127.5, ja: 138, mi: 175,
};

// When labels collide, the better-known name gets printed.
const PRIORITY = 'en zh es fr ar ru pt de ja hi sv pl it ko tr fi el he fa sw nl uk th vi id haw is hu cs ro no da mi am yo et lt ka hy mn bn ta ur ms tl cy'.split(' ');

const MARGIN = 3; // percent of the glass kept clear at each end
const codes = Object.keys(LONGITUDE).sort((a, b) => LONGITUDE[a] - LONGITUDE[b]);
const position = Object.fromEntries(
  codes.map((c, i) => [c, MARGIN + ((100 - 2 * MARGIN) * i) / (codes.length - 1)]),
);
const rank = (c) => (PRIORITY.includes(c) ? PRIORITY.indexOf(c) : PRIORITY.length + codes.indexOf(c));

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function createDial(glass) {
  const scale = glass.querySelector('.scale');
  const needle = glass.querySelector('.needle');
  const marks = glass.querySelector('.marks');
  const rows = [...glass.querySelectorAll('.row')];
  let tuned = null; // code the needle is resting on
  let scanFrame = 0;

  for (const code of codes) {
    const tick = document.createElement('span');
    tick.className = 'tick';
    tick.style.left = `${position[code]}%`;
    tick.dataset.code = code;
    scale.append(tick);
  }

  // Print as many station names as fit, best-known first, in two rows.
  function printLabels() {
    const width = glass.clientWidth;
    if (!width) return;
    rows.forEach((row) => row.replaceChildren());
    const taken = rows.map(() => []);
    const order = [...codes].sort((a, b) => rank(a) - rank(b));
    if (tuned) order.splice(order.indexOf(tuned), 1), order.unshift(tuned);
    for (const tick of scale.children) tick.classList.remove('named');

    for (const code of order) {
      const centre = (position[code] / 100) * width;
      for (const [r, row] of rows.entries()) {
        const label = document.createElement('span');
        label.className = 'station';
        label.textContent = languageName(code);
        if (code === tuned) label.classList.add('on');
        row.append(label);
        const w = label.offsetWidth;
        const left = Math.min(Math.max(centre - w / 2, 10), width - w - 10);
        const clash = left < 0 || taken[r].some(([a, b]) => left < b + 10 && left + w > a - 10);
        if (clash) {
          label.remove();
          continue;
        }
        label.style.left = `${left}px`;
        taken[r].push([left, left + w]);
        scale.querySelector(`[data-code="${code}"]`).classList.add('named');
        break;
      }
    }
  }
  new ResizeObserver(printLabels).observe(glass);

  function moveNeedle(percent, glide) {
    needle.classList.toggle('glide', glide && !reducedMotion.matches);
    needle.style.left = `${percent}%`;
  }

  return {
    // 0 = valves cold, 1 = fully lit. Used for the model download.
    warm(amount) {
      glass.style.setProperty('--glow', amount.toFixed(3));
    },

    // Sweep the band while listening. level() returns the mic loudness 0..1.
    scan(level = () => 0) {
      cancelAnimationFrame(scanFrame);
      tuned = null;
      marks.replaceChildren();
      printLabels();
      if (reducedMotion.matches) return moveNeedle(50, false);
      const start = performance.now();
      const step = (now) => {
        const t = (now - start) / 1000;
        const sweep = 50 - 44 * Math.cos(t * 1.1); // starts near the left end
        const jitter = level() * 4 * Math.sin(t * 23);
        moveNeedle(sweep + jitter, false);
        scanFrame = requestAnimationFrame(step);
      };
      scanFrame = requestAnimationFrame(step);
    },

    // Settle on the most likely language; mark the runners-up nearby.
    tune(ranked) {
      cancelAnimationFrame(scanFrame);
      tuned = ranked[0].code;
      marks.replaceChildren(
        ...ranked.slice(0, 5).filter((r) => r.p >= 0.02).map(({ code, p }) => {
          const dot = document.createElement('span');
          dot.className = 'mark';
          dot.style.left = `${position[code]}%`;
          dot.style.setProperty('--p', p.toFixed(3));
          return dot;
        }),
      );
      printLabels();
      moveNeedle(position[tuned], true);
    },

    // Stop scanning without an answer.
    rest() {
      cancelAnimationFrame(scanFrame);
      moveNeedle(tuned ? position[tuned] : MARGIN, true);
    },
  };
}
