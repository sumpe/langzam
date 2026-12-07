// Spoken language identification with Whisper, running in the browser.
//
// Whisper normally transcribes speech. Its first step is to guess the
// language: given the audio and a "start of transcript" token, it predicts
// a language token such as <|sv|>. We run just that one step and read the
// probabilities for every language token, instead of transcribing.

import {
  AutoProcessor,
  WhisperForConditionalGeneration,
  Tensor,
} from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';

export const SAMPLE_RATE = 16000; // Whisper expects 16 kHz mono audio.
export const MODEL_ID = 'onnx-community/whisper-base';

const displayNames = new Intl.DisplayNames(['en'], { type: 'language' });
const CODE_FIX = { jw: 'jv' }; // Whisper uses an old code for Javanese.
const NAME_FIX = { ba: 'Bashkir', bo: 'Tibetan' }; // Chrome has no English name for these.

export function languageName(code) {
  if (NAME_FIX[code]) return NAME_FIX[code];
  try {
    return displayNames.of(CODE_FIX[code] ?? code);
  } catch {
    return code;
  }
}

// Downloads the model (cached by the browser after the first visit) and
// returns detect(audio) -> [{ code, name, p }] sorted, most likely first.
export async function loadDetector(onProgress) {
  const [processor, model, genConfig] = await Promise.all([
    AutoProcessor.from_pretrained(MODEL_ID),
    WhisperForConditionalGeneration.from_pretrained(MODEL_ID, {
      dtype: { encoder_model: 'fp32', decoder_model_merged: 'q8' },
      progress_callback: onProgress,
    }),
    fetch(`https://huggingface.co/${MODEL_ID}/resolve/main/generation_config.json`)
      .then((r) => r.json()),
  ]);

  const startToken = BigInt(genConfig.decoder_start_token_id);
  const languages = Object.entries(genConfig.lang_to_id).map(([token, id]) => ({
    code: token.slice(2, -2), // "<|sv|>" -> "sv"
    id,
  }));

  return async function detect(audio) {
    const inputs = await processor(audio); // log-mel spectrogram, padded to 30 s
    const decoder_input_ids = new Tensor('int64', BigInt64Array.from([startToken]), [1, 1]);
    const { logits } = await model({ ...inputs, decoder_input_ids });

    // Softmax over the language tokens only.
    const scores = languages.map((l) => logits.data[l.id]);
    const max = Math.max(...scores);
    const exps = scores.map((s) => Math.exp(s - max));
    const sum = exps.reduce((a, b) => a + b, 0);

    return languages
      .map((l, i) => ({ code: l.code, name: languageName(l.code), p: exps[i] / sum }))
      .sort((a, b) => b.p - a.p);
  };
}

// Any audio file or recording -> Float32Array of 16 kHz mono samples.
export async function decodeAudio(arrayBuffer) {
  const ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
  try {
    const buffer = await ctx.decodeAudioData(arrayBuffer);
    if (buffer.numberOfChannels === 1) return buffer.getChannelData(0);
    const mono = new Float32Array(buffer.length);
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < data.length; i++) mono[i] += data[i] / buffer.numberOfChannels;
    }
    return mono;
  } finally {
    ctx.close();
  }
}

// Root-mean-square loudness, used to notice a silent recording.
export function loudness(audio) {
  let sum = 0;
  for (let i = 0; i < audio.length; i++) sum += audio[i] * audio[i];
  return Math.sqrt(sum / audio.length);
}
