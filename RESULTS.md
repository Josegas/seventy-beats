# Results

What was measured, how, and what went wrong. Numbers that were not measured are not here.

A push is **on time** when it lands within 150 ms of a heartbeat.

## With a real person in front of the camera

Not done yet. These are the four tests, and what counts as a pass:

| Test | How | Goal | Result |
| --- | --- | --- | --- |
| Neck | 60 s with two fingers on the neck, tapping on every beat felt, picture and sound off | 8 of 10 taps within 150 ms of a push | |
| Count | 30 s counting beats on the neck against the pushes, three times | 3 or fewer apart, all three times | |
| Squats | Pulse at rest, 10 to 15 squats, sit down again | Pulse up by 15 or more, and it shows | |
| Leaving | Stand up from the chair five times | The ride stops in under 5 s, all five times | |

How to run them, with the camera on:

- `B` hides the picture and the sound. Seeing or hearing the pushes would move your finger.
- `Space` notes a beat you feel. `M` marks a moment, such as the start of a count or standing up.
- `Esc` turns the camera off and saves the numbers. `npm run results` prints them.

The neck test is also compared with a plain metronome at the same average pace. A clock that really follows the heart has to beat it.

## Without a person

### Real heartbeats, simulated camera

Heartbeat rhythms of 13 healthy people, 15 to 55 years old, from a [public PhysioNet dataset](https://doi.org/10.13026/51yd-d219).
They were turned into a pulse wave with the beat shape and the noise of a real webcam recording (as it was, 1.4 times and 2 times stronger), and delivered as late as the SDK delivers it.
Seven people were used to choose the settings of the beat clock. The other six were only used to check them:

| Six people not used for tuning, 72 rides of about one minute | First version | Now |
| --- | --- | --- |
| Pushes on time, clear pulse | 79% | 87% |
| Pushes on time, all | 73.5% | 83% |
| 30-second counts: worst difference between pushes and heartbeats | 2 | 2 |
| Its own score, next to the true one | 80%, true 79% | 88%, true 87% |

The first version averaged the last six beats. A heart changes pace with every breath, so the newest beats now decide.

### Two public webcam recordings

Made by other participants with the SDK, and played through this app:

| Recording | First version | Now |
| --- | --- | --- |
| [Glassbreath](https://github.com/Sarcastic-Soul/glassbreath), clear signal: on time on a clear pulse | 81% of 62 pushes | 79% of 61 pushes |
| [Long Exposure](https://github.com/TimothyBabatu13/long-exposure), noisy signal: on time | 28% of 67 pushes | 33% of 69 pushes, no better than luck (about 36%) |
| Long Exposure: said "Every push is your heartbeat." | For 1.4 s, and it was not true | Never |

- The change that helped the six people did not help on the clear recording. It is one person and 61 pushes, so it settles nothing.
- With a noisy signal the pushes only follow the pulse rate. That is why the app must earn the sentence: a clear pulse, and 4 of its last 6 checked pushes on time.
- The "true" beats of these recordings are the peaks of SmartSpectra's own wave, found afterwards. They are not an ECG.

### Speed

Full screen on a laptop with an RTX 3050 and a 144 Hz screen: 72 frames per second, held on purpose, with 95% of the frames under 14 ms.
Measured with the simulated heart while another program was using the same graphics card.

## What went wrong

The first two tries with a real person found no pulse. The key and the camera worked, at 30 frames per second.
In two public recordings the first pulse came 12 to 16 seconds after the last camera warning. These tries never got that long without one:

| Try | Length | What SmartSpectra said | Longest time without a warning |
| --- | --- | --- | --- |
| 1 | 40 s | Chest not visible 91%, too dark 9% | 0 s |
| 2 | 178 s | Chest not visible 65%, face too high 15%, too dark 13%, fine 5%, other 2% | 4 s |

- In the first try the person could not see what the camera saw. Now the app shows the picture, with an outline to sit in, until it finds the pulse.
- The second try jumped 50 times between "face too high" and "chest not visible". Most likely the person sat too close for both to fit. The app asked them to tilt the screen down, then the camera up, in circles, and its words changed 62 times.
  Now it says to move back, keeps each warning for at least 2 seconds unless things get better, and a bar counts the good seconds in a row. With the numbers of that same try, the words change 16 times.
- After the second try the webcam's backlight setting was off. The SDK probably did it, and the app only gave exposure and white balance back. Now it gives back every setting that changed.

Found while reviewing the code, before that first try, and fixed:

- A key corrected in `.env` was ignored until the app was restarted.
- If the SDK failed to stop, the app skipped the step that closes the camera. Now it always closes it, and it says so when the camera does not confirm.
- After a laptop sleeps, the clock of the window would fall behind and the pushes would be out of step.
- One version of the beat clock was as precise as the final one but skipped beats, up to 10 in 30 seconds. Counting them caught it.
