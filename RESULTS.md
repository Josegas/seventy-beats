# Results

What was measured, how, and what went wrong. Numbers that were not measured are not here.

A push is **on time** when it lands within 150 ms of a heartbeat.

## 18 people, against a sensor on their finger

The person who made this app tested it alone, so the rest of the people came from a public collection: [MCD-rPPG](https://huggingface.co/datasets/kyegorov/mcd_rppg) (Egorov et al., 2025, CC BY 4.0), videos of adults with a pulse sensor on a finger, at rest and after 15 squats.
Twenty were drawn at random before seeing any result, 5 in each age group, half of them after squats. SmartSpectra read 77 to 85 seconds of each video at real speed. **`npm run people` plays those numbers through today's app and prints this table.** It needs no camera, key or credits.

| | |
| --- | --- |
| People read | 18 of 20, from 21 to 77 years old |
| Same number of pushes as heartbeats of the finger | 11 of 18 |
| One apart or less | 16 of 18 |
| Pushes on a clear pulse, within 150 ms of the finger | 973 of 1,209 (80%) |
| A metronome that already knows each person's average pace | 844 of 1,209 (70%) |

- **Two people were left out.** In one, SmartSpectra said there was more than one face and read nothing. The other file says 24 pictures per second and was filmed at 30, so its clock is wrong.
- **An empty strip was added under 11 of these videos.** They cut the chest, SmartSpectra said "chest not visible" and read nothing. The strip leaves the face as it was. A person in front of the app moves back instead.
- **It fails with a very uneven heartbeat.** One person got 97 pushes for 69 beats of the finger. The electrocardiogram in the collection shows gaps from 0.4 to 2 seconds. The app expects the next beat to look like the last ones.
- Another person got 85 pushes for 79 beats, and the cause is not known.
- In 6 of 17 people the metronome did as well as the app, or better. In the other 11 the app won, in some by a lot: 87% against 41%, or 88% against 33%. One more person never had a clear pulse, so there was nothing to score.
- The finger's own delay is taken away for each person, for the app and for the metronome. In these files the finger's signal is upside down, which was noticed after the first results and corrected for everyone.
- These videos are indoors, sitting, with little variety of skin tones. This says nothing about other conditions.

### Anyone can sit down

SmartSpectra refused 13 of those 20 people as the camera saw them: "Place more of the chest in view", and not one pulse. They sat in front of a webcam like anybody would.
The same happened in the first 14 sessions with a real person. The warnings that lasted more than 3 seconds add up to 12 minutes. No pulse came during any of them: 87% of that time the face was in a bad place, and 13% it was too dark.

So the app now places the picture by itself (`src/framing.js`). It was tried with the real SmartSpectra on the refused videos:

| | As the camera sees them | Placed by the app |
| --- | --- | --- |
| Refused people who were read | 0 of 11 | 11 of 11 |
| First pulse | never | after 13.1 s (the middle one; from 12.5 to 19.6) |

- Two of the 13 are not in the table: one video has two faces, which SmartSpectra does not read, and the other has a wrong clock.
- **Gray, not black.** The table was made with black around the picture. Then a real ride showed that SmartSpectra says "too dark" to a well lit face when there is a lot of black (see [the thirteenth ride](#thirteenth-ride-the-first-that-places-itself)). One video was faded to black twice: with black around it the warning came when the face had 28 of 255 of brightness, and with gray it never came, not even at 9. So now the empty part is gray.
- **Sliding on the chair.** One video was moved 250 pixels to one side in 10 seconds. The app followed, there was no warning, and the pulse never stopped. The confidence fell to 35 for a few seconds while the app moved, so now it moves at half that speed.
- **A fifth of the light.** Two videos were darkened to 20%, with noise added. With gray around them there was no warning, the first pulse came after 12.5 seconds, and the pulse was almost the same as in full light (within 1 per minute in both people). An earlier version made the picture brighter instead. It read worse (up to 2.6 per minute away, with less confidence), so that code is gone. A real dark room can be worse than this.
- **Almost dark.** With about a tenth of the light that earlier version found the face, but the pulse was wrong: it moved between 75 and 102 per minute, when the same person read 71 to 75 in full light. SmartSpectra was not sure either (21 to 45 of 100). So when a face is that dark and SmartSpectra is not sure, nothing pushes and the app asks for a lamp. Playing the three dark sessions again, their 15 pushes went to 0, and the good rides kept all of theirs.
- **The webcam slows down in the dark.** Opening it in a window lets it do so, and SmartSpectra needs 30 frames per second. Found in the settings of a real webcam. The app now asks for a steady speed again after opening it.
- **The pushes.** The whole app with one of the refused people: 32 of 35 pushes within 150 ms of a heartbeat the camera saw.
- **It crashed first.** SmartSpectra compares each frame with the one before, and closes the whole app when their size changes. The first version changed it. Now the size is always the same, and a test watches it.

### The web page, without SmartSpectra

SmartSpectra needs the app and a key, so few people would ever try their own heart. The web page now has a small reader of its own (`src/renderer/reader.js`). It finds your face, and reads only the color of its skin, in the browser.
It was measured with the videos of the same 18 people. Its numbers were chosen with the first 77 to 85 seconds of each video. The part after second 90 was only used to check them, more than once.

| 18 people | SmartSpectra, first part | The page, first part | The page, second part |
| --- | --- | --- | --- |
| Pushes and finger heartbeats one apart or less | 16 | 9 | 9 |
| With a clear pulse at some moment | 17 | 14 | 13 |
| Pushes on a clear pulse, on time | 973 of 1,209 (80%) | 730 of 802 (91%) | 552 of 609 (91%) |
| A metronome that already knows each pace | 844 of 1,209 (70%) | 542 of 802 (68%) | 490 of 609 (80%) |
| Pushes on time with 7.5 pictures per second, as in weak light | not tried | 588 of 680 (86%) | 514 of 583 (88%) |

- **SmartSpectra is the better reader.** It follows almost everybody from start to end, and it sees the breath. The page is right when it is sure, but it is sure less often: that is why its 91% and the 80% cannot be compared.
- **A face without a pulse.** The first version pushed in 34 of 50 pretend faces without a heartbeat. Now two halves of the face, read apart, must show the same beat, and its colors must change like blood does: green more than red. After that: no pushes in 60 pretend faces. A photo in front of a real camera was not tried.
- **The files blink.** These videos keep one whole picture of every 12, which blinks 2.5 times per second. A live camera does not do that, so it was taken away before reading.
- To repeat it: `node scripts/read-page.mjs folder`, with the videos in that folder. Add `--slow` for the weak light.

#### Four tries with a real webcam, at night

The 18 videos did not show any of this. A real room did:

1. **No pulse.** The page said "Put more light on your face" without measuring the light. A lamp went next to the face, and half of it burned white, where no color is left to read. The wall also had the color of skin, and it hid the pulse. Now the page finds the face with [pico](https://github.com/nenadmarkus/pico), reads nothing outside it, measures its light, says when there is too much, and lowers the camera's exposure where the browser allows it.
2. **No pulse again.** In weak light this webcam gives 7.5 pictures per second, and the reader asked for 12. Now it reads from 6.
3. **It worked, with cuts.** First pulse after 10 seconds, and the pace on screen was the one on a pulse oximeter. But the ride kept stopping, and in the lungs the numbers went higher than on the oximeter.
4. **It worked, without cuts,** after the two changes below. First pulse after 13 seconds, and then a pulse in all 278 readings, for more than two minutes, until the person left. In the try before, 135 of 297 readings had none. The pushes are still guesses: with this slow camera, about 6 of every 10 on a clear pulse were on time.

**The cuts were the ride's own light.** With each push the picture almost doubled its light, and all that red fell on the face: its red changed by about 1.5%, ten times more than its blood changes it. The reader took it for movement and went silent. All the silence came while the picture flashed, and none in the lungs, where the light is steady.

- Now, while the page reads you, the picture is dimmed as much as it brightens. The beat still travels through it, but the light of the whole screen moves by 10% to 19% of its average, and no longer by 120%.
- **It must never follow its own light.** In a closed circle, a pretend face is lit by each push. With the old light, about half of the pushes did not come. With the new one, 32 of 32 did. When the pretend heart stops, the pushes end within 10 seconds, the time that the reader remembers, in 42 of 42 tries, also with the old light. A looser rule was tried first, and it went on for 44 seconds with a stopped heart. It was thrown away.

**The two hearts game could not be played.** The app opens a round only when its last pushes landed on time. With this slow camera that cancelled 8 of the 9 rounds of the last try. The page now asks only to see each heartbeat, and 7 of 8 would have finished. In the 18 people, a round of 9 seconds can be finished by 16 of them, and before by 9 to 13. The price: 80% to 83% of the flashes land on the finger's heartbeat, not 89% to 95%. The pace of the light is off by 1.1% to 1.5%, and the two hearts are 6% to 20% apart.

**The high numbers in the lungs were partly an error.** An oximeter shows an average of several seconds, so it always moves less than single beats. But against the finger sensor, the page's pace also moved 9 to 12 per minute where the finger moved 4 to 5. Now it is softened over seven beats: 5 to 6 per minute, and its highest point is 0 to 0.4 above the finger's. A true wave from 68 to 92 still shows as 71 to 90. The app with SmartSpectra did not need it.

### Pushing earlier

Each push used to aim at the peak of the camera's wave. That peak comes late: from the first rise of a pulse to its top there are about 0.2 s, and in these 18 people the finger's first rise came 0.23 s before it (from 0.20 to 0.33). A neck feels it earlier than a finger. So now each push goes out 0.25 s sooner.
The price is guessing further ahead: 80% on time with these people, where it was 84%.

### Is the two hearts game fair?

The same 18 people, with a pretend player who feels the finger's beats with errors of about 50 ms, and picks the light that fits best after 14 beats:

| The stranger beats | 20% | 16% | 13% | 10% | 8% | 6% faster or slower |
| --- | --- | --- | --- | --- | --- | --- |
| The right light fits best | 100% | 100% | 99% | 98% | 91% | 89% of 168 rounds |

- A round opens only on a clear pulse, and closes without counting when the pulse stops being clear. That happened in 27% of the rounds. Waiting longer cancels fewer (18%) but makes wrong answers more common, so it stays strict.
- **A pretend player is not a person.** A real one got 10 of 11, by ear: [see below](#three-more-rides-two-hearts).

### Does the glow show blood?

It was tried on the same 18 people, with only the 11 seconds that the app has when the first pulse comes. It showed a glow for 14, always on the face or neck, and nothing for the other 4. The app does not look for faces: skin appears because it is the only thing that changes with the pulse wave.
In 11 of these people, the green of the face changed by 0.11% to 0.31% around its average with the pulse, and the wall behind by 0.01% or less.

## With a real person in front of the camera

### First ride

26 December 2026, 170 seconds, a laptop webcam at 640x480:

| | Goal | Result |
| --- | --- | --- |
| First pulse | Under 30 s | 24 s, 11 of them finding a good place |
| Camera speed | 25 frames per second or more | 30, never under 29.9 |
| Delay of the pulse wave | 1 to 2 s | 1.07 s |
| Pushes on a clear pulse, within 150 ms of a heartbeat the camera saw | | 48 of 62 (77%) |

- Of the other 86 pushes, 82 only followed the pulse rate, because the pulse was not clear. The last 4 came just after the signal was lost, so nobody can check them.
- While the screen said "Every push is your heartbeat.", 18 of 20 pushes landed (90%). While it said "Following your pulse rate.", 49 of 88 (56%).
- It depends on how steady the heart is. In the calmest 40 seconds, 41 of 45 pushes were on time (91%). Between seconds 84 and 110, 14 of 32.
- The wave arrives late, so each push is a guess about two beats ahead. Six simple formulas that knew every beat of this ride, with the same delay, got 50% to 60% of them. The app got 65%.
- **Does the app read its own light?** The scene glows red with every push, and in a dark room that could reach the face.
  In this ride it did not happen. The pulse already had that pace before the first push, and in the calm part each push copies the pace the heart had two beats before (correlation 0.71), while the heart does not copy the pushes (0.16 or less). It is only one ride. On the web page, with another reader, that light did get in the way: [see above](#four-tries-with-a-real-webcam-at-night).

### Second ride, and a first try at the neck test

The same day, 110 seconds. First pulse after 28 s, camera at 30 frames per second, wave 1.08 s late. On a clear pulse, 16 of 25 pushes were on time (64%).

- With picture and sound off, 15 of 39 taps landed within 150 ms of a push (38%). **This says nothing about the pushes**, because the taps did not follow the heartbeats the camera saw either: 16 of 39, no better than the same taps in a random order.
  In the last 15 seconds the camera saw 18 heartbeats, and the person tapped 12 times.
- The pulse was lost for 21 seconds just as the person reached for the keyboard to turn the picture off. The test also asked for one hand on the neck and the other on the computer, while holding still.
  Now it starts and ends by itself, and counting in silence is enough.

What to expect, from the numbers of these two rides:

- In any 30 seconds without a stop, there were 0 to 3 more pushes than heartbeats the camera saw.
- With those heartbeats as perfect taps, the neck test would have given 73% to 87% in the first ride and 68% in the second. A real finger gets less, so 80% will be hard.

### Third ride, next to a pulse oximeter

The same day, 166 seconds, picture and sound off. The person read a finger pulse oximeter at the end of each round. The goal, set before the ride, was 6 per minute or less apart, the same as 3 beats in 30 seconds.

| Round | Oximeter | Pushes, last 10 s of the round | Apart | Pushes and heartbeats the camera saw, in the 30 s |
| --- | --- | --- | --- | --- |
| 1 | 72 per minute | 70 per minute | 2 | 42 and 42 |
| 2 | 70 per minute | 77 per minute | 7 | 37 and 38 |
| 3 | 74 per minute | 90 per minute | 16 | 45 and 45 |

- **Only one round of three met the goal.** The pushes followed the camera well: 94 of 110 on a clear pulse were on time (85%). It is the camera and the oximeter that did not agree.
- The camera's pulse jumped twice, from about 71 to more than 90 per minute, at seconds 54 and 112. SmartSpectra gave the second jump a confidence of 81 to 100. The picture was off, so the light of the scene did not cause it.
- Three readings cannot say who was right: the heart may have sped up while the oximeter, which averages, was late. The fourth ride was filmed to find out.
- First pulse after 44 s, over the goal of 30, because the shoulders kept leaving the picture during the first 32 seconds.

### Fourth ride, with the oximeter filmed

The same day, 160 seconds, picture and sound off. A phone filmed the oximeter for 131 of them, so its number could be read about every second and not only three times.

| Round | Oximeter | Pushes, last 10 s of the round | Apart | Pushes and heartbeats the camera saw, in the 30 s |
| --- | --- | --- | --- | --- |
| 1 | 71 per minute | 70 per minute | 1 | 35 and 35 |
| 2 | 71 per minute | 71 per minute | 0 | 35 and 35 |
| 3 | 73 per minute | 89 per minute | 16 | 40 and 38 |

- **Two rounds of three met the goal of 6 or less.** From second 54 to 118 the pushes and the oximeter agreed in every one of the 65 readings. Over the whole ride, in 94 of 102.
- **The jumps are almost surely errors of the camera's reading, not the heart.** It jumped again, from 71 to about 90 per minute, at seconds 118 and 142. The oximeter stayed between 70 and 73. While both agreed, it behaved like an average of the last 16 seconds. With jumps like those it would have shown 75 to 78.
- That also explains the third ride. Its last jump lasted about 40 seconds, and the oximeter said 74 at the end.
- The confidence was 44 to 94 during these jumps, after 93 to 100 while both agreed. In the third ride it stayed high, so confidence alone does not catch them.
- Pushes on a clear pulse landed on the camera's heartbeats 95 times of 102 (93%), the best ride so far. That says the app follows the camera, not that the camera is right.
- The bar on this oximeter cannot check single beats. It moves every 1.18 seconds, about 51 per minute, while its number says 70: it is an animation.
- First pulse after 44 s, again over the goal of 30, because of the shoulders.
- The cause of the jumps is not known. It is one person, one room and one oximeter.

### Fifth ride, with better light

The same day, 139 seconds, picture and sound off. There was more light on the face, the phone that filmed the oximeter stood still, and the oximeter was another one. Its bar jumps with each heartbeat, so this time single beats could be checked.

| Round | Oximeter | Pushes, last 10 s of the round | Apart | Oximeter beats and pushes, in the 30 s |
| --- | --- | --- | --- | --- |
| 1 | 83 per minute | 81 per minute | 2 | 43 and 43 |
| 2 | 86 per minute | 86 per minute | 0 | 42 and 42 |
| 3 | 84 per minute | 86 per minute | 2 | 43 and 42 |

- **All three rounds met the goal of 6 or less, and the reading never jumped.** The confidence was 89 to 100.
- **From second 28 to 136 the oximeter showed 153 heartbeats in a row, and the app gave one push for each: none missing, none extra.** The camera saw each of them within 44 ms, and every push landed within 137 ms.
- Over the whole video, 160 of 162 oximeter beats had a push within 150 ms (99%). The best steady metronome, with its pace and start chosen afterwards, gets 130 (80%).
- The pulse was not steady: it went from 81 up to 92, down to 80 and up to 86 per minute, and the app went with it.
- The video and the app have different clocks, so one shift for the whole video was chosen to fit the camera's heartbeats best. This proves the rhythm, not a fixed delay between the heart and the push.
- First pulse after 23 s, inside the goal of 30 again.
- Light, phone and oximeter changed together, so this does not prove that light was the reason. It is still one person and one room.

### Sixth ride, squats and leaving the chair

The same day, 261 seconds, picture and sound on. The person sat still, did 10 to 15 squats, sat down again, and then left the chair several times.

- **The oximeter went from 85 before the squats to about 115 right after, 30 more. The goal was 15.** The camera saw the same: about 80 before, and 117 to 121 in its first readings after.
- The pushes started again 59 seconds after the person got up, because SmartSpectra needs about 12 seconds of sitting still. The first pushes went at about 120 per minute for 3 seconds, and then at about 79, the same as before the squats. So the faster ride was very short.
- **The ride was moving two of the times the person left. The last push came 2.4 and 2.5 seconds after the camera's first warning**, under the goal of 5. The other times the ride had not started again yet, so they do not count. The test asks for five.
- Pushes on a clear pulse: 39 of 61 on time (64%), much less than in the fifth ride. This one had exercise, movement and a pulse that changed fast.
- The new rule against jumps stopped the ride three times while the person was sitting. Once it was wrong: the pulse was only calming down after the squats, from 85 to 74. Now only jumps upwards stop the ride. Once it was probably right: the confidence had fallen to almost 0. The other time, for 5 seconds before the squats, nobody can say.

### Seventh ride, leaving the chair again

The same day, 329 seconds. The person left three more times. Together with the sixth ride, that makes five:

| Time | Last push, counted from the camera's first warning |
| --- | --- |
| 1 | 2.4 s after |
| 2 | 2.5 s after |
| 3 | 2.6 s after |
| 4 | 2.1 s after. The shoulders slipped out for a moment, so the ride had already stopped when the person really left, 4.9 s after that first warning |
| 5 | 2.4 s before. The reading had become doubtful, probably because the person was already moving, and the rule against jumps stopped the ride. Without the rule, a replay stops 3.0 s after the warning |

- **No push ever came more than 2.6 seconds after the first warning.** Only the first three times was the ride surely moving when the person left.
- Pushes on a clear pulse: 96 of 134 on time (72%). First pulse after 42 s, over the goal of 30, because of the shoulders again.
- Good light alone does not make every ride as good as the fifth. Sitting very still seems to matter as much.

### Eighth ride, the lap filmed with the oximeter

The same day, 246 seconds, the first real ride with the lap, the pulse on screen and the lighter scene. One phone, held in the hand, filmed the app and the oximeter in the same picture.

- **Four laps of 70 heartbeats: 52, 51, 51 and 51 seconds.** One of them is on film from end to end, without a cut.
- Between 2:29 and 3:39 of the clip I read a frame about every 1.5 seconds, by eye. Both numbers can be read in 33 of them. **In 28 of the 33 they are 2 or fewer apart.** The other five are 3 to 6 apart; the worst, twice, is 76 in the app and 82 on the oximeter.
- Pushes on a clear pulse: 199 of 227 on time (88%). Another 68 only followed the rate. First pulse after 28 s.
- The camera kept 30 frames per second, never under 29.5, with the new scene. The frames per second of the scene were not written down.
- Once the ride stopped by itself and said that the reading had jumped. The camera had gone up to about 90 while the oximeter, in the last clear frame before, showed about 80.
- The pulse stayed calm, so this ride does not test the words for a faster heart.

### Three more rides: two hearts

27 December 2026, the first rides with the glow and the game. The same person as in the other rides.

| Ride | Length | How they played | Right answers | Pushes on time, on a clear pulse |
| --- | --- | --- | --- | --- |
| Ninth | 422 s | By feel, two fingers on the neck | No round opened | 22 of 26 (85%) |
| Tenth | 518 s | By feel | 2 of 2 | 140 of 147 (95%) |
| Eleventh | 244 s | By ear | **10 of 11** | **235 of 245 (96%)** |

- **10 of 11 by ear.** Someone guessing gets that many or more about once in 170 tries. They heard their own heart, as the camera read it, and chose the light that beat with it.
  This shows that the game can be played and that the two lights can be told apart. It does not show that a person can recognize their own heart without hearing it: 2 rounds by feel are too few to say anything.
- **The first design was too hard to use.** It asked for two fingers on the neck, and the person could not find their pulse well. Now hearing it is the normal way, and feeling it is the hard mode, with the key H.
- In the ninth and tenth rides the face was too low in the picture almost half of the time, and in part of them the room was too dark. Without a pulse there is no game. With a better seat and light, the eleventh had 98% of its time without a warning, and its first pulse after 19 s.
- In the ninth ride the key G turned the game off without a word, because it was pressed twice while the ride was stopped. Now it always answers, and a second press while waiting does nothing.
- The glow was shown in all three, the first times with a live camera. The color changed by 0.5% to 0.6%.
- The thumps of the heart were too low for small speakers. The part above 250 Hz, which those can play, is now 57 times stronger during the game.

### Twelfth ride, the first time in the lungs

On December 27, for 204 seconds, with one round by breath. The person chose the wrong light, and then the app froze. Both were the app's fault:

- **The answer.** The saved numbers say that their heart did follow their breath, from about 66 to 99 beats per minute (likeness 0.95, where 1 is perfect; the stranger's was 0.42). But they breathe in about 2 seconds before the words, and the app only looked for a heart that came after the words. It also took a heartbeat that the camera missed for a very slow one. Now both hearts are compared with the person's own chest, which reaches the app in 0.07 seconds, and their breath is on screen.
- **The freeze.** The light went low and SmartSpectra lost the pulse. The app forgot until when it had seen heartbeats, and a loop never ended. A test now repeats it.
- **Is it fair?** A pretend player who only compares the lines finds the right light in 60 of 60 rounds, with the breath of that ride and 60 stretches of strangers. Before the change it was 48 of 60.
- **Can it claim something false?** If the heart ignored the breath, the app would still say "with your breath in it sped up" in 22% of the rounds with one breath, 12% with two, 7% with three and 2% with four (150 simulated rounds each). After measuring that, the rule for short rounds was made stricter.
- The average pulse that SmartSpectra gives hardly moved in that round, from 76 to 82. Beat by beat it went from 66 to 99.

### Thirteenth ride, the first that places itself

On December 27 at night, for 226 seconds, with a lamp. The person only sat down.

- **The app found the face in less than 2 seconds and moved the picture once.** The face was large, half of the height of the picture, so it was drawn smaller. After second 9 there was not one warning in 216 seconds. In the ride before, with the old camera path, there were 61 seconds of them.
- **The start was worse than it had to be.** First pulse after 20.1 seconds. The app had put a lot of black around the picture, SmartSpectra said "too dark", the app made the picture brighter, SmartSpectra said "too bright", and so on for 2 seconds. Now the empty part is gray and the picture is never changed.
- **A wrong number on screen.** It said that each heartbeat changed the color of the face by about 5.5%. That was the app changing the brightness, not blood. Other rides gave 0.5% to 1.1%. Now the glow uses the picture as it comes, and a change of 3% or more is never called blood.
- **The lungs were too hard.** The person was right in 3 of 5 rounds. In 3 of the 5 their heart clearly followed their breath (from about 84 to 104 beats per minute in the last one). But a round could be answered after one breath, when a stranger can fit by chance, and after one right answer the next stranger also breathed slowly. Both wrong answers were with those strangers.
  Now the answer opens only when your line fits your breath clearly better than the other one, and a closer stranger comes after two right answers in a row. In 60 pretend rounds with a small change of the heart, the lines pointed to the wrong heart in 9 of them with the old rule and in 2 with the new one. With larger changes, in 0.
- **Slow breaths make the next beat harder to predict.** 123 of 185 pushes on a clear pulse landed within 150 ms (66%). Before the first breath in the lungs it was 78%, and in the calm ride of that morning 96%. The pace moved between 84 and 104, and the app has to predict more than a second ahead. It says "Every push is your heartbeat" only while they land.
- By ear, the person was right in the only round of that ride.

### Fourteenth ride, filmed

Later that night, for 291 seconds, with the screen recorded. The person said the lungs were still confusing: "I get tangled with the blue line and the gold one with dots". They were right in 1 of 3 rounds. Two things changed after it:

- **The game in the lungs is gone.** There were four lines on screen, two of them the same breath. And in 2 of those 3 rounds their heart did not clearly follow their breath, so there was no good answer to find. Now there is one light, one line and one number: yours. Nobody has to guess.
- **Drawing the face smaller made the pulse dirtier.** How much of the pulse wave repeats one beat later, from 0 to 1 (the middle value of many pieces of 6 seconds): 0.93 to 0.95 in the five cleanest rides with the old camera path, day and night. In the three where the app drew the face at 54% to 62% of its size, 0.72 to 0.83. Shrinking kept only 3 of every 10 pixels and forgot the others. It also cost pushes: 81 of 135 on a clear pulse were on time (60%), and the app stopped several times because the reading jumped.
  One recorded person, near the camera, read four times with the real SmartSpectra: 0.75 as it was, 0.78 with every pixel averaged, 0.80 at full size, and 0.83 at full size where the app puts it. SmartSpectra had accepted the full size from the start. So now the picture keeps its size, and a face that is really too big is averaged. This is one person and four short readings.
- **It was not the light of the screen.** In the video of that ride, the color of the cheeks changed less than 0.1% with the pushes, the same as with pushes moved to other moments. The camera did not change its exposure either: the wall behind stayed the same.
- **Can the lungs claim something false now?** With hearts that ignore the breath, the app said that the breath moved them in none of 150 rounds. With hearts that really move by 10 beats per minute, in 134 of 150. When it is not clear it only says between which numbers the heart went.

### Fifteenth ride, filmed: the one in the video

The same night, for 214 seconds, with the changes above. This is the ride of the video, and the numbers of its first lap are the ride of the web page.

| | Fourteenth ride | Fifteenth ride |
| --- | --- | --- |
| How much of the pulse wave repeats | 0.74 | 0.90 |
| Pushes on a clear pulse, on time | 81 of 135 (60%) | 155 of 180 (86%), 58 ms away in the middle one |
| Two hearts, by ear | | 1 of 1. Two more rounds did not count, because the pulse was not clear |
| Lungs, heart clearly moved with the breath | 1 of 3 | 2 of 2: from about 72 to 98, and from 77 to 101 per minute |

- The first pulse came after 13.1 seconds, the app placed the picture once, and after that there was no warning until the end. Two laps, of 51 and 49 seconds.
- It is the same person, on the same night and with the same lamp, but only one ride of each kind. The face at full size is the most likely reason, not a proven one.
- Seen in the video and fixed after it: for a moment at the start the app said "I can't see your face" to a face that was there. It now waits 5 seconds before saying so.

### Showing a faster heart

In the sixth ride the pulse fell from about 120 to 85 in ten seconds, so the fast part was easy to miss. Now the screen shows the calm pulse, the pulse now and a line that keeps the rise.
All nine saved sessions were played again with it. No new ride has been made yet.

- After the squats it says `Your pulse went up: 80 → 117`. The oximeter showed about 115.
- In the five rides where the person only sat, it says nothing. The other two sessions never had a pulse. The first ride had a false rise, from 64 to 87 for 3 seconds. The first version of the rule believed it. Now it needs 4 seconds and a clear reading.
- It also reported rises to 101 in the sixth ride and 105 in the seventh, after the person came back to the chair. No oximeter number exists for those moments.
- The numbers of the rule were chosen with these same sessions, so a new ride is still needed to test it.

### The four tests

The first two goals are met with a filmed pulse oximeter in place of the fingers on the neck, because the only try with fingers was not valid. The squats raised the pulse enough, but the faster ride hardly showed. Leaving is met. What counts as a pass:

| Test | How | Goal | Result |
| --- | --- | --- | --- |
| Neck | Two fingers on the neck, a click on every beat felt, for 60 s or more, picture and sound off | 8 of 10 clicks within 150 ms of a push | Met with an oximeter: 160 of 162 of its beats (99%) in the fifth ride |
| Count | 30 s counting beats on the neck against the pushes, three times | 3 or fewer apart, all three times | Met with an oximeter: 0, 0 and 1 apart in the fifth ride |
| Squats | Pulse at rest, 10 to 15 squats, sit down again | Pulse up by 15 or more, and it shows | Up by 30 on the oximeter: met. It shows only a little: "a bit fast, then the same" |
| Leaving | Stand up from the chair five times | The ride stops in under 5 s, all five times | Met: 5 of 5, the last push 2.6 s after the first warning at most. In two of them the ride had stopped just before the person was gone |

How to run them, with the camera on:

- **Count and neck:** press `B` as soon as the camera is on, sit back and put two fingers on your neck. When the pulse is found, picture and sound go off by themselves, because they would guide you.
  Three rounds of 30 seconds follow. Count the beats you feel while the bar shrinks, and remember the three numbers. If you have a mouse in your other hand, also click on every beat: that is the neck test.
  A round that loses the pulse starts over.
- **Squats and leaving:** `M` marks a moment, such as standing up.
- `Esc` turns the camera off and saves the numbers. `npm run results` prints them, with the pushes of each round to compare with yours.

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

### The picture at the end

It has only heartbeats that the camera measured, never the predicted pushes, and a lost pulse leaves a hole. It needs 40 of them. The line about the breath appears only when the round in the lungs was clear, the same rule as on screen.
Checked in hidden windows: the saved ride to its end (115 cells, on the RTX 3050), the same ride left after 72 seconds on a screen the size of a phone (70 cells), and a recorded person as a pretend webcam for 80 seconds, read by the page (72 cells, on the Intel card).
Then a person rode on the web page with a real webcam, at night, and got a picture with 128 cells: a lap in 58 seconds, and a clear round in the lungs, from about 67 to 89 beats per minute.
It was a weak reading for the rest: 44 pushes on a clear pulse, 29 of them on time, and 81 more that only followed the pulse rate. In the one round of two hearts the person chose the stranger.

### Speed

Full screen on a laptop with an RTX 3050 and a 144 Hz screen: 72 frames per second, held on purpose, with 95% of the frames under 14 ms.
Measured with the simulated heart while another program was using the same graphics card.

The laptop's other card, an Intel UHD, is closer to what many people have. The first web page ran there at about 6 frames per second, so it dropped to 560×315, and on a full screen it looked blurry.
The drawing was then rewritten to look the same with less work: the blur is made at half size, random numbers come from a small picture, and the last steps are one. Time for one picture. The system counted it for this app only on the Intel card; on the RTX 3050 it is the average of 20 pictures:

| Picture | Before | Now |
| --- | --- | --- |
| Intel UHD, 1440×810 | 117 ms | 29 ms |
| Intel UHD, 1193×671, simpler shapes | | 15 ms |
| RTX 3050, 1440×810 | 12 ms | 3 ms |
| RTX 3050, 1920×1080 | | 4 ms |

Now it fills any window. It starts with up to 1920×1080, counts its frames, and draws a lighter picture after two slow seconds.

The lighter picture still looked worse on the page than in the app, and a person said so. The browser was stretching a small picture, and edges had stairs.
Now a last step makes it as big as the screen: a curve through the nearest pixels, sharper detail, and smooth edges. Time for one picture on the Intel UHD, the average of 14, each drawn size enlarged to 1920×1080:

| Drawn at | 1920×1080 | 1633×919 | 1398×787 | 1155×650 | 894×503 |
| --- | --- | --- | --- | --- | --- |
| Time | 43 to 73 ms | 35 ms | 29 ms | 20 ms | 16 ms |

These times change from one run to the next; the first column shows two runs. On the RTX 3050 every size takes about 5 ms.
In a hidden window with a pretend webcam, the page on the Intel card settled on the smallest size, at 46 frames per second. How it moves in a normal browser window with a real webcam was not measured.
Not measured yet: the frames per second of the scene on a full screen that nothing else is using, and while the camera is reading. The eighth ride used both together and the camera kept its 30 frames per second, but the speed of the scene was not written down.

## What went wrong

The first two tries with a real person found no pulse. The key and the camera worked, at 30 frames per second.
SmartSpectra needs 12 to 16 seconds without a warning before the first pulse, both here and in two public recordings. These tries never got that long:

| Try | Length | What SmartSpectra said | Longest time without a warning |
| --- | --- | --- | --- |
| 1 | 40 s | Chest not visible 91%, too dark 9% | 0 s |
| 2 | 178 s | Chest not visible 65%, face too high 15%, too dark 13%, fine 5%, other 2% | 4 s |

- In the first try the person could not see what the camera saw. Now the app shows the picture, with an outline to sit in, until it finds the pulse.
- The second try jumped 50 times between "face too high" and "chest not visible". Most likely the person sat too close for both to fit. The app asked them to tilt the screen down, then the camera up, in circles, and its words changed 62 times.
  Now it says to move back, keeps each message for at least 2 seconds, and a bar counts the good seconds in a row.
- In the first ride, the pulse stopped for 17 seconds. For 8 seconds the shoulders kept leaving the picture, often for only 0.04 s, and SmartSpectra started over each time. The app had treated slips that short as harmless. Now it tells the person at once.
- The app counted the pushes made just after the signal was lost as misses, 4 in the first ride and 5 in the second. There was no heartbeat to compare them with, so now they are not scored.
- In the third and fourth rides the reading jumped from about 71 to 90 per minute while an oximeter stayed near 72. The app followed it, and could still say "Every push is your heartbeat".
  Now it compares each reading with the last 20 seconds. More than 10 per minute above them, the pushes stop and it says why. They come back with the usual pace, or when the new pace has lasted a minute.
  Playing the saved rides again, the pushes during the jumps went from 146 to 22, and the good parts kept all of theirs. The rule was made with the third and fourth rides. The fifth, which it had never seen, gave no false alarm. The sixth gave one, because at first the rule also stopped a pulse that fell.
  The price: a real change that fast, without losing the camera, also stops the ride for up to a minute.
- After the second try the webcam's backlight setting was off. The SDK probably did it, and the app only gave exposure and white balance back. Now it gives back every setting that changed.

The first version of the lighter scene did not start in the app at all: the buttons did nothing. It asked for the fast card in a way that fails with Vulkan, and it had only been tested on the other card. A person found it, not the tests. Now only the web page asks, and the app says so when the scene cannot start.

Found while reviewing the code, before that first try, and fixed:

- A key corrected in `.env` was ignored until the app was restarted.
- If the SDK failed to stop, the app skipped the step that closes the camera. Now it always closes it, and it says so when the camera does not confirm.
- After a laptop sleeps, the clock of the window would fall behind and the pushes would be out of step.
- One version of the beat clock was as precise as the final one but skipped beats, up to 10 in 30 seconds. Counting them caught it.
