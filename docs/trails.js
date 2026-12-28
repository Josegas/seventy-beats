// In the lungs, each light leaves its past behind it: a line that goes to its side of the screen, with one bead for
// every heartbeat that was measured. High means faster. Behind both runs the same blue line: your breath.
// Both sides are drawn by the same code, in the same way.
const SPAN = 16, WIDE = 34; // seconds from the light to the edge: while you choose, and after the answer
const GOLD = '255, 200, 90', AIR = '190, 232, 255';
const smooth = x => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };

// spots: where the scene drew both lights. breath: {name, at}. at(t): from 0 to 1, or NaN where it was not seen
export function drawTrails(canvas, spots, lungs, now, breath) {
  const w = Math.min(1920, Math.round(innerWidth * devicePixelRatio)), h = Math.round(w * innerHeight / innerWidth), c = canvas.getContext('2d');
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h }); else c.clearRect(0, 0, w, h);
  const l = lungs.lights(now);
  if (!l) return;
  const told = lungs.phase === 'reveal' ? now - lungs.toldAt : 0, span = SPAN + (WIDE - SPAN) * smooth(told / 1.8), size = h / 810;
  c.lineJoin = c.lineCap = 'round';
  const air = []; if (breath) for (let t = now; t > now - span; t -= .15) { const level = breath.at(t); if (Number.isFinite(level)) air.push([t, 2.1 * level - 1.05]); }
  const write = (text, color, x, y, alpha) => { c.font = `${17 * size}px Inter, "Noto Sans", system-ui, sans-serif`; c.textAlign = 'center'; c.shadowColor = 'rgba(0, 0, 0, .9)'; c.shadowBlur = 6 * size; c.fillStyle = `rgba(${color}, ${alpha})`; c.fillText(text, x, y); c.shadowBlur = 0; };
  lungs.hearts.forEach(({ beats, line }, i) => {
    const here = l.apart * (i ? l.shown : 1), side = i ? -l.side : l.side, { x, y, up } = spots[i], edge = side > 0 ? 1 : 0;
    if (here < .01) return;
    const X = t => w * (x + (edge - x) * (now - t) / span), Y = v => h * (y - v * up), at = t => Y(lungs.height(i, t) * l.lines);
    const fade = (color, a) => { const g = c.createLinearGradient(w * x, 0, w * edge, 0); g.addColorStop(0, `rgba(${color}, ${a})`); g.addColorStop(.75, `rgba(${color}, ${.6 * a})`); g.addColorStop(1, `rgba(${color}, 0)`); return g; };
    if (air.length > 1) { // your breath, behind both hearts
      c.beginPath();
      air.forEach(([t, v]) => c.lineTo(X(t), Y(v)));
      c.strokeStyle = fade(AIR, .26 * here); c.lineWidth = 14 * size; c.stroke();
      c.strokeStyle = fade(AIR, .85 * here); c.lineWidth = 3 * size; c.stroke();
      write(breath.name, AIR, w * (x + (edge - x) * .62), Y(-1.75), here);
    }
    const alpha = here * l.lines;
    if (alpha < .01 || !line?.length) return;
    if (!i && told && breath?.heart) write(breath.heart, GOLD, w * (x + (edge - x) * .3), Y(-1.75), smooth((told - .4) / 1.2) * alpha);
    // What was measured, and then the short part up to the light, which only goes on with the trend
    const from = Math.max(line[0].t, now - span), known = Math.min(now, beats.at(-1)), draw = (a, b) => { c.beginPath(); c.moveTo(X(a), at(a)); for (let t = a - .1; t > b; t -= .1) c.lineTo(X(t), at(t)); c.lineTo(X(b), at(b)); };
    if (known > from) {
      draw(known, from);
      c.strokeStyle = fade(GOLD, .24 * alpha); c.lineWidth = 12 * size; c.stroke();
      c.strokeStyle = fade(GOLD, alpha); c.lineWidth = 3.4 * size; c.stroke();
    }
    draw(now, Math.max(known, from)); c.strokeStyle = fade(GOLD, .5 * alpha); c.lineWidth = 2 * size; c.stroke();
    for (const t of beats) {
      if (t < from || t > now) continue;
      const age = (now - t) / span; c.fillStyle = `rgba(255, 232, 170, ${alpha * (1 - age ** 3)})`;
      c.beginPath(); c.arc(X(t), at(t), (5.6 - 2 * age) * size, 0, 7); c.fill();
    }
  });
}
