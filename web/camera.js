// The web page has no camera and no key. This stands in for the app's bridge (src/preload.js):
// it offers one real ride, saved as numbers, and nothing else.
import ride from './real-ride.js';

window.camera = {
  web: true,
  start: async () => ({ ok: false }),
  stop: async () => ({ off: true }),
  pushed() {}, note() {}, round() {}, breath() {}, look() {}, glow() {}, onNumbers() {}, onPicture() {}, onColors() {},
  lastSession: async () => ride,
};

addEventListener('keydown', e => {
  if (e.key.toLowerCase() !== 'f' || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
  if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.();
});

if (!document.createElement('canvas').getContext('webgl2')) {
  const problem = document.getElementById('problem');
  problem.textContent = 'This browser cannot draw the scene (it needs WebGL 2). Try another browser, or a computer.';
  problem.hidden = false;
}
