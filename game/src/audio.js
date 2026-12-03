// Sound, synthesised with WebAudio and nothing else: an engine hum that follows the
// speed, a skid hiss, countdown beeps and a finish fanfare. No audio files, no network.
// Everything is a no-op until the first user gesture creates the audio context, and when
// a browser has no WebAudio at all the game simply stays silent.

export function createAudio() {
  let context = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let skidSource = null;
  let skidGain = null;
  let muted = false;

  function ensure() {
    if (context !== null) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      const engineFilter = context.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 700;
      engineOsc.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      const noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      skidSource = context.createBufferSource();
      skidSource.buffer = noiseBuffer;
      skidSource.loop = true;
      const skidFilter = context.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 900;
      skidGain = context.createGain();
      skidGain.gain.value = 0;
      skidSource.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(master);
      skidSource.start();
    } catch {
      context = null;
      return false;
    }
    return true;
  }

  /** Call from any user gesture: unlocks audio on browsers that need one. */
  function unlock() {
    if (!ensure()) return;
    if (context.state === 'suspended') void context.resume();
  }

  function beep(frequency, seconds, when = 0) {
    if (!ensure() || muted) return;
    const at = context.currentTime + when;
    const osc = context.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(at);
    osc.stop(at + seconds + 0.05);
  }

  return {
    unlock,
    /** The engine follows the car's speed ratio (0..1); 0 silences it. */
    engine(speedRatio, racing) {
      if (!ensure() || muted) return;
      const target = racing ? 0.05 + speedRatio * 0.06 : 0;
      engineGain.gain.setTargetAtTime(target, context.currentTime, 0.08);
      engineOsc.frequency.setTargetAtTime(52 + speedRatio * 165, context.currentTime, 0.08);
    },
    skid(active) {
      if (!ensure() || muted) return;
      skidGain.gain.setTargetAtTime(active ? 0.05 : 0, context.currentTime, 0.05);
    },
    countBeep(final) {
      beep(final ? 880 : 440, final ? 0.5 : 0.18);
    },
    lapChime() {
      beep(660, 0.12);
      beep(990, 0.18, 0.12);
    },
    crashThud() {
      if (!ensure() || muted) return;
      const at = context.currentTime;
      const osc = context.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(120, at);
      osc.frequency.exponentialRampToValueAtTime(45, at + 0.18);
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.3, at);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
      osc.connect(gain);
      gain.connect(master);
      osc.start(at);
      osc.stop(at + 0.25);
    },
    fanfare() {
      [523, 659, 784, 1047].forEach((freq, i) => beep(freq, 0.22, i * 0.14));
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
