// quality.js
// DOM-free adaptive quality governor. Feeds on rendered frame times and trades
// render scale (then effects) for frame rate, probing back up with backoff so
// a device that cannot hold a level is not asked again and again.

import { config } from './config.js';

// Device pixel ratios for a view: 'canvas' is what the page shows, 'scene' is
// what the raymarcher renders at full scale. Both honour a total pixel budget,
// so a 4K window does not cost four times a laptop's.
export function pixelRatios(w, h, deviceRatio) {
    const fit = (maxRatio, maxPixels) =>
        Math.min(deviceRatio, maxRatio, Math.sqrt(maxPixels / (w * h)));
    return {
        canvas: fit(config.CANVAS_MAX_DPR, config.CANVAS_MAX_PIXELS),
        scene: fit(config.SCENE_MAX_DPR, config.SCENE_MAX_PIXELS),
    };
}

export class QualityGovernor {
    // With atFloor there is nothing left to trade: it starts at the lowest
    // level and only reports when that is too slow as well.
    constructor(lowPower = false, atFloor = false) {
        this.scale = lowPower ? config.SCALE_START_LOW_POWER : config.SCALE_START;
        this.lite = false;
        if (atFloor) {
            this.scale = config.SCALE_MIN;
            this.lite = true;
        }
        this.atFloor = atFloor;
        this.slowAtFloor = 0;
        this.grace = config.QUALITY_GRACE_S;
        this.probeAfter = config.QUALITY_PROBE_S;
        this.time = 0;
        this.frames = 0;
        this.elapsed = 0;
        this.longest = 0;
        this.goodTime = 0;
        this.sinceUp = Infinity;
    }

    // Per-frame render settings for the current level.
    get settings() {
        const lite = this.lite ? config.LITE : null;
        return {
            scale: this.scale,
            marchSteps: lite ? lite.marchSteps : config.BH_MARCH_STEPS,
            marchStep: lite ? lite.marchStep : config.BH_MARCH_STEP,
            halfRate: this.lite,
            // Not tied to scale: grains popping in and out on every scale
            // step reads as a glitch.
            dust: Math.round(config.DUST_COUNT * (lite ? lite.dustFraction : 1)),
            maxParticles: lite ? lite.maxParticles : config.MAX_PARTICLES,
        };
    }

    // True once even the lowest level has proven too slow; the caller should
    // move to a cheaper renderer.
    get exhausted() {
        return this.slowAtFloor >= config.QUALITY_GIVE_UP;
    }

    // Call once per rendered frame. Returns true when the level changed.
    // With mayRaise false the level can only drop.
    sample(dt, targetFps, mayRaise = true) {
        if (this.grace > 0) {
            this.grace -= dt;
            return false;
        }
        this.time += dt;
        this.frames++;
        // The target changes when the loop goes idle, so elapsed time
        // is summed in units of whatever frame interval applied.
        this.elapsed += dt * targetFps;
        this.longest = Math.max(this.longest, dt * targetFps);
        if (this.time < config.QUALITY_SAMPLE_S || this.frames < 3) return false;

        // One long hiccup (GC, tab wake) must not read as a slow GPU, so the
        // longest frame of each sample is left out.
        const ratio = (this.frames - 1) / (this.elapsed - this.longest);
        this.sinceUp += this.time;
        this.time = 0;
        this.frames = 0;
        this.elapsed = 0;
        this.longest = 0;

        if (ratio < config.QUALITY_SLOW) return this.stepDown(ratio);
        this.slowAtFloor = 0;
        if (ratio < config.QUALITY_GOOD) {
            this.goodTime = 0;
            return false;
        }
        if (!mayRaise || this.atFloor) return false;
        this.goodTime += config.QUALITY_SAMPLE_S;
        return this.goodTime >= this.probeAfter && this.stepUp();
    }

    stepDown(ratio) {
        this.goodTime = 0;
        if (this.sinceUp < 3 * config.QUALITY_SAMPLE_S) {
            this.probeAfter = Math.min(config.QUALITY_PROBE_MAX_S, this.probeAfter * 2);
        }
        if (this.scale > config.SCALE_MIN) {
            // Cost follows the pixel count, so a device at a third of the
            // target goes straight to where it should hold, not via four
            // visible resolution changes.
            this.scale = Math.max(config.SCALE_MIN,
                this.scale * Math.min(config.SCALE_DOWN, Math.sqrt(ratio)));
            return true;
        }
        if (!this.lite) {
            this.lite = true;
            return true;
        }
        this.slowAtFloor++;
        return false;
    }

    stepUp() {
        this.goodTime = 0;
        if (this.lite) {
            this.lite = false;
        } else if (this.scale < 1) {
            this.scale = Math.min(1, this.scale * config.SCALE_UP);
        } else {
            return false;
        }
        this.sinceUp = 0;
        return true;
    }
}
