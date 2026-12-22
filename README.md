# Alibi

Your face on a video call carries your pulse, as a colour change too small to see. Alibi sends the call a different pulse, one you pick, and then uses the [Presage SmartSpectra SDK](https://docs.physiology.presagetech.com/) at the far end of the call to check what can actually be read there.

It runs two SmartSpectra sessions side by side:

- **You**: reads your real pulse from the camera, before the filter.
- **Them**: a second window at the other end of a real WebRTC call on your computer. It gets only the compressed video, and reads whatever pulse survived.

The comparison is the point: the app tells you what the far end reads instead of assuming the filter worked.

**No key or no Windows?** [Replay the recorded run in your browser](https://jisangj03-dev.github.io/alibi/replay.html), or [watch the 71 second video](https://jisangj03-dev.github.io/alibi/). The replay plays back logged readings. Nothing is measured on that page.

Alibi is a privacy demo. It is not a medical device, and it does not diagnose, treat or monitor anything.

![Alibi running on the test face: 95 before the filter, 73 at the far end of the call](docs/alibi.png)

## What it measured

The test input is a still photo of the Mona Lisa with a pulse painted on her skin (0.8% colour change). A painting has no heart, so the right answer is known. Every number below is a live SmartSpectra reading from the call, on this synthetic input.

| What the call sends | Painted pulse | You (before the filter) | Them (end of the call) | Their confidence |
|---|---|---|---|---|
| Real pulse, VP9 | 72 | 71.3 to 72.6 | 70.3 to 73.5 | 29 to 53 |
| Pulse erased, VP9 | 72 | 71.2 to 72.1 | 68.8 to 70.3 | 36 to 49 |
| Alibi held at 72, VP9 | climbed to 95 | **93.3 to 96.2** | **71.5 to 72.7** | 93 to 98 |
| Real pulse, VP9 | 95 | 91.9 to 99.3 | 90.7 to 96.9 | 0 to 93 |
| Real pulse, VP8 | 95 | 89.8 to 97.0 | 45.5 to 83.0, no steady reading | 0 to 36 |

One run, the last 15 seconds of each stretch. The erased row has only three far-end readings, because the SDK stopped partway through it. The demo video ([docs/demo.mp4](docs/demo.mp4)) shows this run up to the VP8 step, which I left out of the cut. The raw readings are in [`results/demo-run.jsonl`](results/demo-run.jsonl), and `node results/table.js` recomputes the table from them. It also prints a row for the seconds right after the alibi was switched on, when neither end had a reading.

![Both SmartSpectra readings over the VP9 part of the run](docs/run.png)

Erasing removes about nine tenths of the colour signal and the reader still finds the pulse. Painting a stronger pulse on top is what works.

The two gaps in the log are real. My laptop dropped below 25 frames a second with two readers running, the SDK stopped, and the app restarted it.

### Don't trust the codec to hide it

In this run the far end got no steady pulse from VP8 in the 45 seconds I gave it. In [an earlier run](results/earlier-run.jsonl) with a pulse of 88 it lost the pulse for about 17 seconds after the switch to VP8 (readings from 78 to 133), then settled at 87 to 89 with confidence of 77 to 95. So VP8 sometimes delays the reading, and sometimes the reading comes back.

A separate pixel test had made VP8 look safe. With a 0.8% pulse going in, this much came out of the call (green channel, no SDK involved, noise-free test image):

| Codec | Pulse left after the call |
|---|---|
| VP9 | 0.657% |
| VP8 | 0.001% |
| VP8 with `contentHint = 'detail'` | 0.551% |

I don't know yet why the two tests disagree.

### All the logs

| File in `results/` | What it is |
|---|---|
| `demo-run.jsonl` | The run above |
| `earlier-run.jsonl` | An earlier build: painted 88, erase, alibi of 60 (far end read 59.4 to 60.5), then VP8 |
| `vp8-alibi-run.jsonl` | Alibi of 60 on VP8. It did not hold: 71.5 to 87.4, confidence 58 or less |
| `sway-run-1.jsonl`, `sway-run-2.jsonl` | The test face swaying. Neither end got a reading |
| `no-pulse-photo.jsonl` | The photo with no pulse painted on, fed straight to one reader. It still returned 58.2 to 85.2, 14 of 18 with confidence of 50 or more. So a confident number alone proves little; check that it follows the pulse |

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

The first screen starts you with an alibi of 64 already on, so the call never gets your real pulse first. Untick that box to start with your real one. The test face always starts uncovered.

Then either:

- press **Use the test face instead** to see it work with no camera. It starts at 72. Press **Stay at my pulse right now**, then **Speed this heart up to 95**; the climb takes 40 seconds. Or
- tick the consent box and press **Turn on my camera**. Sit still, facing the camera, with your chest in frame and steady light. **Check it on me, 4 min** then takes you through six steps (still, alibi on, squats, heart up, talking, moving your head) and shows what the call could read in each.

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
| `src/check.js` | The four minute check: its six steps and the table at the end. |
| `src/pixels.js` | Runs the filter in a worker, frame by frame. |
| `src/you.js` | Camera, face box from the SDK's landmarks, call, chart, verdict. |
| `src/them.js` | The far end of the call. |
| `main.js` | Starts two processes, because the native SDK keeps its state per process. |

For each frame the filter takes the face box from SmartSpectra's landmarks, splits it into an 8 by 10 grid, and pulls each cell's average colour back to its slow-moving mean. That is the erase step. The alibi step then multiplies skin by a small wave at your chosen rate, strongest in green. The alibi wave is about 0.8% of green, less in red and blue. I can't see it by eye.

The painted test pulse and the alibi come from the same few lines of code, with the same shape and strength. That makes the test clean, and it also makes it easier than a real heart would be.

## Limits

- **Tested on a synthetic face only, so far.** The table is the Mona Lisa, not a person.
- **Shown on VP9 only.** In a VP8 run the alibi did not hold (see the logs above). The app uses VP9 by default.
- **It needs a fast enough computer.** The SDK wants 25 frames a second or more. Below that it stops, the app restarts it, and you get a gap of several seconds or more with no reading.
- **It needs a still head.** With the test face swaying, neither end got a reading, so I can't say whether the alibi holds while you move.
- **The real pulse is not gone.** In my pixel tests about 7 to 10% of it stayed under the alibi. SmartSpectra reports the louder one. Someone who knows about this trick could look for the quieter one.
- **Only the pulse is covered.** Breathing moves your shoulders, and Alibi leaves that alone.
- **It is not a Zoom or Meet plug-in.** The call is between two windows on one computer. Feeding another app would need a virtual camera, and I have not tested that.
- **No installer.** As I read SmartSpectra's terms, I may not hand out the SDK inside a packaged app, so you build it from source with your own key.
- **Turn it off for telehealth.** A clinician reading your pulse from video would read the wrong one.

## Consent, data and terms

- Nothing is measured until you tick the consent box and turn the camera on. Only you should be in frame, and you must be 18 or older.
- Alibi asks SmartSpectra for pulse rate and, on your side only, face landmarks. The landmarks place the filter.
- Video is processed on your computer. The SDK checks your API key online, and measurements may be sent to Presage under [their privacy policy](https://api.physiology.presagetech.com/privacypolicy). SDK telemetry is switched off in `src/reader.js`.
- Alibi keeps 90 seconds of readings in memory for the chart. Closing the window clears it. If you tick **Save the numbers from this session**, the readings (never the picture) also go to a file in `readings/`, which git ignores.
- Do not point it at anyone who has not agreed. Do not use the readings to judge a person's health, honesty, or fitness for a job, a loan or a policy.
- These terms are between you and this project, not Presage. The app comes as is, with no warranty from me or from Presage, and Presage is not liable for it. Do not use it for diagnosis or treatment, and do not reverse engineer the SDK inside it. Questions go to this repository's issues.

## Credit

- Measurement: Presage SmartSpectra Node SDK, under Presage's own terms. It is a dependency and is not covered by this repository's licence.
- Test face: *Mona Lisa*, Leonardo da Vinci. C2RMF photograph, retouched, from Wikimedia Commons, public domain. Cropped and extended here.
- Changing the pulse in a face video is not a new idea. [PulseEdit](https://doi.org/10.1109/TIFS.2022.3142993) did it for recorded video. What I add is doing it live in a call and checking the far end with a separate reader.

Code: MIT, see [LICENSE](LICENSE).
