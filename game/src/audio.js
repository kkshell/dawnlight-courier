// Synthesized sound, no audio files: a puttering engine whose pitch follows
// the throttle, wind that rises with airspeed, and small chimes and thuds for
// objectives and arrivals. Starts on the first user gesture; M mutes.
export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let muted = false;

  function ensureStarted() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, amplitude putter via LFO.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    filter.connect(engineGain).connect(master);
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 58;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 29;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    engineOsc.connect(filter);
    sub.connect(subGain).connect(filter);
    engineOsc.start();
    sub.start();
    engineOsc._sub = sub;
    engineOsc._filter = filter;

    // Wind: looped filtered noise.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.82 + white * 0.18;
      data[i] = last * 2.4;
    }
    const wind = ctx.createBufferSource();
    wind.buffer = buffer;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 640;
    windFilter.Q.value = 0.55;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    wind.connect(windFilter).connect(windGain).connect(master);
    wind.start();
  }

  // Called every frame while flying.
  function update(plane, flying) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const rpm = plane.engineOn ? 0.35 + plane.throttle * 0.85 : 0;
    engineOsc.frequency.setTargetAtTime(46 + rpm * 74, t, 0.08);
    engineOsc._sub.frequency.setTargetAtTime(23 + rpm * 37, t, 0.08);
    engineOsc._filter.frequency.setTargetAtTime(380 + rpm * 760, t, 0.1);
    engineGain.gain.setTargetAtTime(flying && plane.engineOn ? 0.05 + plane.throttle * 0.075 : 0, t, 0.12);
    windGain.gain.setTargetAtTime(flying ? Math.min(0.16, plane.speed / 620) : 0, t, 0.2);
  }

  function tone(freq, dur, type = 'sine', gain = 0.16, when = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noiseBurst(dur, gain, freq) {
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(master);
    src.start();
  }

  // Named one-shot sounds for game events.
  function play(event) {
    if (!ctx) return;
    switch (event) {
      case 'ring': tone(880, 0.35, 'sine', 0.14); tone(1318, 0.45, 'sine', 0.12, 0.09); break;
      case 'delivered': case 'pickup': tone(659, 0.3); tone(880, 0.3, 'sine', 0.14, 0.12); tone(1174, 0.5, 'sine', 0.13, 0.24); break;
      case 'finished': [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.55, 'triangle', 0.15, i * 0.14)); break;
      case 'landing': noiseBurst(0.22, 0.12, 420); break;
      case 'rough-landing': noiseBurst(0.35, 0.22, 340); break;
      case 'hard-landing': noiseBurst(0.5, 0.34, 260); tone(70, 0.5, 'sine', 0.3); break;
      case 'crash': noiseBurst(0.9, 0.5, 200); tone(48, 1.1, 'sine', 0.4); break;
      case 'stall': tone(392, 0.16, 'square', 0.05); tone(392, 0.16, 'square', 0.05, 0.2); break;
      case 'drop-away': tone(740, 0.4, 'sine', 0.08); break;
      case 'click': tone(620, 0.07, 'triangle', 0.08); break;
      case 'liftoff': tone(523, 0.25, 'triangle', 0.09); break;
      default: break;
    }
  }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.9;
    return muted;
  }

  return { ensureStarted, update, play, toggleMute, isMuted: () => muted };
}
