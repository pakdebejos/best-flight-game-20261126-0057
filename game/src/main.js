// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the course, clouds and rings. ?shot=start|play|land|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets window.__stageFinal, so a
// screenshot tool can capture the exact frame. window.__frameCount counts painted frames and
// window.__debugState reports the live state for playtests.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_CRASH, EVENT_FUEL, EVENT_LAND, EVENT_OVER, EVENT_RING } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();
let frameCount = 0;

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

window.__debugState = () => {
  const state = world.state;
  return {
    screen: window.__screen ?? 'boot',
    phase: state.phase,
    score: state.score,
    ringsPassed: state.ringsPassed,
    ringsMissed: state.ringsMissed,
    mission: state.mission,
    fuel: Math.round(state.fuel),
    altitude: Math.round(state.y),
    speed: Math.round(state.speed),
    z: Math.round(state.z),
    crashedReason: state.crashedReason,
    frameCount,
  };
};

function runShot(name) {
  const scene = stageShot(name, world);
  window.__screen = scene.screen;
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, scene.best);
    frameCount += 1;
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
  }
  window.__stageFinal = () => {
    renderer.draw(world, scene.screen, scene.best);
    frameCount += 1;
  };
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  window.__screen = screen;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each ring.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    window.__screen = screen;
    audio.resume();
    audio.click();
    announce(`Flying. ${world.missions[0].name}: ${world.missions[0].detail}.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    window.__screen = screen;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(world.state.phase === 'landed'
      ? `Mission complete. Score ${world.state.score}. Best ${best}.`
      : `Crashed: ${world.state.crashedReason}. Score ${world.state.score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) audio.setMuted(!audio.isMuted());
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      window.__screen = screen;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      window.__screen = screen;
      announce('Flying.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, world.autopilot());
      return;
    }
    const stick = input.stick();
    const events = world.step(STEP, { pitch: stick.pitch, roll: stick.roll, throttle: stick.throttle });
    audio.engine(world.state.throttle, world.state.speed);
    if (events & EVENT_RING) {
      audio.ring();
      announce(`Ring ${world.state.ringsPassed} of 10. Score ${world.state.score}.`);
    } else if (events & EVENT_LAND) {
      audio.fanfare();
    } else if (events & EVENT_CRASH) {
      audio.crash();
    } else if (events & EVENT_FUEL) {
      announce('Fuel empty. Gliding — land on Ridge Strip.');
    }
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world, screen, best);
    frameCount += 1;
  }

  // Leaving the tab pauses a running game rather than letting the ground arrive unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      window.__screen = screen;
      announce('Paused.');
    }
  });

  announce('Alpine Dusk. Press Space or click to fly.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
