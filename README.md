# Seventy Beats

Your face lights up in the dark with your own blood, the camera dives into it, and you ride once around the body behind a golden atom. Your own heartbeat is the only thing that pushes you.
A lap takes 70 heartbeats: heart, artery, capillary, vein, heart, lungs and home. At rest, about 70 beats move as much blood as a body holds.

On the way the light splits in two. One beats with your heart and the other with a stranger's. The pushes stop, and all you have is the sound of your own heart. **Which one is you?**

In the lungs you take control. Breathe in and your heart speeds up: your light climbs. Breathe out and it sinks. You see yourself move your own heart.

![Inside the lungs: a gold line rises and falls with each breath, and the light is the heart](images/lungs.jpg)

At the end you get a picture made by your heartbeats: one red cell for each beat that the camera measured, clockwise, farther out when your heart was faster. In this one, the waves on the left are three slow breaths.

![A ring of 104 red cells joined by a gold line. On the left the line makes three big waves. The text says: My breath moved it from about 72 to 98 beats per minute](images/heart-picture.jpg)

The pulse and the breath come from an ordinary webcam, read by the [Presage SmartSpectra SDK](https://smartspectra.presagetech.com/docs/nodejs).

**[Ride your own heartbeat in your browser](https://josegas.github.io/seventy-beats/)**: no key and nothing to install. The page has a small pulse reader of its own, and your video never leaves the tab. The app reads better: SmartSpectra finds more people and sees your breath ([both measured](RESULTS.md#the-web-page-without-smartspectra)). No webcam? The page also has a real SmartSpectra ride, saved as numbers.

**Tested against a finger sensor on 18 people**, 21 to 77 years old, from public recordings. In 16 of them, the app's pushes and the sensor's heartbeats were one apart or less. Run `npm run people` to see it, or read [RESULTS.md](RESULTS.md), which also tells what failed.

**You do not have to sit right.** SmartSpectra refused 13 of 20 recorded people because their chest did not fit in the picture. Here the app places the picture by itself. It read all 11 of them that were tried again, and nobody had to move.

Illustration, not to scale. Not a medical device.

## Run it

Needs Node.js 22.12 or newer, a webcam and a Presage key. Linux also needs a working Vulkan driver. It has only been tested on Linux (Mint). SmartSpectra also runs on Windows and on Macs with Apple chips, but nobody has tried this app there yet.

```
git clone https://github.com/Josegas/seventy-beats
cd seventy-beats
npm install
npm start
```

The app asks for the key once, on its first screen. It is free at [physiology.presagetech.com](https://physiology.presagetech.com), and it stays in a file on your computer (`.env`) that Git ignores. No key? Choose **Try it with a simulated heart**. The first start downloads Electron, so it takes longer.

Then press **Turn on my camera** and hold still. A ring finds your face and closes in about 15 seconds, and the ride begins. Everything else comes by itself.

- Sit as you always do, with some light on your face and the sound on.
- Headphones help: the heartbeat is very low. Use wired ones, because Bluetooth delays the sound.
- On Linux, install `v4l-utils`. The app uses it to keep the camera at a steady speed and to give its settings back when you leave.
- `npm start -- --windowed` opens a window instead of full screen. `npm start -- --plain-camera` lets SmartSpectra open the camera, without the app's help to place you.

| Key | What it does |
| --- | --- |
| ←, → | Two hearts: choose the light that is you. There are buttons too |
| L | Go straight to the lungs, and breathe there again |
| G | Two hearts: start now and play without an end, or turn it off |
| H | Two hearts, camera on: turn off the sound of your heart and play by feel, with two fingers on your neck. Press it again to hear it |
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
Each push goes out 0.25 seconds before the peak of the camera's wave, because that is about when you feel it in your neck.
When the late wave arrives, the app checks its own prediction and reports it after the ride.

- It says `Every push is your heartbeat.` only with a clear pulse, and after at least 4 of its last 6 checked pushes landed. Until then it says `Following your pulse rate.`
- If the pulse reading jumps more than 10 per minute above its last 20 seconds, the pushes stop and the app says so. A camera can misread a pulse, and [it happened](RESULTS.md#what-went-wrong).
- Your calm pulse and your pulse now are on screen, with a line of the last two and a half minutes. When the pulse goes up, the ride gets brighter and louder. It says `Your pulse went up` only after 4 seconds in a row at least 12 per minute above calm, with a clear reading among them.
- Without a pulse there are no pushes. If your face goes away, the ride slows down, goes dark and tells you why.
- `LIVE`, `REPLAY` and `SIMULATED` are never mixed, and the label is always on screen.

### You do not have to sit right

SmartSpectra reads nothing while a face is too low, too high, to one side, too dark, or without room for the chest under it. In the first 14 sessions with a real person, those warnings stopped the pulse for 12 minutes. So the app does that work (`src/framing.js`):

- It places each frame of the camera inside a taller one, so there is always room under the face. The empty part is gray: SmartSpectra looks at the whole frame, and with black around the picture it said "too dark" to a well lit face. SmartSpectra also returns the points of the face, and with them the app puts the face where it is read best.
- The picture keeps its size, because a face drawn smaller gave a dirtier pulse. Only an extremely near or a far face is resized, and then every pixel of the camera counts the same.
- If you slide on the chair, it follows you, half a pixel per frame. Faster, SmartSpectra takes it for movement and loses the pulse.
- It never changes the colors of the picture, because your pulse is in them.
- Any reading still has to pass the same checks: no clear pulse, no ride. In near darkness, when SmartSpectra is not sure, nothing pushes and the app asks for a lamp.

### Your blood, on your face

With each heartbeat more blood reaches the skin, and its color changes by about 1% or less. SmartSpectra's pulse wave says when. When the first pulse comes, the app compares the last 11 seconds of the picture, in 80 by 60 parts, with that wave (`src/renderer/blood.js`).
Only skin follows it, so your face appears by itself. The app does not look for a face. What glows is measured, and it beats with the wave the camera saw a second and a half before. When nothing stands out from chance, there is no glow.

### Two hearts

Once in every lap, in the artery, a stranger's heart comes in (`src/renderer/two-hearts.js`):

- One light flashes with your pushes. The other flashes with the recorded rhythm of a real person, played 6% to 20% faster or slower than you.
- Both lights look the same. The blood moves at a steady speed, and the numbers are hidden, so only the rhythm can tell you.
- You hear your own heart, as the camera reads it. Many people cannot find their pulse, so this is the normal way to play. Press H to turn it off and use only your fingers.
- A round needs a clear pulse from start to end. If the pulse is lost, the round does not count.
- The result always says what luck alone would give. The first person to play got 10 of 11 by ear.
- In a replay and on the web page you cannot feel the heart, so you hear it.

### Your breath moves your heart

A heart speeds up when you breathe in and slows down when you breathe out ([why](https://www.vumc.org/autonomic-dysfunction-center/sinus-arrhythmia)). In the lungs you see it happen (`src/renderer/lungs.js`):

- Two words lead you: breathe in, breathe out, 5.5 seconds each. The walls open and close with your real chest, less than 0.1 seconds late.
- The light is your heart: higher is faster. Its line and its number come only from heartbeats that the camera measured, never from predicted ones, so they are a moment late. With closed eyes you hear it: each beat is a note, higher when your heart is faster.
- There is nothing to press and nothing to guess. After two or three breaths it tells how far your heart moved. It says that your breath did it only when both clearly went together. If your pulse is lost, it waits for it.

`npm test` checks all this with a pretend heart whose true beats are known, a pretend SmartSpectra that refuses bad places, the rhythms of five real people, and the 18 recorded people. No camera or key needed.

The web page lives in `docs/`, made from the app's own code with `npm run web`. On a slow graphics card, the app and the page draw a lighter picture by themselves, then enlarge it to the screen's own size with smooth edges.

## Consent and data

- The camera stays off until you press **Turn on my camera**. The button to turn it off is always on screen.
- Video is processed on your computer. This app does not save it or send it. A hidden window opens the camera and hands each frame to the main process, which places it and gives it to SmartSpectra. The window you see gets numbers and, only while it shows you, a small picture that is drawn and forgotten. Until the first pulse it also gets the average color of 80 by 60 parts of the picture, kept for 14 seconds in memory to find the glow.
- Each camera session is saved on your computer, in `sessions/`, as numbers only: time, pulse, confidence, pulse wave, breath, camera speed, camera warnings, how bright your face was, where the picture was placed, pushes, test keys, your answers in the game, how clear the glow was, and score. No images and no name. Git ignores that folder. Delete a file, or the whole folder, to erase it.
- The web page is the same window. If you turn on your camera there, a small reader in the page (`src/renderer/reader.js`, not SmartSpectra) finds your face and looks at the color of its skin. Nothing is saved unless you press **Save this picture** at the end, and the page's own rules do not let it connect to anything. If your face is burned white, it lowers the exposure of your camera, and gives it back when you turn it off. Its one real ride was shared on purpose by the person who made it: pulse, confidence, pulse wave and breath, with no date, name or image.
- SDK telemetry is off. The SDK still contacts Presage to check the key and count camera time, and sends it measurements like your pulse and breathing rate, never images. Presage uses an AI service (Anthropic) to write Insights from them. This app never shows them, and nobody can turn that off yet. See sections 4.2, 4.4 and 7.4 of the SDK part of the [Presage privacy policy](https://presagetech.com/legal/privacy-policy/).

## Credits

- The scene is drawn in code with [three.js](https://threejs.org). The red blood cell shape follows Evans and Fung (1972).
- The 18 people come from Egorov, K., et al. (2025), [Gaze into the Heart](https://doi.org/10.1145/3746027.3758255), ACM Multimedia. [MCD-rPPG](https://huggingface.co/datasets/kyegorov/mcd_rppg), CC BY 4.0. This repository has only numbers made from their videos, never a picture.
- The web page's reader uses the method of Wang et al. (2017), [Algorithmic Principles of Remote PPG](https://doi.org/10.1109/TBME.2016.2609282). It finds the face with [pico](https://github.com/nenadmarkus/pico) by Nenad Markus (MIT, `web/pico/`).
- Making the color of blood visible follows [Eulerian Video Magnification](https://people.csail.mit.edu/mrub/evm/) (Wu et al., MIT, 2012).
- The strangers in the game, and the heartbeat rhythms in the tests, come from Irurzun, I. M., Garavaglia, L., Defeo, M. M., & Thomas Mailland, J. (2021), [RR interval time series from healthy subjects](https://doi.org/10.13026/51yd-d219), PhysioNet, CC BY 4.0.
- Advice from other participants that shaped this build: camera in the main process, and your face in the upper third of the picture, from [Long Exposure](https://dev.to/timothy_akanbi/long-exposure-a-daguerreotype-that-takes-a-minute-because-the-sdk-does-113l); limiting how many pixels are drawn, from [Through the Storm](https://dev.to/vadim_albarov/through-the-storm-three-minutes-from-tense-breathing-to-calm-guided-by-the-sea-51ha); giving exposure back on Linux, from [Glassbreath](https://dev.to/anishisbusy/glassbreath-blow-a-glass-vessel-with-your-own-breathing-pgi).
