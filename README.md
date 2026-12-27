# Seventy Beats

You ride once around the body, behind a golden atom, and your own heartbeat pushes you forward. A lap takes 70 heartbeats: heart, artery, capillary, vein, heart, lungs and home. At rest, about 70 beats move as much blood as a body holds.
The pulse comes from an ordinary webcam, read by the [Presage SmartSpectra SDK](https://smartspectra.presagetech.com/docs/nodejs).

**[Try it in your browser](https://josegas.github.io/seventy-beats/)**: one real ride, saved as numbers, or a simulated heart. No camera, no key, nothing to install.

> Work in progress. The live ride works with a real webcam and was tested with a person: see [RESULTS.md](RESULTS.md).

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

The first start downloads Electron, so it takes longer. No key? Choose **Try it with a simulated heart**.

- Sit about 80 cm (an arm's length) from the screen, facing a lamp or a window. You see yourself, with an outline that shows where your head and shoulders go.
- Then hold still. The first pulse needs about 15 good seconds in a row, and a bar counts them. Any slip, even a very short one, starts the count again.
- Headphones help: the heartbeat is very low. Use wired ones, because Bluetooth delays the sound.
- On Linux, install `v4l-utils`. The app uses it to keep the camera at a steady speed and to give its settings back when you leave.
- `npm start -- --windowed` opens a window instead of full screen.

| Key | What it does |
| --- | --- |
| C | Camera on: hide your own picture, or bring it back |
| D | Show the numbers: frames per second, pulse, confidence, wave, score |
| F | Full screen on or off |
| R | On the first screen: replay the last saved ride, camera off |
| Esc | Turn the camera off and see how the ride went. Press it again to quit |
| Space, 1, 2, 0 | Simulated heart only: one beat, 70 per minute, 105 per minute, stop. There are buttons too |
| B | Camera on: start the neck test, which then runs by itself. Press it again to cancel. [How it works](RESULTS.md#the-four-tests) |
| Space, M | Camera on, for testing: note a beat you feel (a click works too during the neck test), mark a moment. `npm run results` prints what they show |

## How a heartbeat becomes a push

The pulse wave reaches the app more than a second after the heart moved, so pushing on each peak would be one or two beats late.
The beat clock (`src/renderer/beat-clock.js`) looks at the last beats, predicts the next one and pushes then.
A heart changes pace with every breath, so the newest beats count the most.
When the late wave arrives, the app checks its own prediction and reports it after the ride.

- It says `Every push is your heartbeat.` only with a clear pulse, and after at least 4 of its last 6 checked pushes landed. Until then it says `Following your pulse rate.`
- If the pulse reading jumps more than 10 per minute above its last 20 seconds, the pushes stop and the app says so. A camera can misread a pulse, and [it happened](RESULTS.md#what-went-wrong).
- Your calm pulse and your pulse now are on screen, with a line of the last two and a half minutes. When the pulse goes up, the ride gets brighter and louder. It says `Your pulse went up` only after 4 seconds in a row at least 12 per minute above calm, with a clear reading among them.
- Without a pulse there are no pushes. If your face or the light goes away, the ride slows down, goes dark and tells you why.
- `LIVE`, `REPLAY` and `SIMULATED` are never mixed, and the label is always on screen.

`npm test` checks all this with a pretend heart whose true beats are known, including the rhythms of five real people. No camera or key needed.

The web page lives in `docs/`, made from the app's own code with `npm run web`. On a slow graphics card, the app and the page draw a lighter picture by themselves.

## Consent and data

- The camera stays off until you press **Turn on my camera**. The button to turn it off is always on screen.
- Video is processed on your computer. This app does not save it or send it. The camera runs in Electron's main process. The window gets numbers and, only while it shows you, a small picture that is drawn and forgotten.
- Each camera session is saved on your computer, in `sessions/`, as numbers only: time, pulse, confidence, pulse wave, camera speed, camera warnings, pushes, test keys and score. No images and no name. Git ignores that folder. Delete a file, or the whole folder, to erase it.
- The web page is the same window without a camera. Its one real ride was shared on purpose by the person who made it: pulse, confidence and pulse wave, with no date, name or image.
- SDK telemetry is off. The SDK still contacts Presage to check the key and count camera time.

## Credits

- The scene is drawn in code with [three.js](https://threejs.org). The red blood cell shape follows Evans and Fung (1972).
- The heartbeat rhythms in the tests come from Irurzun, I. M., Garavaglia, L., Defeo, M. M., & Thomas Mailland, J. (2021), [RR interval time series from healthy subjects](https://doi.org/10.13026/51yd-d219), PhysioNet, CC BY 4.0.
- Advice from other participants that shaped this build: camera in the main process, and your face in the upper third of the picture, from [Long Exposure](https://dev.to/timothy_akanbi/long-exposure-a-daguerreotype-that-takes-a-minute-because-the-sdk-does-113l); limiting how many pixels are drawn, from [Through the Storm](https://dev.to/vadim_albarov/through-the-storm-three-minutes-from-tense-breathing-to-calm-guided-by-the-sea-51ha); giving exposure back on Linux, from [Glassbreath](https://dev.to/anishisbusy/glassbreath-blow-a-glass-vessel-with-your-own-breathing-pgi).
