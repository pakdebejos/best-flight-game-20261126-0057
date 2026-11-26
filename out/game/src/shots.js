// The screenshot scenes behind ?shot=start|play|land|end. Each one plays the real
// rules forward from a fresh world for a fixed number of steps, steered by the
// autopilot, so the frame is what a short game really looks like and the same
// seed always gives the same frame.
import { STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 2;
const PLAY_SECONDS = 40;
const LAND_LIMIT_SECONDS = 300;
const END_LIMIT_SECONDS = 600;

/**
 * Set `world` to the named scene (start, play, land or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'land' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, world.autopilot());
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'play') {
    // Fly until a ring sits 150–350 m ahead and the plane is lined up on it,
    // so the frame shows the game mid-flight with a target ring ahead; cap
    // the flight so the scene always ends.
    for (let index = 0; index < PLAY_SECONDS / STEP; index += 1) {
      if (world.step(STEP, world.autopilot()) & EVENT_OVER) break;
      const ring = world.nextRing();
      if (ring && world.state.ringsPassed >= 2) {
        const dz = ring.z - world.state.z;
        let error = Math.atan2(ring.x - world.state.x, Math.max(1, dz)) - world.state.heading;
        while (error > Math.PI) error -= 2 * Math.PI;
        while (error < -Math.PI) error += 2 * Math.PI;
        if (dz > 150 && dz < 350 && Math.abs(error) < 0.2) break;
      }
    }
    return { screen: world.state.phase === 'fly' ? SCREEN_PLAY : SCREEN_OVER, best: world.state.score };
  }
  if (name === 'land') {
    for (let index = 0; index < LAND_LIMIT_SECONDS / STEP; index += 1) {
      const events = world.step(STEP, world.autopilot());
      if (events & EVENT_OVER) break;
      if (world.state.mission === 2 && world.state.z > 3950 && world.state.y < 70) break;
    }
    return { screen: world.state.phase === 'fly' ? SCREEN_PLAY : SCREEN_OVER, best: world.state.score };
  }
  for (let index = 0; index < END_LIMIT_SECONDS / STEP; index += 1) {
    if (world.step(STEP, world.autopilot()) & EVENT_OVER) break;
  }
  return { screen: SCREEN_OVER, best: world.state.score };
}
