// Keyboard and mouse: arrows fly the plane, W/S work the throttle, Space confirms,
// P pauses, M mutes. Clicking the canvas counts as a confirm, so the game is
// playable with keyboard and mouse together.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

const KEYS = {
  ArrowUp: 'pitchUp',
  ArrowDown: 'pitchDown',
  ArrowLeft: 'rollLeft',
  ArrowRight: 'rollRight',
  KeyW: 'throttleUp',
  KeyS: 'throttleDown',
  KeyA: 'rollLeft',
  KeyD: 'rollRight',
};

export function createInput(canvas) {
  const down = new Set();
  let actions = 0;
  let clicked = false;

  function onKeyDown(event) {
    if (KEYS[event.code] !== undefined) {
      down.add(event.code);
      event.preventDefault();
    } else if (event.code === 'Space' || event.code === 'Enter') {
      actions |= ACTION_CONFIRM;
      event.preventDefault();
    } else if (event.code === 'KeyP' || event.code === 'Escape') {
      actions |= ACTION_PAUSE;
    } else if (event.code === 'KeyM') {
      actions |= ACTION_MUTE;
    }
  }

  function onKeyUp(event) {
    down.delete(event.code);
  }

  function onPointerDown() {
    clicked = true;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);

  /** Stick deflection this frame: pitch and roll in [-1, 1], throttle nudge in [-1, 1]. */
  function stick() {
    const pitch = (down.has('ArrowUp') ? 1 : 0) + (down.has('ArrowDown') ? -1 : 0);
    const roll = (down.has('ArrowRight') || down.has('KeyD') ? 1 : 0)
      + (down.has('ArrowLeft') || down.has('KeyA') ? -1 : 0);
    const throttle = (down.has('KeyW') ? 1 : 0) + (down.has('KeyS') ? -1 : 0);
    return { pitch, roll, throttle };
  }

  /** One-shot actions since the last read: confirm, pause, mute. */
  function takeActions() {
    if (clicked) {
      actions |= ACTION_CONFIRM;
      clicked = false;
    }
    const taken = actions;
    actions = 0;
    return taken;
  }

  return { stick, takeActions };
}
