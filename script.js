// script.js
// Bootstraps the relativistic Black Hole simulation: WebGL2 geodesic raymarch
// + HDR bloom renderer that steps down to Canvas 2D stills and finally a
// frozen frame when a device cannot keep up, fixed sky-locked
// starfield, cursor matter emission & horizon oblivion absorption, link-hover
// spacetime transitions (M87* -> Gargantua / Cygnus X-1), adaptive quality
// governor with a ~60 fps cap, and reduced-motion handling.

import { config } from './config.js';
import { BlackHoleSimulation } from './simulation.js';
import { WebGL2Renderer, Canvas2DRenderer } from './renderer.js';
import { QualityGovernor, pixelRatios } from './quality.js';

const root = document.documentElement;
const glCanvas = document.getElementById('bg-gl');
const c2dCanvas = document.getElementById('bg-2d');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const view = {
    w: 1,
    h: 1,
    dpr: 1,
    sceneDpr: 1,
    pointer: { x: 0.5, y: 0.5, strength: 0, targetStrength: 0 },
    parallax: { x: 0, y: 0, tx: 0, ty: 0 },
};

// Weak or power-saving devices start at a lower render scale; the governor
// takes it from there in both directions.
const lowPower = (navigator.hardwareConcurrency || 8) <= 4
    || (navigator.deviceMemory || 8) <= 4
    || navigator.connection?.saveData === true
    || window.matchMedia('(pointer: coarse)').matches;
root.classList.toggle('low-power', lowPower);
let governor = new QualityGovernor(lowPower);
let quality = governor.settings;

let sim = null;
let glRenderer = null;
let c2dRenderer = null;
let useWebGL = false;
let frozen = false; // even Canvas 2D was too slow: keep the last frame
let rafId = null;
let rebuildTimer = 0;
const camOffset = { x: 0, y: 0 };

function setBackend(webglActive) {
    useWebGL = webglActive;
    glCanvas.hidden = !webglActive;
    c2dCanvas.hidden = webglActive;
    governor = new QualityGovernor(lowPower, !webglActive);
    quality = governor.settings;
}

const isStill = () => reducedMotion.matches || frozen;

// Next rung down when the current renderer cannot keep up at its lowest level.
function giveUp() {
    if (!useWebGL) {
        frozen = true;
        stopLoop();
        dismissHint();
        return;
    }
    setBackend(false);
    fitCanvases();
    // Frees the GPU memory; the context is not coming back.
    glRenderer.gl.getExtension('WEBGL_lose_context')?.loseContext();
}

function measureDpr() {
    const ratios = pixelRatios(view.w, view.h, window.devicePixelRatio || 1);
    view.sceneDpr = ratios.scene;
    view.dpr = useWebGL ? ratios.canvas : ratios.scene;
}

let fittedRatio = 0;

function fitCanvases() {
    const refCanvas = useWebGL ? glCanvas : c2dCanvas;
    view.w = Math.max(1, refCanvas.clientWidth || window.innerWidth);
    view.h = Math.max(1, refCanvas.clientHeight || window.innerHeight);
    measureDpr();
    fittedRatio = window.devicePixelRatio;

    const pw = Math.max(2, Math.round(view.w * view.dpr));
    const ph = Math.max(2, Math.round(view.h * view.dpr));

    glCanvas.width = pw;
    glCanvas.height = ph;
    c2dCanvas.width = pw;
    c2dCanvas.height = ph;
    if (c2dRenderer?.ctx) {
        c2dRenderer.ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    }
}

// Returns whether a frame was drawn, i.e. one the governor may time.
function renderOnce() {
    if (!sim) return false;
    if (useWebGL && glRenderer.failed) {
        setBackend(false);
        fitCanvases();
    }
    if (!(useWebGL ? glRenderer : c2dRenderer).render(sim, view, quality)) {
        // Shaders or fallback images still loading. The animation loop retries
        // every frame; without it (reduced motion) retry here.
        if (rafId === null) requestAnimationFrame(renderOnce);
        return false;
    }
    onFirstFrame();
    return true;
}

function rebuildSim() {
    fitCanvases();
    if (sim) {
        sim.resize(view.w, view.h);
    } else {
        sim = new BlackHoleSimulation(view.w, view.h);
    }
    if (isStill()) renderOnce();
}

function onResize() {
    const refCanvas = useWebGL ? glCanvas : c2dCanvas;
    const cw = Math.max(1, refCanvas.clientWidth || window.innerWidth);
    const ch = Math.max(1, refCanvas.clientHeight || window.innerHeight);
    if (cw === view.w && ch === view.h && window.devicePixelRatio === fittedRatio) return;

    fitCanvases();
    if (sim && !isStill()) renderOnce();
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(rebuildSim, config.RESIZE_DEBOUNCE_MS);
}

// --- Animation loop ---------------------------------------------------------

// The first rAF callbacks only time the display, without rendering, so a slow
// GPU cannot pass for a slow screen. High-refresh displays then skip callbacks
// to stay near 60 fps: a background should not double the GPU load.
const CALIBRATION_FRAMES = 12;
const rafTimes = [];
let rafGap = 1000 / 60;
let frameEvery = 1;
let lastInput = performance.now(); // the intro counts as activity
let last = 0;

function calibrate(now) {
    rafTimes.push(now);
    if (rafTimes.length < CALIBRATION_FRAMES) return;
    const gaps = rafTimes.slice(1).map((t, i) => t - rafTimes[i]).sort((a, b) => a - b);
    const hz = Math.max(30, Math.min(240, 1000 / gaps[gaps.length >> 1]));
    frameEvery = Math.max(1, Math.floor(hz / 60 + 0.25));
    rafGap = 1000 / hz;
    last = now;
}

function frame(now) {
    rafId = requestAnimationFrame(frame);
    if (rafTimes.length < CALIBRATION_FRAMES) {
        calibrate(now);
        return;
    }
    const idle = now - lastInput > config.IDLE_AFTER_MS;
    const interval = rafGap * frameEvery * (idle || quality.halfRate ? 2 : 1);
    // By elapsed time, not by counting callbacks: when the browser itself
    // halves the callback rate (battery saver), counting would halve it again.
    if (now - last < interval - rafGap / 2) return;

    const rawDt = (now - last) / 1000;
    const dt = Math.min(rawDt, 0.05);
    last = now;

    const pEase = Math.min(1, 5 * dt);
    view.pointer.strength += (view.pointer.targetStrength - view.pointer.strength) * pEase;
    sim.pointer.strength = view.pointer.strength;

    const parEase = Math.min(1, config.PARALLAX_EASE * dt);
    view.parallax.x += (view.parallax.tx - view.parallax.x) * parEase;
    view.parallax.y += (view.parallax.ty - view.parallax.y) * parEase;

    // Pointer events can outnumber frames several times over; matter is
    // emitted once per frame from the net movement.
    if (pointerMoved) {
        pointerMoved = false;
        sim.pointerMove(view.pointer.x, view.pointer.y,
            view.pointer.x - prevNormX, view.pointer.y - prevNormY, sim.pointer.down);
        prevNormX = view.pointer.x;
        prevNormY = view.pointer.y;
    }

    // The Canvas 2D backdrop is a still, so its camera has to stay put.
    const sway = useWebGL ? 1 : 0;
    camOffset.x = sway * (view.parallax.x + config.DRIFT_X * Math.sin(sim.time * 0.11));
    camOffset.y = sway * (view.parallax.y + config.DRIFT_Y * Math.sin(sim.time * 0.077 + 1.3));
    sim.update(dt, quality, camOffset);
    // Raising quality is a visible change (sharper, more dust), so it waits
    // for activity; while the visitor is reading it can only drop.
    if (!renderOnce()) return;
    if (governor.sample(rawDt, 1000 / interval, !idle)) quality = governor.settings;
    if (governor.exhausted) giveUp();
}

function startLoop() {
    if (rafId !== null || isStill()) return;
    last = performance.now();
    rafId = requestAnimationFrame(frame);
}

function stopLoop() {
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
}

// --- Input ------------------------------------------------------------------

let touchDragging = false;
let pointerMoved = false;
let prevNormX = 0.5;
let prevNormY = 0.5;

function aimPointer(clientX, clientY) {
    const nx = Math.max(0, Math.min(1, clientX / Math.max(1, view.w)));
    const ny = Math.max(0, Math.min(1, clientY / Math.max(1, view.h)));
    lastInput = performance.now();
    view.pointer.x = nx;
    view.pointer.y = ny;
    view.pointer.targetStrength = 1;
    view.parallax.tx = (0.5 - nx) * 2;
    view.parallax.ty = (ny - 0.5) * 2;

    pointerMoved = true;
}

const resetPointer = () => {
    touchDragging = false;
    view.pointer.targetStrength = 0;
    view.parallax.tx = 0;
    view.parallax.ty = 0;
    if (sim) sim.pointer.down = false;
};

window.addEventListener('pointermove', (ev) => {
    if (ev.pointerType === 'touch') return;
    aimPointer(ev.clientX, ev.clientY);
}, { passive: true });

// Touch drag uses touch events so mobile scroll arbitration doesn't cancel drags
const onTouch = (ev) => {
    const touch = ev.touches[0];
    if (!touch) return;
    touchDragging = true;
    aimPointer(touch.clientX, touch.clientY);
};
window.addEventListener('touchstart', onTouch, { passive: true });
window.addEventListener('touchmove', onTouch, { passive: true });
window.addEventListener('touchend', resetPointer, { passive: true });
window.addEventListener('touchcancel', resetPointer, { passive: true });

window.addEventListener('pointerdown', (ev) => {
    dismissHint();
    lastInput = performance.now();
    if (isStill() || !sim) return;
    if (ev.target && ev.target.closest && ev.target.closest('a, button')) return;
    sim.pointer.down = true;
    const nx = Math.max(0, Math.min(1, ev.clientX / Math.max(1, view.w)));
    const ny = Math.max(0, Math.min(1, ev.clientY / Math.max(1, view.h)));
    sim.interactAt(nx, ny);
}, { passive: true });

const releaseHold = () => {
    if (sim) sim.pointer.down = false;
};
window.addEventListener('pointerup', releaseHold, { passive: true });
window.addEventListener('pointercancel', releaseHold, { passive: true });

let tiltBase = null;
window.addEventListener('deviceorientation', (ev) => {
    if (reducedMotion.matches || ev.beta === null || ev.gamma === null) return;
    if (!tiltBase) {
        tiltBase = { beta: ev.beta, gamma: ev.gamma };
        return;
    }
    tiltBase.beta += (ev.beta - tiltBase.beta) * config.TILT_RECENTER;
    tiltBase.gamma += (ev.gamma - tiltBase.gamma) * config.TILT_RECENTER;
    if (touchDragging) return;
    const range = config.TILT_RANGE_DEG;
    const gx = Math.max(-1, Math.min(1, (ev.gamma - tiltBase.gamma) / range));
    const gy = Math.max(-1, Math.min(1, (ev.beta - tiltBase.beta) / range));
    const a = -(window.screen?.orientation?.angle || 0) * Math.PI / 180;
    const cos = Math.cos(a), sin = Math.sin(a);
    view.parallax.tx = -(gx * cos - gy * sin);
    view.parallax.ty = gx * sin + gy * cos;
}, { passive: true });

let lastButtonPulse = -Infinity;
for (const el of document.querySelectorAll('[data-mood]')) {
    if (el.classList.contains('button')) {
        el.addEventListener('pointermove', (ev) => {
            const r = el.getBoundingClientRect();
            el.style.setProperty('--mx', `${ev.clientX - r.left}px`);
            el.style.setProperty('--my', `${ev.clientY - r.top}px`);
        }, { passive: true });
    }

    const mood = Number(el.dataset.mood || 0);
    const onEnter = (ev) => {
        if (!sim || isStill()) return;
        lastInput = performance.now();
        sim.targetMood = mood;
        const now = performance.now();
        if (now - lastButtonPulse < config.BUTTON_PULSE_COOLDOWN_MS) return;
        lastButtonPulse = now;
        const r = ev.currentTarget.getBoundingClientRect();
        const nx = (r.left + r.width / 2) / Math.max(1, view.w);
        const ny = (r.top + r.height / 2) / Math.max(1, view.h);
        sim.buttonHoverPulse(nx, ny);
    };

    const onLeave = () => {
        lastInput = performance.now();
        if (sim && sim.targetMood === mood) sim.targetMood = 0;
    };

    el.addEventListener('pointerenter', onEnter);
    el.addEventListener('focus', onEnter);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('blur', onLeave);
}

root.addEventListener('mouseleave', resetPointer);
window.addEventListener('blur', resetPointer);
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => {
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(rebuildSim, config.ORIENTATION_DEBOUNCE_MS);
});

document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else startLoop();
});

if (typeof reducedMotion.addEventListener === 'function') {
    reducedMotion.addEventListener('change', () => {
        if (reducedMotion.matches) {
            stopLoop();
            view.parallax.x = 0;
            view.parallax.y = 0;
            renderOnce();
        } else {
            startLoop();
        }
    });
}

// --- WebGL2 context loss & recovery -----------------------------------------

glCanvas.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault();
    setBackend(false);
    fitCanvases();
    renderOnce();
});

glCanvas.addEventListener('webglcontextrestored', () => {
    if (sim && glRenderer?.rebuildResources()) {
        setBackend(true);
        fitCanvases();
        renderOnce();
    }
});

// --- Load choreography ------------------------------------------------------

let hintTimer = 0;

function dismissHint() {
    clearTimeout(hintTimer);
    root.classList.add('hint-done');
}

let revealed = false;

function reveal() {
    if (revealed) return;
    revealed = true;
    root.classList.add('is-ready');
    if (!reducedMotion.matches) {
        hintTimer = setTimeout(dismissHint, config.HINT_TIMEOUT_MS);
    } else {
        root.classList.add('hint-done');
    }
}

// The canvas fades in and the intro fly-in starts with the first frame that
// is actually drawn, so shader compilation never shows as a frozen or blank
// background.
let resolveFirstFrame;
const firstFrame = new Promise((r) => { resolveFirstFrame = r; });
let hasFrame = false;

function onFirstFrame() {
    if (hasFrame) return;
    hasFrame = true;
    root.classList.add('has-frame');
    if (!isStill()) sim.ignite(useWebGL);
    resolveFirstFrame();
}

// Bootstrap
c2dRenderer = new Canvas2DRenderer(c2dCanvas);
glRenderer = new WebGL2Renderer(glCanvas);
fitCanvases();
sim = new BlackHoleSimulation(view.w, view.h);
setBackend(glRenderer.init());
fitCanvases();
renderOnce();
startLoop();

// Content waits for the fonts and the first frame so both arrive together;
// index.html reveals it anyway after a while if either never comes.
const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
Promise.all([
    Promise.race([fontsReady, new Promise((r) => setTimeout(r, config.FONT_WAIT_MS))]),
    firstFrame,
]).then(reveal);
