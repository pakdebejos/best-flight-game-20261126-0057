// Alpine Dusk world: a fixed-step flight model.
// The plane flies forward along +z; x is lateral, y is altitude in metres. Rings
// hang over the ridge in two missions of five, then the plane lands on
// Ridge Strip. Everything here is deterministic for a seed: the same seed gives
// the same course, so the screenshot scenes are repeatable.
import { COURSE, MISSIONS, PLANE, SCORE, STEP } from './config.js';

export const EVENT_RING = 1;
export const EVENT_MISS = 2;
export const EVENT_LAND = 4;
export const EVENT_CRASH = 8;
export const EVENT_OVER = 16;
export const EVENT_FUEL = 32;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function smoothstep(edge0, edge1, value) {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function normAngle(angle) {
  while (angle > Math.PI) angle -= 2 * Math.PI;
  while (angle < -Math.PI) angle += 2 * Math.PI;
  return angle;
}

/** Ground height in metres at lateral x and distance z along the course. */
export function terrainHeight(x, z) {
  const roll = 22 * Math.sin(z * 0.004 + 1.7)
    + 12 * Math.sin(z * 0.011 + 0.4)
    + 4 * Math.sin(x * 0.02 + z * 0.002);
  const wall = smoothstep(COURSE.wallStart, COURSE.wallFull, Math.abs(x))
    * COURSE.wallHeight
    * (0.7 + 0.3 * Math.sin(z * 0.006 + 2.0));
  let height = roll + wall;
  // The runway strip is graded flat at valley level.
  const along = smoothstep(COURSE.runwayZ - 400, COURSE.runwayZ + 40, z)
    * (1 - smoothstep(COURSE.runwayZ + COURSE.runwayLength - 40, COURSE.runwayZ + COURSE.runwayLength + 120, z));
  const across = 1 - smoothstep(COURSE.runwayWidth * 1.2, COURSE.runwayWidth * 5, Math.abs(x));
  return COURSE.runwayElevation + (height - COURSE.runwayElevation) * (1 - along * across);
}

function buildRings(random) {
  const rings = [];
  const xs = [-75, 60, -35, 85, -95, 45, -60, 75, -25, 0];
  const ys = [110, 135, 95, 145, 105, 130, 90, 140, 105, 95];
  for (let i = 0; i < COURSE.ringCount; i += 1) {
    const jitterX = (random() - 0.5) * 24;
    const jitterY = (random() - 0.5) * 16;
    rings.push({
      index: i,
      x: xs[i] + jitterX,
      y: ys[i] + jitterY,
      z: COURSE.ringFirstZ + i * COURSE.ringStepZ,
      r: COURSE.ringRadius,
      state: 'todo',
    });
  }
  return rings;
}

function buildClouds(random) {
  const clouds = [];
  for (let i = 0; i < 26; i += 1) {
    clouds.push({
      x: (random() - 0.5) * 1400,
      y: 190 + random() * 130,
      z: 300 + i * 190 + random() * 90,
      rx: 60 + random() * 90,
      alpha: 0.35 + random() * 0.4,
    });
  }
  return clouds;
}

export function createWorld(random) {
  const rings = buildRings(random);
  const clouds = buildClouds(random);

  const state = {
    time: 0,
    x: 0,
    y: 130,
    z: 0,
    heading: 0,
    pitch: 0,
    bank: 0,
    speed: PLANE.cruiseSpeed,
    throttle: 0.72,
    vy: 0,
    fuel: PLANE.fuelCapacity,
    score: 0,
    ringsPassed: 0,
    ringsMissed: 0,
    mission: 0,
    phase: 'fly',
    message: 'MISSION 1 — AURORA RUN: thread the first five rings',
    messageUntil: 6,
    crashedReason: '',
    landedOnStrip: false,
    landingBonus: 0,
    fuelBonus: 0,
    best: 0,
  };

  function reset() {
    state.time = 0;
    state.x = 0;
    state.y = 130;
    state.z = 0;
    state.heading = 0;
    state.pitch = 0;
    state.bank = 0;
    state.speed = PLANE.cruiseSpeed;
    state.throttle = 0.72;
    state.vy = 0;
    state.fuel = PLANE.fuelCapacity;
    state.score = 0;
    state.ringsPassed = 0;
    state.ringsMissed = 0;
    state.mission = 0;
    state.phase = 'fly';
    state.message = 'MISSION 1 — RING RUN: thread the first five rings';
    state.messageUntil = 6;
    state.crashedReason = '';
    state.landedOnStrip = false;
    state.landingBonus = 0;
    state.fuelBonus = 0;
    for (const ring of rings) ring.state = 'todo';
  }

  function say(text, seconds) {
    state.message = text;
    state.messageUntil = state.time + seconds;
  }

  function nextRing() {
    for (const ring of rings) {
      if (ring.state === 'todo') return ring;
    }
    return null;
  }

  function onRunway(x, z) {
    return z >= COURSE.runwayZ && z <= COURSE.runwayZ + COURSE.runwayLength
      && Math.abs(x) <= COURSE.runwayWidth / 2;
  }

  function step(dt, input) {
    if (state.phase !== 'fly') return 0;
    let events = 0;
    const prevZ = state.z;
    state.time += dt;

    if (state.fuel <= 0) {
      state.throttle = 0;
    } else {
      state.throttle = clamp(state.throttle + input.throttle * dt * 0.9, 0, 1);
      state.fuel = Math.max(0, state.fuel
        - (PLANE.fuelBase + PLANE.fuelPerThrottle * state.throttle) * dt);
      if (state.fuel <= 0) {
        events |= EVENT_FUEL;
        say('FUEL EMPTY — gliding! Land on Ridge Strip now', 5);
      }
    }

    const targetSpeed = PLANE.minSpeed + state.throttle * (PLANE.maxSpeed - PLANE.minSpeed);
    const rate = targetSpeed > state.speed ? PLANE.accel : PLANE.decel;
    state.speed += clamp(targetSpeed - state.speed, -rate * dt, rate * dt);

    const targetBank = input.roll * PLANE.maxBank;
    state.bank += clamp(targetBank - state.bank, -2.4 * dt, 2.4 * dt);
    const targetPitch = input.pitch * PLANE.maxPitch;
    state.pitch += clamp(targetPitch - state.pitch, -1.8 * dt, 1.8 * dt);

    state.heading += state.bank * PLANE.turnRate * dt * (state.speed / PLANE.cruiseSpeed);
    state.heading = normAngle(state.heading);

    state.vy = state.speed * Math.sin(state.pitch);
    if (state.speed < PLANE.stallSpeed) {
      state.vy -= (PLANE.stallSpeed - state.speed) * 0.4;
    }
    state.x += state.speed * Math.sin(state.heading) * dt;
    state.z += state.speed * Math.cos(state.heading) * dt;
    state.y += state.vy * dt;
    if (state.y > COURSE.ceiling) {
      state.y = COURSE.ceiling;
      state.vy = 0;
    }

    // Rings: crossing a ring's plane inside its circle scores, outside misses.
    for (const ring of rings) {
      if (ring.state !== 'todo' || prevZ >= ring.z || state.z < ring.z) continue;
      const distance = Math.hypot(state.x - ring.x, state.y - ring.y);
      if (distance <= ring.r) {
        ring.state = 'done';
        state.ringsPassed += 1;
        state.score += SCORE.ring;
        events |= EVENT_RING;
        say(`RING ${state.ringsPassed}/${COURSE.ringCount}  +${SCORE.ring}`, 2.5);
      } else {
        ring.state = 'missed';
        state.ringsMissed += 1;
        events |= EVENT_MISS;
        say(`MISSED A RING — ${state.ringsPassed}/${COURSE.ringCount} so far`, 2.5);
      }
      const resolved = state.ringsPassed + state.ringsMissed;
      if (resolved === 5 && state.mission === 0) {
        state.mission = 1;
        say('MISSION 2 — RIDGE SLALOM: five more rings between the snowy peaks', 5);
      } else if (resolved === COURSE.ringCount && state.mission === 1) {
        state.mission = 2;
        say('FINAL APPROACH — land on Ridge Strip, gentle and on the snow', 6);
      }
    }

    const ground = terrainHeight(state.x, state.z);
    if (state.y <= ground + 1.2) {
      const onStrip = onRunway(state.x, state.z);
      const onApron = state.z >= COURSE.runwayZ && state.z <= COURSE.runwayZ + COURSE.runwayLength
        && Math.abs(state.x) <= 80;
      if ((onStrip || onApron)
        && Math.abs(state.vy) <= 7 && state.speed <= 95 && Math.abs(state.bank) < 0.7) {
        state.phase = 'landed';
        state.landedOnStrip = onStrip;
        state.y = Math.max(state.y, 1.2);
        state.landingBonus = SCORE.landing;
        state.fuelBonus = Math.round(state.fuel * SCORE.fuelPerUnit);
        state.score += state.landingBonus + state.fuelBonus;
        events |= EVENT_LAND | EVENT_OVER;
        say(onStrip ? 'TOUCHDOWN ON RIDGE STRIP — mission complete!' : 'DOWN SAFE BESIDE THE STRIP — mission complete!', 8);
      } else {
        state.phase = 'crashed';
        state.crashedReason = onStrip
          ? 'Too fast or too steep for the runway'
          : (Math.abs(state.x) > COURSE.wallStart ? 'Clipped a peak' : 'Hit the mountainside');
        events |= EVENT_CRASH | EVENT_OVER;
      }
      return events;
    }

    // Ran past the runway without landing.
    if (state.z > COURSE.runwayZ + COURSE.runwayLength + 120 && state.y < 12) {
      state.phase = 'crashed';
      state.crashedReason = 'Overshot Ridge Strip';
      events |= EVENT_CRASH | EVENT_OVER;
    }
    return events;
  }

  /**
   * The autopilot: aggressive ring chasing (it threads all ten rings), then a
   * separate gentle controller for the final approach — a long, settled glide
   * onto the strip instead of the ring chase's weave.
   */
  function autopilot() {
    const target = nextRing();
    if (target) {
      const dz = Math.max(1, target.z - state.z);
      const desiredHeading = Math.atan2(target.x - state.x, dz);
      const headingError = normAngle(desiredHeading - state.heading);
      const roll = clamp(headingError * 1.8, -1, 1);
      const aimDz = Math.max(dz, 250);
      const desiredPitch = Math.atan2(target.y - state.y, aimDz);
      const pitch = clamp(desiredPitch * 1.6 - state.vy * 0.012, -1, 1);
      let throttle = 0.72;
      if (state.speed < PLANE.stallSpeed + 6) throttle = 0.9;
      if (state.y > target.y + 60) throttle = Math.min(throttle, 0.5);
      return { pitch, roll, throttle: (throttle - state.throttle) > 0 ? 1 : -1, throttleTarget: throttle };
    }
    // Final approach: aim at the threshold, then far beyond the runway's end,
    // so the aim point is always ahead of the plane and the heading settles
    // near zero instead of swinging around once the centre is passed.
    const tx = 0;
    const ty = state.z < COURSE.runwayZ ? 18 : 2;
    const tz = state.z < COURSE.runwayZ
      ? COURSE.runwayZ + 260
      : COURSE.runwayZ + COURSE.runwayLength + 300;
    const dz = Math.max(1, tz - state.z);
    const desiredHeading = Math.atan2(tx - state.x, dz);
    const headingError = normAngle(desiredHeading - state.heading);
    const roll = clamp(headingError * 1.5 - state.bank * 0.6, -0.85, 0.85);
    const aimDz = Math.max(dz, 250);
    const desiredPitch = Math.atan2(ty - state.y, aimDz);
    let pitch = clamp(desiredPitch * 1.2 - state.vy * 0.02, -1, 1);
    let throttle = state.z < COURSE.runwayZ ? 0.5 : 0.32;
    // Positive glide-slope: never float level while high over the runway.
    if (state.y > ty + 12 && state.z > COURSE.runwayZ - 400) {
      pitch = Math.min(pitch, -0.3);
    }
    // Sink the last metres onto the strip instead of floating past it.
    if (state.z > COURSE.runwayZ && state.y < 20) {
      pitch = Math.min(pitch, -0.15);
    }
    if (state.speed < PLANE.stallSpeed + 6) {
      throttle = 0.9;
      pitch = Math.min(pitch, -0.15);
    }
    return { pitch, roll, throttle: (throttle - state.throttle) > 0 ? 1 : -1, throttleTarget: throttle };
  }

  return {
    state,
    rings,
    clouds,
    reset,
    step,
    autopilot,
    nextRing,
    onRunway,
    terrainHeight,
    missions: MISSIONS,
  };
}
