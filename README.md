# Seventy Beats

You ride inside an artery, behind a golden atom, and your own heartbeat pushes you forward.
The pulse comes from an ordinary webcam, read by the [Presage SmartSpectra SDK](https://smartspectra.presagetech.com/docs/nodejs).

> Work in progress. The live ride works from end to end with a simulated camera. Tests with real people come next.

Illustration, not to scale. Not a medical device.

## Run it

Needs Node.js 22.12 or newer, a webcam and a Presage key. Linux also needs a working Vulkan driver.

1. Get a key at [physiology.presagetech.com](https://physiology.presagetech.com).
2. Copy `.env.example` to `.env` and paste the key there. Git ignores `.env`.
3. Run:

```
npm install
npm start
```

No key? Choose **Try it with a simulated heart**.

- Sit still, face a lamp, and keep your face and shoulders in view.
- Headphones help: the heartbeat is very low.
- On Linux, install `v4l-utils`. The app uses it to keep the camera at a steady speed and to give its automatic exposure back when you leave.
- `npm start -- --windowed` opens a window instead of full screen.

| Key | What it does |
| --- | --- |
| D | Show the numbers: frames per second, pulse, confidence, wave, score |
| F | Full screen on or off |
| R | On the first screen: replay the last saved ride, camera off |
| Esc | Turn the camera off and see how the ride went. Press it again to quit |
| Space, 1, 2, 0 | Simulated heart only: one beat, 70 per minute, 105 per minute, stop |

## How a heartbeat becomes a push

The pulse wave reaches the app more than a second after the heart moved, so pushing on each peak would be one or two beats late.
The beat clock (`src/renderer/beat-clock.js`) looks at the last beats, predicts the next one and pushes then.
When the late wave arrives, the app checks its own prediction and reports it after the ride.

- With a clear pulse it says `Every push is your heartbeat.` With a doubtful one it only says `Following your pulse rate.`
- Without a pulse there are no pushes. If your face or the light goes away, the ride slows down, goes dark and tells you why.
- `LIVE`, `REPLAY` and `SIMULATED` are never mixed, and the label is always on screen.

`npm test` checks all this with a pretend heart whose true beats are known.

## Consent and data

- The camera stays off until you press **Turn on my camera**. The button to turn it off is always on screen.
- Video is processed on your computer. This app does not save it or send it. The camera runs in Electron's main process, and only numbers reach the window.
- Each camera session is saved on your computer, in `sessions/`, as numbers only: time, pulse, confidence, pulse wave, camera speed, camera warnings, pushes and score. No images and no name. Git ignores that folder. Delete a file, or the whole folder, to erase it.
- SDK telemetry is off. The SDK still contacts Presage to check the key and count camera time.

## Credits

- The scene is drawn in code with [three.js](https://threejs.org). The red blood cell shape follows Evans and Fung (1972).
- Advice from other participants that shaped this build: camera in the main process, from [Long Exposure](https://dev.to/timothy_akanbi/long-exposure-a-daguerreotype-that-takes-a-minute-because-the-sdk-does-113l); drawing at 1.2 megapixels, from [Through the Storm](https://dev.to/vadim_albarov/through-the-storm-three-minutes-from-tense-breathing-to-calm-guided-by-the-sea-51ha); giving exposure back on Linux, from [Glassbreath](https://dev.to/anishisbusy/glassbreath-blow-a-glass-vessel-with-your-own-breathing-pgi).
