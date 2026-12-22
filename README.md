# Alibi

Your face on a video call carries your pulse, as a colour change too small to see. Alibi sends the call a different pulse, one you pick, and then uses the [Presage SmartSpectra SDK](https://docs.physiology.presagetech.com/) at the far end of the call to check what can actually be read there.

It runs two SmartSpectra sessions side by side:

- **You**: reads your real pulse from the camera, before the filter.
- **Them**: a second window at the other end of a real WebRTC call on your computer. It gets only the compressed video, and reads whatever pulse survived.

If the filter works, the two numbers disagree.

Alibi is a privacy demo. It is not a medical device, and it does not diagnose, treat or monitor anything.

![Alibi running on the test face: 88 before the filter, 60 at the far end of the call](docs/alibi.png)

## What it measured

The test input is a still photo of the Mona Lisa with a pulse of 88 beats per minute painted on her skin (0.8% colour change). A painting has no heart, so the right answer is known. Every number below is a live SmartSpectra reading from the call, on this synthetic input.

| What the call sends | You (before the filter) | Them (end of the call) | Their confidence |
|---|---|---|---|
| The painted 88, Alibi off, VP9 | 86.9 to 88.5 | 87.5 to 88.5 | 96 to 100 |
| Pulse erased, VP9 | 87.2 to 88.7 | 87.1 to 88.9 | 84 to 97 |
| Alibi set to 60, VP9 | 87.6 to 88.7 | **59.4 to 60.5** | 95 to 97 |
| The painted 88, Alibi off, VP8 | 87.7 to 88.4 | 78.0 to 102.2, then settling at 88 | 2 to 95 |

One run, four steps, the last 15 seconds of readings in each. This is the run in the demo video ([docs/demo.mp4](docs/demo.mp4)). The raw readings are in [`results/demo-run.jsonl`](results/demo-run.jsonl), and `node results/table.js` recomputes the table from them.

![Both SmartSpectra readings over the whole run](docs/run.png)

Erasing removes about nine tenths of the colour signal and the reader still finds it. Painting a stronger pulse on top is what works.

Switching the codec is not protection. After the switch to VP8 the far end jumped around for about 25 seconds, between about 78 and 134, and then settled at 87 to 89 with confidence of 77 to 95.

That surprised me, because a separate pixel test had made VP8 look safe. With the same 0.8% pulse going in, this much came out of the call (green channel, no SDK involved, noise-free test image):

| Codec | Pulse left after the call |
|---|---|
| VP9 | 0.657% |
| VP8 | 0.001% |
| VP8 with `contentHint = 'detail'` | 0.551% |

I don't know yet why the full app let the pulse through VP8 when the pixel test did not. Don't count on a codec to hide it.

No key? [Replay the recorded run](https://jisangj03-dev.github.io/alibi/replay.html) in a browser. It plays back the logged readings; nothing is measured on that page.

## Run it

You need Windows x64, Node 22.12 or newer (I used 24), and a free API key from the [Presage developer portal](https://physiology.presagetech.com/).

```powershell
git clone https://github.com/jisangj03-dev/alibi C:\alibi
cd C:\alibi
npm install
copy .env.example .env
notepad .env
npm start
```

Put your key after `SMARTSPECTRA_API_KEY=` in `.env`. That file is ignored by git.

Then either:

- press **Use the test face instead** to see it work with no camera, or
- tick the consent box and press **Turn on my camera**. Sit still, facing the camera, with your chest in frame and steady light.

Two things that cost me time:

- **Clone into a path with only English letters.** From a folder with Korean characters in its path, the SDK stopped with `internal error` on Windows. From an ASCII path the same code ran.
- `npm install` downloads the SDK runtime for every platform. The first `npm start` also downloads Electron. `node_modules` ends up near 760 MB.

### Checks

```powershell
npm test
npm run rig -- '{\"face\":{\"bpm\":88},\"steps\":[{\"mode\":\"raw\",\"s\":32},{\"mode\":\"decoy\",\"bpm\":60,\"s\":45}]}'
```

`npm test` needs no key: it checks the filter on plain pixels. `npm run rig` runs the whole app on the test face and prints what each end read. It never opens the camera, and it uses SmartSpectra credits.

## How it works

| File | What it does |
|---|---|
| `src/reader.js` | One SmartSpectra session on one `MediaStream`. Both ends use it, so both are treated the same. Restarts itself when the SDK stops. |
| `src/alibi.js` | The filter. Pure pixel maths, no dependencies. |
| `src/pixels.js` | Runs the filter in a worker, frame by frame. |
| `src/you.js` | Camera, face box from the SDK's landmarks, call, chart, verdict. |
| `src/them.js` | The far end of the call. |
| `main.js` | Starts two processes, because the native SDK keeps its state per process. |

For each frame the filter takes the face box from SmartSpectra's landmarks, splits it into an 8 by 10 grid, and pulls each cell's average colour back to its slow-moving mean. That is the erase step. The alibi step then multiplies skin by a small wave at your chosen rate, strongest in green. The alibi wave is about 0.8% of green, less in red and blue. I can't see it by eye.

## Limits

- **Tested on a synthetic face only, so far.** The table is the Mona Lisa, not a person.
- **Shown on VP9 only.** In an earlier VP8 run the alibi did not give a steady 60 at the far end: readings ran from 71.5 to 87.4 with confidence under 60. The app uses VP9 by default.
- **It needs a still head.** With the test face swaying, neither end got a reading, so I can't say whether the alibi holds while you move.
- **The real pulse is not gone.** About 7 to 10% of it stays under the alibi. SmartSpectra reports the louder one. Someone who knows about this trick could look for the quieter one.
- **Only the pulse is covered.** Breathing moves your shoulders, and Alibi leaves that alone.
- **It is not a Zoom or Meet plug-in.** The call is between two windows on one computer. Feeding another app would need a virtual camera, and I have not tested that.
- **Turn it off for telehealth.** A clinician reading your pulse from video would read the wrong one.

## Consent, data and terms

- Nothing is measured until you tick the consent box and turn the camera on. Only you should be in frame, and you must be 18 or older.
- Alibi asks SmartSpectra for pulse rate and, on your side only, face landmarks. The landmarks place the filter.
- Video is processed on your computer. The SDK checks your API key online, and measurements may be sent to Presage under [their privacy policy](https://api.physiology.presagetech.com/privacypolicy). SDK telemetry is switched off in `src/reader.js`.
- Alibi keeps 90 seconds of readings in memory for the chart and writes none of it to disk. Closing the window clears it.
- Do not point it at anyone who has not agreed. Do not use the readings to judge a person's health, honesty, or fitness for a job, a loan or a policy.
- These terms are between you and this project, not Presage. The app comes as is, with no warranty from me or from Presage, and Presage is not liable for it. Do not use it for diagnosis or treatment, and do not reverse engineer the SDK inside it. Questions go to this repository's issues.

## Credit

- Measurement: Presage SmartSpectra Node SDK, under Presage's own terms. It is a dependency and is not covered by this repository's licence.
- Test face: *Mona Lisa*, Leonardo da Vinci. C2RMF photograph, retouched, from Wikimedia Commons, public domain. Cropped and extended here.
- Changing the pulse in a face video is not a new idea. [PulseEdit](https://doi.org/10.1109/TIFS.2022.3142993) did it for recorded video. What I add is doing it live in a call and checking the far end with an independent reader.

Code: MIT, see [LICENSE](LICENSE).
