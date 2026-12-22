// tools/render-stills.mjs
// Renders the stills behind the Canvas 2D and no-JavaScript fallbacks with the
// real WebGL2 renderer. Rerun after changing the look, then commit stills/.
// Needs Playwright with Chromium: node tools/render-stills.mjs

import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';

// require() also finds a globally installed Playwright through NODE_PATH.
const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);

const server = createServer(async (req, res) => {
    if (req.url === '/') {
        res.writeHead(200, { 'content-type': 'text/html' }).end('<!DOCTYPE html>');
        return;
    }
    try {
        const body = await readFile(new URL(`.${req.url}`, root));
        res.writeHead(200, { 'content-type': 'text/javascript' }).end(body);
    } catch {
        res.writeHead(404).end();
    }
}).listen(0, '127.0.0.1');
await new Promise((resolve) => { server.once('listening', resolve); });

const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`);

const stills = await page.evaluate(async () => {
    const { config } = await import('/config.js');
    const { BlackHoleSimulation } = await import('/simulation.js');
    const { WebGL2Renderer } = await import('/renderer.js');
    const { QualityGovernor } = await import('/quality.js');

    const size = 1600;
    config.GRAIN = 0; // noise only bloats the file
    // The renderer refuses software GL, which is all a headless browser has.
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function patched(type, options) {
        return getContext.call(this, type, {
            ...options, failIfMajorPerformanceCaveat: false, preserveDrawingBuffer: true,
        });
    };
    const getExtension = WebGL2RenderingContext.prototype.getExtension;
    WebGL2RenderingContext.prototype.getExtension = function patched(name) {
        return name === 'WEBGL_debug_renderer_info' ? null : getExtension.call(this, name);
    };

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const renderer = new WebGL2Renderer(canvas);
    if (!renderer.init()) throw new Error('WebGL2 is not available');
    const view = { w: size, h: size, dpr: 1, sceneDpr: 1 };
    const quality = new QualityGovernor().settings;

    const out = [];
    for (const variant of config.VARIANTS) {
        const sim = new BlackHoleSimulation(size, size);
        sim.cam.fov = config.CAM_FOV / config.STILL_SPAN;
        sim.targetMood = variant.id;
        for (let i = 0; i < 400; i++) sim.update(1 / 60);
        sim.drawCount = 0; // the fallback draws live particles itself
        while (!renderer.render(sim, view, quality)) {
            if (renderer.failed) throw new Error('shader build failed');
            await new Promise((resolve) => { setTimeout(resolve, 50); });
        }

        const still = document.createElement('canvas');
        still.width = size;
        still.height = size;
        const ctx = still.getContext('2d');
        ctx.drawImage(canvas, 0, 0);
        // Feather the edge so the still melts into whatever is behind it.
        const fade = ctx.createRadialGradient(size / 2, size / 2, size * 0.36, size / 2, size / 2, size / 2);
        fade.addColorStop(0, '#000');
        fade.addColorStop(1, 'transparent');
        ctx.globalCompositeOperation = 'destination-in';
        ctx.fillStyle = fade;
        ctx.fillRect(0, 0, size, size);
        out.push({ id: variant.id, data: still.toDataURL('image/webp', 0.6).split(',')[1] });
    }
    return out;
});

for (const { id, data } of stills) {
    const bytes = Buffer.from(data, 'base64');
    await writeFile(new URL(`stills/${id}.webp`, root), bytes);
    console.log(`stills/${id}.webp ${(bytes.length / 1024).toFixed(0)} KB`);
}
await browser.close();
server.close();
