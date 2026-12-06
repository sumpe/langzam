# tungomål

Shazam for languages: press a button, let it hear a few seconds of speech, and it
guesses which language is being spoken.

It runs entirely in the browser. The model is
[Whisper base](https://huggingface.co/onnx-community/whisper-base) via
[Transformers.js](https://huggingface.co/docs/transformers.js). It reads only
Whisper's language guess, never a transcript, and the audio never leaves your
device.

## Run it

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000>. The first visit downloads the model (about 100 MB);
after that it's cached.

## Test clips

`tools/make_test_clips.sh` uses the built-in macOS voices to make one clip per
language from `test/sentences.tsv`. Open <http://localhost:8000/test.html> to run them all.
