// All sound is synthesised WebAudio — an engine hum that follows the throttle, a
// two-note chime for a ring, a thud for a crash and a short fanfare for a landing.
// No audio file is loaded; the context starts on the first user gesture.
export function createAudio() {
  let context = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let muted = false;

  function ensure() {
    if (context) {
      if (context.state === 'suspended') context.resume();
      return true;
    }
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 62;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      const engineFilter = context.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineOsc.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(context.destination);
      engineOsc.start();
      const noiseLength = context.sampleRate;
      const buffer = context.createBuffer(1, noiseLength, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < noiseLength; i += 1) data[i] = Math.random() * 2 - 1;
      const wind = context.createBufferSource();
      wind.buffer = buffer;
      wind.loop = true;
      const windFilter = context.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 900;
      windGain = context.createGain();
      windGain.gain.value = 0;
      wind.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(context.destination);
      wind.start();
      return true;
    } catch {
      return false;
    }
  }

  function note(frequency, startAt, length, type, volume) {
    if (!context) return;
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, startAt);
    gain.gain.linearRampToValueAtTime(volume, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + length);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(startAt);
    osc.stop(startAt + length + 0.05);
  }

  return {
    resume() {
      ensure();
    },
    setMuted(value) {
      muted = value;
      if (engineGain) engineGain.gain.value = 0;
      if (windGain) windGain.gain.value = 0;
    },
    isMuted() {
      return muted;
    },
    /** Called every frame while flying: throttle in [0, 1], speed in m/s. */
    engine(throttle, speed) {
      if (!context || muted) return;
      const now = context.currentTime;
      engineOsc.frequency.setTargetAtTime(52 + throttle * 68, now, 0.1);
      engineGain.gain.setTargetAtTime(0.015 + throttle * 0.035, now, 0.1);
      windGain.gain.setTargetAtTime(Math.min(0.05, Math.max(0, (speed - 40) * 0.0006)), now, 0.15);
    },
    ring() {
      if (!ensure() || muted) return;
      const now = context.currentTime;
      note(880, now, 0.16, 'sine', 0.16);
      note(1318.5, now + 0.09, 0.24, 'sine', 0.14);
    },
    miss() {
      if (!ensure() || muted) return;
      note(220, context.currentTime, 0.2, 'triangle', 0.1);
    },
    crash() {
      if (!ensure() || muted) return;
      const now = context.currentTime;
      note(70, now, 0.5, 'sawtooth', 0.2);
      note(48, now + 0.05, 0.6, 'square', 0.12);
    },
    fanfare() {
      if (!ensure() || muted) return;
      const now = context.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
        note(frequency, now + index * 0.11, 0.3, 'triangle', 0.14);
      });
    },
    click() {
      if (!ensure() || muted) return;
      note(660, context.currentTime, 0.07, 'sine', 0.08);
    },
  };
}
