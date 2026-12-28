// The picture you keep at the end of a ride. Each cell is one heartbeat that the camera measured, in order, clockwise from the top.
// The farther from the center, the faster the heart was going. Nothing here is predicted, and a lost pulse leaves a hole.
import { BEATS, placeAt, lookAt } from './lap.js';
import { paceLine, paceAt } from './breath.js';

const LUNGS = 58; // the lap waits here while you breathe
const FEW = 40, HOLE = 2, TAU = Math.PI * 2;

// Which part of the ride goes in the picture: around the best breaths in the lungs, or else the last whole lap, or else what there is.
// steps: every push, { t, beat: where in the lap, counted: false while the lap waits }. airs: rounds in the lungs, { from, to, round }
export function chooseStretch(steps, airs) {
  const size = r => r.clear ? r.high - r.low : -1, air = airs.toSorted((a, b) => size(b.round) - size(a.round))[0], counted = steps.filter(s => s.counted);
  if (air) {
    const before = counted.filter(s => s.t <= air.from).slice(-LUNGS), after = counted.filter(s => s.t > air.to).slice(0, BEATS - LUNGS);
    if (before.length + after.length >= FEW) return { from: (before[0] ?? steps[0]).t, to: (after.at(-1) ?? { t: air.to }).t, air };
  }
  const end = counted.findLastIndex(s => s.beat === BEATS), start = end - BEATS + 1;
  if (start >= 0 && counted[start].beat === 1) return { from: counted[start].t, to: counted[end].t, air: null };
  return counted.length >= FEW ? { from: counted.at(-BEATS)?.t ?? counted[0].t, to: counted.at(-1).t, air: null } : null;
}

// seen: when each measured heartbeat happened. weights: how much the pace is smoothed, the same as on screen
export function beatsOf(seen, steps, stretch, weights) {
  if (!stretch) return null;
  const { from, to, air } = stretch, line = paceLine(seen.filter(t => t > from - 6 && t < to + 6), weights);
  let at = 0, last = null;
  const beats = seen.filter(t => t >= from - .3 && t <= to + .5).map(t => {
    const step = steps.findLast(s => s.t <= t + .1) ?? steps[0], hole = last !== null && t - last > HOLE;
    at += last === null ? 0 : Math.min(t - last, HOLE); last = t;
    return { at, hole, rate: paceAt(line, t), place: placeAt(step.beat - 1).name, oxygen: lookAt(step.beat).oxygen, breath: !!air && t > air.from && t < air.to };
  });
  return beats.length >= FEW && beats.every(b => Number.isFinite(b.rate)) ? beats : null;
}

// whose: "Your", or "Their" in a ride of someone else. reader: who read the pulse
export function portraitWords(beats, round, whose, reader) {
  const my = whose === 'Their' ? 'Their' : 'My', usual = beats.map(b => b.rate).sort((a, b) => a - b)[beats.length >> 1];
  return [`${my} heart, beat by beat`,
    round?.clear ? `${my} breath moved it from about ${Math.round(round.low)} to ${Math.round(round.high)} beats per minute.` : `About ${Math.round(usual)} beats per minute.`,
    `${beats.length} heartbeats, read by ${reader} through a webcam  ·  Seventy Beats  ·  Not a medical record`];
}

export function drawPortrait(canvas, beats, [title, line, note]) {
  const N = 1200, X = 600, Y = 545, n = beats.length, c = canvas.getContext('2d'); canvas.width = canvas.height = N;
  const rates = beats.map(b => b.rate).sort((a, b) => a - b), low = rates[Math.floor(n * .03)], span = Math.max(24, rates[Math.ceil(n * .97) - 1] - low), all = beats.at(-1).at + 1;
  const radius = v => 235 + 165 * Math.min(1.08, Math.max(-.08, (v - low) / span)), angle = b => -TAU / 4 + TAU * (.02 + .96 * b.at / all);
  const spots = beats.map(b => { const a = angle(b), r = radius(b.rate); return { x: X + r * Math.cos(a), y: Y + r * Math.sin(a), a, r }; });
  const glow = (r, stops) => { const g = c.createRadialGradient(X, Y, 0, X, Y, r); for (const [at, color] of stops) g.addColorStop(at, color); return g; };

  c.fillStyle = '#0a0202'; c.fillRect(0, 0, N, N);
  c.fillStyle = glow(640, [[0, 'rgba(190,60,20,.55)'], [.35, 'rgba(110,18,10,.5)'], [1, 'rgba(20,2,2,0)']]); c.fillRect(0, 0, N, N);
  const air = beats.filter(b => b.breath); // a pale fan behind the beats of the lungs
  if (air.length > 3) {
    const a = angle(air[0]) - .06, wide = angle(air.at(-1)) + .06 - a;
    c.fillStyle = glow(470, [[0, 'rgba(255,195,77,0)'], [.72, 'rgba(255,195,77,1)'], [1, 'rgba(255,195,77,0)']]);
    for (let i = 0; i < 60; i++) { c.globalAlpha = .17 * Math.sin(Math.PI * (i + .5) / 60) ** .7; c.beginPath(); c.moveTo(X, Y); c.arc(X, Y, 470, a + wide * i / 60, a + wide * (i + 1) / 60); c.closePath(); c.fill(); }
    c.globalAlpha = 1;
  }
  c.strokeStyle = 'rgba(246,231,218,.16)'; c.lineWidth = 2; c.setLineDash([3, 9]); c.beginPath(); c.arc(X, Y, radius(rates[n >> 1]), 0, TAU); c.stroke(); c.setLineDash([]); // the usual pace

  c.lineJoin = c.lineCap = 'round';
  for (const [w, color] of [[16, 'rgba(255,170,60,.10)'], [7, 'rgba(255,190,80,.22)'], [2.5, 'rgba(255,215,140,.9)']]) {
    c.lineWidth = w; c.strokeStyle = color; c.beginPath();
    spots.forEach((p, i) => { const q = spots[i - 1]; if (!q || beats[i].hole) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y); });
    c.stroke();
  }
  // One red cell for each heartbeat, turned like a coin in the current. Darker where the blood has less oxygen
  spots.forEach((p, i) => {
    const b = beats[i], k = Math.min(1, Math.max(0, (b.rate - low) / span)), big = Math.max(7, Math.min(21, TAU * p.r / n * .62)), f = c.createRadialGradient(-big * .25, -big * .3, big * .1, 0, 0, big);
    const color = q => `rgb(${q.map((v, j) => Math.round(v * (j ? .45 + .55 * b.oxygen : .62 + .38 * b.oxygen)))})`, core = color([150, 18, 14]);
    f.addColorStop(0, core); f.addColorStop(.42, core); f.addColorStop(.72, color([236, 74, 34])); f.addColorStop(.9, color([255, 150, 84])); f.addColorStop(1, core);
    c.save(); c.translate(p.x, p.y); c.rotate(p.a + .5 + Math.sin(i * 2.4) * .5); c.scale(1, .62 + .3 * Math.abs(Math.sin(i * 1.7)));
    c.shadowColor = `rgba(255,${Math.round(120 + 80 * k)},50,.7)`; c.shadowBlur = 10 + 14 * k; c.fillStyle = f; c.beginPath(); c.arc(0, 0, big, 0, TAU); c.fill(); c.restore();
  });
  c.fillStyle = glow(150, [[0, 'rgba(255,250,225,1)'], [.09, 'rgba(255,235,170,.95)'], [.25, 'rgba(255,180,60,.35)'], [1, 'rgba(255,150,40,0)']]); c.fillRect(X - 150, Y - 150, 300, 300); // the golden light

  const put = (text, x, y, size, color, weight = 400, align = 'center') => { c.font = `${weight} ${size}px system-ui, "Noto Sans", "Segoe UI", sans-serif`; c.fillStyle = color; c.textAlign = align; c.fillText(text, x, y, 1140); };
  let before = '', free = -Infinity; // the name of each place where it began, unless there is no room
  beats.forEach((b, i) => {
    if (b.place === before) return;
    before = b.place;
    const a = spots[i].a, side = Math.cos(a);
    if (a - free < .17 || a > TAU * .75 - .12) return;
    free = a; put(b.place, X + 466 * side, Y + 466 * Math.sin(a) + 8, 23, 'rgba(246,231,218,.62)', 400, side > .25 ? 'left' : side < -.25 ? 'right' : 'center');
  });
  put(title, X, 1086, 42, '#f6e7da', 600); put(line, X, 1130, 26, '#ffc34d'); put(note, X, 1171, 19, 'rgba(246,231,218,.6)');
}
