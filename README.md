# Sonoscope
A phonautograph for the 21st century — feed it a sound, and it paints you the soundscape. Environmental acoustic intelligence in the browser.

Sound leaves a mark. We read it.

An in-browser environmental sound reader: upload or record audio, watch it bloom as a watercolor on a
frequency axis, read the field notebook, keep a report, compare listenings, and learn the history of the
1857 phonautograph. Audio is processed on the device.

## Run

```
npm install
npm run dev        # http://localhost:5173
npm run build      # production build with service worker (dist/)
npm run preview
```

The first analysis downloads YAMNet (about 15 MB) from TF Hub and stores it in IndexedDB.

## Deploy

A static site: build command `npm run build`, output folder `dist`. It needs HTTPS for the microphone,
which Netlify, Vercel and Cloudflare Pages all provide. `public/_redirects` (Netlify) and `vercel.json`
send every route to `index.html`, so links such as `/library` work on reload.

## Kiro

`.kiro/` holds the steering rules (product, tech, structure, history accuracy), specs for the core app,
Live Listening and the phonautogram export, and hooks: a build check when the agent finishes, and review
prompts when analysis logic or the History page changes.

## Live Listening

`/analyze?mode=live` ("Listen live" on the landing page) keeps the microphone open. About once a second it
classifies the last 0.96 s with YAMNet and recomputes spectra for the last 30 s; the painting rolls through a
30-second window. The refresh stretches in 0.5 s steps when inference is slower than the cadence, and the page
shows the measured time. "Save this listening" writes the last 30 s as a 32 kHz WAV and runs the full analysis.
Code: `src/lib/live.js` (mic, worklet, ring buffers, resampling) and `src/pages/Live.jsx`.

## Phonautogram export

`src/lib/phonautogram.js` draws the waveform as a single black stylus line on white paper, wound into rows,
with one-second marks and the detections written in by hand. It sits next to the watercolor PNG in the report.
