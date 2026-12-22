// config.js
// Central tunables for the relativistic Black Hole background simulation.

export const config = {
    // --- Three Spacetime / Accretion Presets -------------------------------
    // Hovering links smoothly glides weights and orientation toward 1 or 2,
    // returning to 0 (the edge-on Gargantua rest view) on leave. 'palette'
    // picks the disk colours: 0 amber, 1 gold-white, 2 sapphire.
    VARIANTS: [
        { id: 0, name: 'Gargantua', palette: 1, tilt: 0.15, roll: -0.12, spin: 0.10, gm: 4.8, drag: 0.16 },
        { id: 1, name: 'M87* Horizon', palette: 0, tilt: 1.15, roll: 0.06, spin: 0.22, gm: 5.2, drag: 0.18 },
        { id: 2, name: 'Cygnus X-1', palette: 2, tilt: 0.34, roll: 0.24, spin: 0.52, gm: 5.5, drag: 0.20 },
    ],

    // --- Cinematic Look ------------------------------------------------------
    HAZE_GAIN: 2.6,           // glowing gas hugging the disk plane
    SKY_GAIN: 0.22,           // galactic band behind the hole
    SKY_TURN_RATE: 0.004,     // the sky turning past the hole, rad/s
    STREAK: 1.0,             // anamorphic lens streak strength
    GRAIN: 0.028,             // film grain amplitude
    TILT_BREATH: 0.05,        // slow oscillation of the disk tilt, radians

    // --- Camera & Framing ----------------------------------------------------
    CAM_DIST: 17,
    CAM_FOV: 1.46,
    NARROW_ASPECT: 0.8,
    NARROW_CAM_DIST: 20.5,
    BH_MORPH_RATE: 2.8,
    PARALLAX_YAW: 0.10,
    PARALLAX_PITCH: 0.07,
    PARALLAX_EASE: 4.5,
    // Slow autonomous camera sway (in parallax units) so the scene is never frozen.
    DRIFT_X: 0.5,
    DRIFT_Y: 0.3,
    // The camera starts this fraction further out and flies in on load.
    INTRO_PULLBACK: 0.42,
    INTRO_EASE: 1.1,

    // --- Relativistic Absorbed Particles (Paczynski-Wiita Potential) ---------
    MAX_PARTICLES: 1000,
    PARTICLE_CAPTURE_R: 1.48,
    PARTICLE_AMBIENT_RATE: 12,
    PARTICLE_MAX_AGE: 15,
    CLICK_BURST_COUNT: 28,
    IGNITE_BURST_COUNT: 64,
    HOLD_EMIT_RATE: 72,
    BUTTON_PULSE_COUNT: 12,
    BUTTON_PULSE_COOLDOWN_MS: 320,

    // --- WebGL2 Geodesic Raymarch, Dust & Bloom ----------------------------
    BH_MARCH_STEPS: 48,
    BH_MARCH_STEP: 0.16,     // step length per unit of distance to the horizon
    // The raymarched scene is the expensive part, so its density is capped in
    // CSS-pixel terms and in total. The canvas it is upscaled onto is cheap
    // and stays closer to native, which is what keeps phones sharp.
    SCENE_MAX_DPR: 1.25,
    SCENE_MAX_PIXELS: 3.2e6,
    CANVAS_MAX_DPR: 1.75,
    CANVAS_MAX_PIXELS: 3.7e6,
    // With no input for this long the loop renders every other frame: the
    // scene moves slowly enough that it reads the same at half the cost.
    IDLE_AFTER_MS: 2500,
    DUST_COUNT: 18000,
    BLOOM_LEVELS: 5,
    BLOOM_STRENGTH: 1.15,

    // --- Adaptive Quality Governor (see quality.js) --------------------------
    // The scene renders at canvas size x scale and is upscaled on composite.
    SCALE_START: 1.0,
    SCALE_START_LOW_POWER: 0.7,
    SCALE_MIN: 0.5,
    SCALE_DOWN: 0.8,
    SCALE_UP: 1.15,
    QUALITY_GRACE_S: 2.2,
    QUALITY_SAMPLE_S: 1.0,
    QUALITY_SLOW: 0.8,       // below this fraction of the target fps: step down
    QUALITY_GOOD: 0.95,      // above this fraction: counts toward stepping up
    QUALITY_PROBE_S: 5,      // steady seconds before trying a step up
    QUALITY_PROBE_MAX_S: 80, // a failed step up doubles the wait, up to this
    // Applied on top of the minimum scale when even that cannot hold frame rate.
    // Also halves the target rate: a steady 30 fps beats an uneven 40.
    LITE: { marchSteps: 34, marchStep: 0.24, dustFraction: 0.28, maxParticles: 500 },
    // Slow samples in a row at the lowest level before giving up on it.
    QUALITY_GIVE_UP: 3,

    // --- Canvas 2D Fallback --------------------------------------------------
    // Side of the square stills, in units of the shorter side of the view.
    STILL_SPAN: 2,

    // --- UI Timing & Device Tilt ---------------------------------------------
    RESIZE_DEBOUNCE_MS: 180,
    ORIENTATION_DEBOUNCE_MS: 220,
    HINT_TIMEOUT_MS: 7500,
    FONT_WAIT_MS: 650,
    TILT_RANGE_DEG: 28,
    TILT_RECENTER: 0.015,
};
