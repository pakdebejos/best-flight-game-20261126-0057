// Headless autopilot sim: steps the world with the autopilot and logs the
// trajectory, so the landing can be tuned without a browser round-trip.
import { createRandom } from './game/src/random.js';
import { createWorld, EVENT_OVER } from './game/src/world.js';
import { STEP } from './game/src/config.js';

const world = createWorld(createRandom(7));
let events = 0;
let lastLog = -10;
for (let i = 0; i < 600 / STEP; i += 1) {
  events = world.step(STEP, world.autopilot());
  const s = world.state;
  if (s.time - lastLog >= 2 || events & EVENT_OVER) {
    console.log(
      `t=${s.time.toFixed(1)} z=${s.z.toFixed(0)} x=${s.x.toFixed(0)} y=${s.y.toFixed(1)} ` +
      `hdg=${(s.heading * 57.3).toFixed(1)} spd=${s.speed.toFixed(0)} thr=${s.throttle.toFixed(2)} ` +
      `vy=${s.vy.toFixed(1)} rings=${s.ringsPassed} m=${s.mission} ${s.phase}`,
    );
    lastLog = s.time;
  }
  if (events & EVENT_OVER) break;
}
const s = world.state;
console.log(`END phase=${s.phase} score=${s.score} reason=${s.crashedReason} z=${s.z.toFixed(0)} y=${s.y.toFixed(1)}`);
