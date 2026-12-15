// Banda sonora sintetizada con Web Audio: no usa archivos de audio, así que no pesa nada ni
// tiene derechos de autor. Cada "cue" es un sonido corto que la intro dispara en su momento.
// El navegador solo permite audio tras un gesto del usuario: hasta entonces el contexto está
// suspendido y los cues se descartan (si no, se acumularían y sonarían todos a la vez al
// primer clic). Al desbloquearse, si la intro sigue en marcha, entra el drone con fundido.

const note = (midi) => 440 * 2 ** ((midi - 69) / 12);
const SILENT = 0.0001;

export function createSound({ context } = {}) {
  let ctx = null;
  let master = null;
  let send = null;
  let noise = null;
  let muted = false;
  let typingTimer = null;
  let typingWanted = false; // se pidió el tecleo antes de activar el audio
  let settled = false; // la intro ya terminó antes de activar el audio
  let pendingDrone = false; // la intro empezó con el audio aún bloqueado
  const sustained = new Set(); // voces largas que hay que apagar al terminar

  function impulseResponse(seconds) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    // Ruido suavizado (paso bajo de un polo) con caída exponencial: sala cálida, sin siseo metálico.
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      let smooth = 0;
      for (let i = 0; i < length; i++) {
        smooth += 0.35 * (Math.random() * 2 - 1 - smooth);
        data[i] = smooth * Math.exp((-5 * i) / length) * (i < 0.004 * ctx.sampleRate ? i / (0.004 * ctx.sampleRate) : 1);
      }
    }
    return buffer;
  }

  function enable() {
    if (!ctx) {
      ctx = context ?? new (window.AudioContext || window.webkitAudioContext)();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.ratio.value = 5;
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.85;
      master.connect(compressor);
      compressor.connect(ctx.destination);
      const reverb = ctx.createConvolver();
      reverb.buffer = impulseResponse(2.4);
      const darken = ctx.createBiquadFilter();
      darken.type = "lowpass";
      darken.frequency.value = 3200;
      send = ctx.createGain();
      send.connect(reverb);
      reverb.connect(darken);
      darken.connect(master);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (!context && ctx.state !== "running") {
      ctx.resume?.().then(() => {
        if (pendingDrone && !settled && !intro && !muted) intro = cues.drone(3);
        pendingDrone = false;
      });
    }
    if (settled) api.settle();
    if (typingWanted) api.startTyping();
  }

  // ---- utilidades de síntesis ------------------------------------------------------------

  const now = () => ctx.currentTime;

  function out(node, reverb = 0.2, pan = 0) {
    let last = node;
    if (pan !== 0 && ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      node.connect(panner);
      last = panner;
    }
    last.connect(master);
    if (reverb > 0) {
      const wet = ctx.createGain();
      wet.gain.value = reverb;
      last.connect(wet);
      wet.connect(send);
    }
  }

  function envelope(param, start, attack, peak, decay) {
    param.setValueAtTime(SILENT, start);
    param.exponentialRampToValueAtTime(peak, start + attack);
    param.exponentialRampToValueAtTime(SILENT, start + attack + decay);
  }

  function tone({ type = "sine", from, to = from, start = 0, attack = 0.005, decay = 0.2, gain = 0.1, reverb = 0.2, detune = 0, destination = null }) {
    const t = now() + start;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.detune.value = detune;
    osc.frequency.setValueAtTime(from, t);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
    envelope(amp.gain, t, attack, gain, decay);
    osc.connect(amp);
    if (destination) amp.connect(destination);
    else out(amp, reverb);
    osc.start(t);
    osc.stop(t + attack + decay + 0.05);
  }

  function burst({ type = "bandpass", from, to = from, q = 1, start = 0, attack = 0.002, decay = 0.1, gain = 0.1, reverb = 0.2, pan = 0 }) {
    const t = now() + start;
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const amp = ctx.createGain();
    source.buffer = noise;
    source.loop = true;
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t);
    if (to !== from) filter.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
    envelope(amp.gain, t, attack, gain, decay);
    source.connect(filter);
    filter.connect(amp);
    out(amp, reverb, pan);
    source.start(t, Math.random());
    source.stop(t + attack + decay + 0.05);
  }

  // Voz continua que se puede apagar con fundido (drone, zumbido, sala).
  function hold(build, fadeIn = 1) {
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(SILENT, now());
    amp.gain.exponentialRampToValueAtTime(1, now() + fadeIn);
    const stops = build(amp);
    out(amp, 0.25);
    const voice = { amp, stops };
    sustained.add(voice);
    return voice;
  }

  function release(voice, seconds = 1) {
    if (!sustained.delete(voice)) return;
    const t = now();
    voice.amp.gain.cancelScheduledValues(t);
    voice.amp.gain.setValueAtTime(Math.max(voice.amp.gain.value, SILENT), t);
    voice.amp.gain.exponentialRampToValueAtTime(SILENT, t + seconds);
    voice.stops.forEach((stop) => stop(t + seconds + 0.1));
  }

  function oscillators(destination, list) {
    return list.map(({ type, freq, gain, detune = 0 }) => {
      const osc = ctx.createOscillator();
      const level = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = detune;
      level.gain.value = gain;
      osc.connect(level);
      level.connect(destination);
      osc.start();
      return (time) => osc.stop(time);
    });
  }

  // ---- cues ------------------------------------------------------------------------------

  const cues = {
    // Pad grave que sube durante el ensamblaje.
    drone(fade = 6) {
      return hold((amp) => {
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(160, now());
        filter.frequency.exponentialRampToValueAtTime(700, now() + 7);
        filter.connect(amp);
        amp.gain.cancelScheduledValues(now());
        amp.gain.setValueAtTime(SILENT, now());
        amp.gain.exponentialRampToValueAtTime(0.16, now() + fade);
        return oscillators(filter, [
          { type: "sawtooth", freq: 55, gain: 0.5 },
          { type: "sawtooth", freq: 55, gain: 0.4, detune: 9 },
          { type: "sine", freq: 82.4, gain: 0.5 },
          { type: "sine", freq: 110, gain: 0.3 },
        ]);
      }, fade);
    },

    // Impacto pesado de un grupo grande de piezas: golpe grave, crujido filtrado y un resonar
    // metálico corto (parciales inarmónicos graves, no una campanilla).
    clank(strength = 1) {
      const base = 300 + Math.random() * 80;
      tone({ from: 120, to: 42, attack: 0.003, decay: 0.38, gain: 0.55 * strength, reverb: 0.15 });
      burst({ type: "lowpass", from: 3200, to: 380, q: 0.8, decay: 0.2, gain: 0.32 * strength, reverb: 0.3 });
      [[1, 0.5, 0.05], [2.32, 0.35, 0.03], [3.87, 0.22, 0.018]].forEach(([ratio, decay, gain]) => {
        tone({ type: "triangle", from: base * ratio, decay, gain: gain * strength, reverb: 0.35 });
      });
    },

    // Encaje de una pieza: clic mecánico seco, sin tono agudo.
    tick(strength = 1) {
      const pan = Math.random() * 1.2 - 0.6;
      burst({ from: 1700 + Math.random() * 900, q: 2.2, decay: 0.03, gain: 0.13 * strength, reverb: 0.12, pan });
      tone({ type: "triangle", from: 240 + Math.random() * 80, to: 160, decay: 0.05, gain: 0.04 * strength, reverb: 0.1 });
    },

    // Pasada rápida de cámara.
    whoosh(duration = 1.6, up = true) {
      const [from, to] = up ? [260, 3600] : [2800, 240];
      const pan = up ? [-0.8, 0.8] : [0.8, -0.8];
      const t = now();
      const source = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const amp = ctx.createGain();
      const panner = ctx.createStereoPanner?.();
      source.buffer = noise;
      source.loop = true;
      filter.type = "bandpass";
      filter.Q.value = 1.4;
      filter.frequency.setValueAtTime(from, t);
      filter.frequency.exponentialRampToValueAtTime(to, t + duration);
      envelope(amp.gain, t, duration * 0.5, 0.7, duration * 0.5);
      source.connect(filter);
      filter.connect(amp);
      if (panner) {
        panner.pan.setValueAtTime(pan[0], t);
        panner.pan.linearRampToValueAtTime(pan[1], t + duration);
        amp.connect(panner);
        out(panner, 0.25);
      } else out(amp, 0.25);
      source.start(t, Math.random());
      source.stop(t + duration + 0.1);
    },

    // Subida de tensión antes del impacto.
    riser(duration = 2.4) {
      const t = now();
      const source = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const amp = ctx.createGain();
      source.buffer = noise;
      source.loop = true;
      filter.type = "bandpass";
      filter.Q.value = 1.6;
      filter.frequency.setValueAtTime(150, t);
      filter.frequency.exponentialRampToValueAtTime(6000, t + duration);
      amp.gain.setValueAtTime(SILENT, t);
      amp.gain.exponentialRampToValueAtTime(0.28, t + duration);
      amp.gain.linearRampToValueAtTime(0, t + duration + 0.04);
      source.connect(filter);
      filter.connect(amp);
      out(amp, 0.3);
      source.start(t, Math.random());
      source.stop(t + duration + 0.1);
      const tail = duration + 0.04;
      // Tono grave que sube una octava, en quintas: tensión sin sonar a sirena.
      [[55, 0.07], [82.4, 0.05]].forEach(([freq, gain]) => {
        const osc = ctx.createOscillator();
        const level = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 2, t + duration);
        level.gain.setValueAtTime(SILENT, t);
        level.gain.exponentialRampToValueAtTime(gain, t + duration);
        level.gain.linearRampToValueAtTime(0, t + tail);
        osc.connect(level);
        out(level, 0.2);
        osc.start(t);
        osc.stop(t + tail + 0.05);
      });
    },

    // El neón se enciende con chisporroteo.
    neon() {
      [[0, 0.05], [0.07, 0.04], [0.14, 0.12], [0.24, 0.05], [0.33, 0.6]].forEach(([start, length], i) => {
        tone({ type: "square", from: 100, start, attack: 0.004, decay: length, gain: i === 4 ? 0.016 : 0.012, reverb: 0.1 });
        burst({ from: 2400, q: 1.5, start, attack: 0.002, decay: length, gain: 0.03, reverb: 0.1 });
      });
    },

    // Los monitores arrancan.
    boot() {
      tone({ from: 90, to: 60, decay: 0.18, gain: 0.16, reverb: 0.2 });
      tone({ from: note(72), start: 0.04, attack: 0.02, decay: 0.35, gain: 0.04, reverb: 0.4 });
      tone({ from: note(79), start: 0.16, attack: 0.02, decay: 0.45, gain: 0.035, reverb: 0.4 });
    },

    // Entrada y salida de la cámara lenta.
    warp(down = true) {
      if (down) {
        tone({ from: 220, to: 55, decay: 0.7, gain: 0.3, reverb: 0.4 });
        burst({ type: "lowpass", from: 2400, to: 160, decay: 0.7, gain: 0.3, reverb: 0.4 });
      } else {
        tone({ from: 55, to: 330, decay: 0.9, gain: 0.24, reverb: 0.4 });
        burst({ type: "lowpass", from: 160, to: 3000, decay: 0.9, gain: 0.22, reverb: 0.4 });
      }
    },

    // El golpe de bronces grave del encendido principal.
    braam() {
      const t = now();
      const filter = ctx.createBiquadFilter();
      const amp = ctx.createGain();
      filter.type = "lowpass";
      filter.Q.value = 4;
      filter.frequency.setValueAtTime(180, t);
      filter.frequency.exponentialRampToValueAtTime(1700, t + 0.3);
      filter.frequency.exponentialRampToValueAtTime(260, t + 2.8);
      envelope(amp.gain, t, 0.04, 0.5, 3.4);
      filter.connect(amp);
      out(amp, 0.5);
      const stops = oscillators(filter, [
        { type: "sawtooth", freq: 49, gain: 0.5 },
        { type: "sawtooth", freq: 49, gain: 0.4, detune: 14 },
        { type: "sawtooth", freq: 73.4, gain: 0.35 },
        { type: "sawtooth", freq: 98, gain: 0.3, detune: -10 },
      ]);
      stops.forEach((stop) => stop(t + 3.6));
      tone({ from: 70, to: 32, attack: 0.01, decay: 2.2, gain: 0.55, reverb: 0.2 });
      burst({ type: "lowpass", from: 900, to: 120, attack: 0.005, decay: 0.7, gain: 0.4, reverb: 0.5 });
    },

    // Acorde cálido cuando la cámara se retira al plano final.
    swell() {
      [50, 57, 62, 66].forEach((midi, i) => {
        tone({ from: note(midi), start: i * 0.08, attack: 1.8, decay: 3.6, gain: 0.05, reverb: 0.55, detune: i % 2 ? 6 : -6 });
      });
    },
  };

  let intro = null;
  let room = null;

  const api = {
    enable,
    get enabled() {
      return ctx !== null && !muted;
    },
    get active() {
      return ctx !== null;
    },
    get muted() {
      return muted;
    },
    setMuted(value) {
      muted = value;
      if (master) master.gain.setTargetAtTime(value ? 0 : 0.85, ctx.currentTime, 0.05);
    },

    // Dispara un sonido (no hace nada si el audio no está activado).
    cue(name, ...args) {
      if (!ctx || ctx.state === "closed" || !cues[name]) return;
      // Audio aún bloqueado por el navegador: se descarta en vez de acumularse.
      if (!context && ctx.state !== "running") {
        if (name === "drone") pendingDrone = true;
        return;
      }
      if (name === "drone") {
        if (intro) release(intro, 0.3);
        intro = cues.drone();
        return;
      }
      cues[name](...args);
    },

    // Corta de golpe lo que esté sonando (al saltar la intro) y vuelve a subir el volumen.
    hush() {
      if (!master) return;
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(0, t, 0.025);
      master.gain.setTargetAtTime(muted ? 0 : 0.85, t + 0.45, 0.05);
    },

    // Fin de la intro: se apaga el drone y queda un zumbido eléctrico muy suave.
    settle() {
      settled = true;
      pendingDrone = false;
      if (!ctx) return;
      if (intro) release(intro, 1.6);
      intro = null;
      if (!room) {
        room = hold((amp) => {
          amp.gain.cancelScheduledValues(now());
          amp.gain.setValueAtTime(SILENT, now());
          amp.gain.exponentialRampToValueAtTime(0.035, now() + 2);
          const filter = ctx.createBiquadFilter();
          filter.type = "lowpass";
          filter.frequency.value = 320;
          filter.connect(amp);
          return oscillators(filter, [
            { type: "sine", freq: 50, gain: 0.6 },
            { type: "sine", freq: 100, gain: 0.5 },
            { type: "sawtooth", freq: 150, gain: 0.08 },
          ]);
        }, 2);
      }
    },

    // Las teclas se habilitan solo mientras la pose sigue sobre el teclado.
    setTyping(wanted) {
      if (wanted === typingWanted) return;
      if (wanted) api.startTyping();
      else {
        typingWanted = false;
        window.clearInterval(typingTimer);
        typingTimer = null;
      }
    },

    // Teclas del personaje.
    startTyping() {
      typingWanted = true;
      if (!ctx || typingTimer) return;
      typingTimer = window.setInterval(() => {
        if (!typingWanted || document.hidden || ctx.state !== "running" || Math.random() > 0.65) return;
        const strength = 0.5 + Math.random() * 0.5;
        burst({ type: "highpass", from: 2200 + Math.random() * 1600, decay: 0.022, gain: 0.035 * strength, reverb: 0.12, pan: Math.random() * 0.6 - 0.3 });
        tone({ from: 170 + Math.random() * 60, decay: 0.04, gain: 0.025 * strength, reverb: 0.1 });
      }, 105);
    },

    // Apaga todo lo que suena de forma continua (reinicio de la intro o salida).
    stopAll() {
      typingWanted = false;
      settled = false;
      pendingDrone = false;
      window.clearInterval(typingTimer);
      typingTimer = null;
      if (intro) release(intro, 0.4);
      if (room) release(room, 0.6);
      intro = null;
      room = null;
    },
  };
  return api;
}

