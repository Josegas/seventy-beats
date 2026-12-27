// Reads a recorded video with SmartSpectra, at real speed, and saves only the numbers. It spends Presage credits.
// This is how the people of test/people.json were read:
//   node scripts/read-clip.mjs clip.avi out.json 77
// Their videos and finger sensors are public: MCD-rPPG, https://huggingface.co/datasets/kyegorov/mcd_rppg (CC BY 4.0).
// Where the picture cut the chest, SmartSpectra said "chest not visible" and read nothing. Those clips first got an
// empty strip under the picture, which leaves the face as it was:
//   ffmpeg -i clip.avi -vf pad=640:640:0:0:black -crf 8 clip.mp4
import fs from 'node:fs';
import { createRequire } from 'node:module';

const need = createRequire(import.meta.url);
const { SmartSpectraSDK, MetricType } = need('@smartspectra/node-sdk');
const { decodeMetrics } = need('@smartspectra/node-sdk/messages');
const { readKey } = need('../src/key.js');

const [clip, out, length = '77'] = process.argv.slice(2), FPS = 29.9;
if (!clip || !out) { console.log('Use: node scripts/read-clip.mjs clip.avi out.json [seconds]'); process.exit(1); }
const seconds = stamp => Number(String(stamp)) / 1e6, round = (x, n) => Number(x.toFixed(n));
const packets = [], checks = [];
let offset = null, at = 0, code = null; // at: the second of the video being read
const now = () => performance.now() / 1000 - offset;
const sample = m => [round(seconds(m.timestamp), 3), round(m.value, 3), Math.round(m.confidence), m.stable ? 1 : 0];

const sdk = new SmartSpectraSDK({ apiKey: readKey(), requestedMetrics: [MetricType.PULSE_RATE, MetricType.ARTERIAL_PRESSURE_TRACE], enableTelemetry: false });
sdk.on('videoOutput', (...frame) => { at = seconds(frame[5]); offset ??= performance.now() / 1000 - at; });
sdk.on('validationStatus', c => { if (c !== code && offset !== null) checks.push([round(now(), 3), code = c]); });
sdk.on('metrics', buffer => {
  const { cardio } = decodeMetrics(buffer), rate = (cardio?.pulseRate ?? []).map(sample), wave = (cardio?.arterialPressureTrace ?? []).map(sample);
  if (rate.length || wave.length) packets.push({ now: round(now(), 3), rate, wave });
});
sdk.on('error', (c, message) => { console.error(`SmartSpectra stopped: code ${c}, ${message}`); finish(1); });
sdk.useFile(clip, { interframeDelayMs: 1000 / FPS, maxDurationMs: 1000 * length });
sdk.start();
const timer = setInterval(() => { if (at >= length - .1) finish(0); }, 200);
async function finish(exit) {
  clearInterval(timer);
  await sdk.stopAsync().catch(() => {});
  await sdk.destroy().catch(() => {});
  fs.writeFileSync(out, JSON.stringify({ seconds: round(at, 1), packets, checks }));
  console.log(`${packets.length} packets saved in ${out}`);
  process.exit(exit);
}
