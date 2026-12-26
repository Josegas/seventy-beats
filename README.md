# Seventy Beats

You ride inside an artery, behind a golden atom, and your own heartbeat pushes you forward.
The pulse comes from an ordinary webcam, read by the [Presage SmartSpectra SDK](https://smartspectra.presagetech.com/docs/nodejs).

> Work in progress. The scene runs with a **simulated** heart, and the camera already reads a **live** pulse.
> Joining the two is the next step.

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
| D | Show the numbers: frames per second, pulse, confidence, wave |
| F | Full screen on or off |
| Esc | Turn the camera off and quit |
| Space, 1, 2, 0 | Simulated heart only: one beat, 70 per minute, 105 per minute, stop |

## Consent and data

- The camera stays off until you press **Turn on my camera**. The button to turn it off is always on screen.
- Video is processed on your computer. This app does not save it or send it. The camera runs in Electron's main process, and only numbers reach the window.
- Each camera session is saved on your computer, in `sessions/`, as numbers only: time, pulse, confidence, pulse wave, camera speed and camera warnings. No images and no name. Git ignores that folder. Delete a file, or the whole folder, to erase it.
- SDK telemetry is off. The SDK still contacts Presage to check the key and count camera time.

## Credits

- The scene is drawn in code with [three.js](https://threejs.org). The red blood cell shape follows Evans and Fung (1972).
- Advice from other participants that shaped this build: camera in the main process, from [Long Exposure](https://dev.to/timothy_akanbi/long-exposure-a-daguerreotype-that-takes-a-minute-because-the-sdk-does-113l); drawing at 1.2 megapixels, from [Through the Storm](https://dev.to/vadim_albarov/through-the-storm-three-minutes-from-tense-breathing-to-calm-guided-by-the-sea-51ha); giving exposure back on Linux, from [Glassbreath](https://dev.to/anishisbusy/glassbreath-blow-a-glass-vessel-with-your-own-breathing-pgi).
