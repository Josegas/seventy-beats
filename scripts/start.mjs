// Starts Electron on the NVIDIA card when a Linux laptop has two cards.
// Without this, Linux opens the window on the integrated card.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const electron = createRequire(import.meta.url)('electron');
const root = fileURLToPath(new URL('..', import.meta.url));
const env = { ...process.env }, flags = [];
if (process.platform === 'linux' && existsSync('/proc/driver/nvidia/version')) {
  env.__NV_PRIME_RENDER_OFFLOAD ??= '1';
  env.__VK_LAYER_NV_optimus ??= 'NVIDIA_only';
  // Vulkan for the page and for WebGL. With OpenGL the NVIDIA card cannot draw into a window that
  // belongs to the Intel card: Electron 45 shows nothing, or resets the graphics and loses the atom.
  flags.push('--use-angle=vulkan', '--enable-features=Vulkan,DefaultANGLEVulkan,VulkanFromANGLE');
}
delete env.ELECTRON_RUN_AS_NODE;

const app = spawn(electron, [root, ...flags, ...process.argv.slice(2)], { env, stdio: 'inherit' });
app.on('exit', code => process.exit(code ?? 1));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => app.kill(signal));
