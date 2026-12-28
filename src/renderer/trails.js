// In the lungs your light leaves its past behind it: one line. High means that your heart was faster, low that it was slower.
// Next to the light stands the number: your pulse, as it was measured last.
const SPAN = 20, WIDE = 36; // seconds from the light to the edge of the screen: while you breathe, and at the end
const GOLD = '255, 200, 90';
const smooth = x => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };

// spot: where the scene drew the light
export function drawPace(canvas, spot, lungs, now) {
  const w = Math.min(1920, Math.round(innerWidth * devicePixelRatio)), h = Math.round(w * innerHeight / innerWidth), c = canvas.getContext('2d');
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h }); else c.clearRect(0, 0, w, h);
  const l = lungs.lights(now), { line, beats } = lungs, alpha = l ? l.apart * l.lines : 0;
  if (alpha < .01 || !line.length) return;
  const told = lungs.phase === 'reveal' ? now - lungs.toldAt : 0, span = SPAN + (WIDE - SPAN) * smooth(told / 1.8), size = h / 810, { x, y, up } = spot;
  const X = t => w * x * (1 - (now - t) / span), at = t => h * (y - lungs.height(t) * l.lines * l.apart * up);
  const fade = a => { const g = c.createLinearGradient(w * x, 0, 0, 0); g.addColorStop(0, `rgba(${GOLD}, ${a})`); g.addColorStop(.7, `rgba(${GOLD}, ${.65 * a})`); g.addColorStop(1, `rgba(${GOLD}, 0)`); return g; };
  c.lineJoin = c.lineCap = 'round';
  // What was measured, and then the short part up to the light, which only goes on with the trend
  const from = Math.max(line[0].t, now - span), known = Math.min(now, beats.at(-1)), draw = (a, b) => { c.beginPath(); c.moveTo(X(a), at(a)); for (let t = a - .1; t > b; t -= .1) c.lineTo(X(t), at(t)); c.lineTo(X(b), at(b)); };
  if (known > from) {
    draw(known, from);
    for (const [color, wide] of [[`rgba(20, 2, 4, ${.35 * alpha})`, 20], [fade(.28 * alpha), 14], [fade(alpha), 5]]) { c.strokeStyle = color; c.lineWidth = wide * size; c.stroke(); }
  }
  draw(now, Math.max(known, from)); c.strokeStyle = fade(.55 * alpha); c.lineWidth = 3 * size; c.stroke();
  const pace = lungs.pace();
  if (!Number.isFinite(pace)) return;
  const write = (text, big, down, a) => { c.font = `300 ${big * size}px Inter, "Noto Sans", system-ui, sans-serif`; c.fillStyle = `rgba(255, 236, 200, ${a * alpha})`; c.fillText(text, w * x + 46 * size, at(now) + down * size); };
  c.textAlign = 'left'; c.shadowColor = 'rgba(0, 0, 0, .9)'; c.shadowBlur = 8 * size;
  write(Math.round(pace), 54, 14, 1); write('beats per minute', 16, 38, .9);
  c.shadowBlur = 0;
}
