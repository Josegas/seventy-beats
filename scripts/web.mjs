// Builds the web page in docs/, which GitHub Pages can serve as it is: npm run web
// It is the app's own window with another first screen and a saved ride instead of a camera.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADDRESS = 'https://josegas.github.io/seventy-beats/';
const ABOUT = 'Once around the body in 70 heartbeats. Your own heart is the engine, and a webcam is enough.';

function swap(text, from, to) {
  if (text.split(from).length !== 2) throw new Error(`Expected once in index.html: ${from}`);
  return text.replace(from, () => to);
}

export function build(out) {
  const read = file => fs.readFileSync(path.join(root, file), 'utf8');
  const write = (file, content) => { fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true }); fs.writeFileSync(path.join(out, file), content); };
  const copy = (from, to) => write(to, fs.readFileSync(path.join(root, from)));

  let page = read('src/renderer/index.html');
  const map = page.match(/<script type="importmap">(.*?)<\/script>/)[1], ask = page.match(/<main id="ask">[\s\S]*?<\/main>/)[0];
  const webMap = '{"imports":{"three":"./three/build/three.module.js","three/addons/":"./three/examples/jsm/"}}';
  const hash = text => crypto.createHash('sha256').update(text).digest('base64');
  page = swap(page, hash(map), hash(webMap));
  page = swap(page, map, webMap);
  page = swap(page, ask, read('web/ask.html').trim());
  page = swap(page, '<script type="module" src="app.js">', '<script type="module" src="camera.js"></script>\n<script type="module" src="app.js">');
  page = swap(page, '<link rel="stylesheet"', [
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<meta name="description" content="${ABOUT}">`,
    '<meta property="og:title" content="Seventy Beats">',
    `<meta property="og:description" content="${ABOUT}">`,
    `<meta property="og:image" content="${ADDRESS}cover.jpg">`,
    '<meta name="twitter:card" content="summary_large_image">',
    '<link rel="stylesheet"'].join('\n'));
  write('index.html', page);

  for (const file of fs.readdirSync(path.join(root, 'src/renderer'))) if (/\.(js|css)$/.test(file)) copy(`src/renderer/${file}`, file);
  for (const file of ['camera.js', 'sight.js', 'exposure.js', 'pico/pico.js', 'pico/facefinder.js', 'pico/LICENSE', 'real-ride.js', 'cover.jpg']) copy(`web/${file}`, file);
  write('.nojekyll', '');

  // three.js: only the files that the scene really imports
  copy('node_modules/three/LICENSE', 'three/LICENSE');
  const todo = ['build/three.module.js', ...[...read('src/renderer/scene.js').matchAll(/from 'three\/addons\/(.*?)'/g)].map(m => `examples/jsm/${m[1]}`)], done = new Set();
  while (todo.length) {
    const file = todo.pop();
    if (done.has(file)) continue;
    done.add(file);
    copy(`node_modules/three/${file}`, `three/${file}`);
    for (const [, next] of read(`node_modules/three/${file}`).matchAll(/from\s*['"](\.[^'"]+)['"]/g)) todo.push(path.join(path.dirname(file), next));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = path.join(root, 'docs');
  fs.rmSync(out, { recursive: true, force: true });
  build(out);
  console.log('The web page is in docs/');
}
