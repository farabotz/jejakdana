// Lanskap suara beranda, disintesis dengan Web Audio (tanpa file audio, tanpa lisensi pihak ketiga).
// Hidup secara default selama adegan 3D terlihat, lalu memudar dan berhenti saat pengunjung masuk ke bagian teks.
// Catatan browser: Chrome, Safari, dan Firefox menahan suara sampai ada interaksi pertama (klik, ketuk, atau tombol
// keyboard). Scroll dengan roda mouse tidak dihitung. Karena itu konteks audio dicoba dihidupkan saat halaman dibuka,
// dan dicoba lagi pada interaksi pertama di mana pun di halaman.
// Lapisan mengikuti zona yang sedang dilihat kamera:
//   api: gemeretak + deru     gempa: gemuruh rendah + runtuhan     longsor: gemuruh tanah + hujan + benturan batu
//   laut: debur ombak + deru dan deburan tsunami     posko: angin pelan + nada lembut     petir: guntur.

export function createSoundscape() {
  let ctx = null;
  let master = null;
  let level = 0; // seberapa banyak adegan terlihat (0..1)
  let muted = false;
  let paused = false;
  let unlocked = false; // sudah pernah berjalan (izin browser didapat)
  const L = {};
  let crackleTimer = 0;
  let knockTimer = 0;
  const mix = { fire: 0, quake: 0, slide: 0, ocean: 0, calm: 0 };

  const noiseBuffer = (seconds, brown) => {
    const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else d[i] = w;
    }
    return b;
  };
  const loop = (buf) => {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.start();
    return s;
  };
  const filter = (type, freq, q = 0.7) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  };
  const gain = (v = 0) => {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  };
  const ramp = (param, v, time = 0.25) => param.setTargetAtTime(v, ctx.currentTime, time);
  const burst = (buf, { type = "lowpass", freq = 400, q = 0.7, peak = 0.5, attack = 0.01, decay = 1, offset = 0 } = {}) => {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    const g = gain(0);
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    s.connect(filter(type, freq, q)).connect(g).connect(master);
    s.start(t, offset, attack + decay + 0.1);
  };

  let built = false;
  function create() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error("Web Audio tidak didukung");
    ctx = new AC();
    // Rangkaian suara baru dibangun setelah browser mengizinkan, agar tidak memicu peringatan berulang.
    const onState = () => {
      if (ctx.state !== "running") return;
      unlocked = true;
      if (!built) build();
      applyMaster();
    };
    ctx.addEventListener("statechange", onState);
    onState();
  }

  function build() {
    built = true;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    master = gain(0);
    master.connect(comp).connect(ctx.destination);
    L.white = noiseBuffer(2, false);
    L.brown = noiseBuffer(4, true);
    L.long = noiseBuffer(5, true);

    L.fireRoar = gain(0);
    loop(L.brown).connect(filter("lowpass", 260)).connect(L.fireRoar).connect(master);
    L.crackBus = gain(1);
    L.crackBus.connect(filter("highpass", 1400)).connect(master);

    L.quake = gain(0);
    loop(L.brown).connect(filter("lowpass", 95, 1.2)).connect(L.quake).connect(master);
    const sub = ctx.createOscillator();
    sub.frequency.value = 34;
    sub.connect(gain(0.5)).connect(L.quake);
    sub.start();

    L.slide = gain(0);
    loop(L.brown).connect(filter("bandpass", 320, 0.6)).connect(L.slide).connect(master);
    L.rain = gain(0);
    loop(L.white).connect(filter("highpass", 2500, 0.3)).connect(filter("lowpass", 9000)).connect(L.rain).connect(master);
    L.knockBus = gain(1);
    L.knockBus.connect(master);

    L.ocean = gain(0);
    const oceanF = filter("lowpass", 700, 0.5);
    loop(L.white).connect(oceanF).connect(L.ocean).connect(master);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.11;
    lfo.connect(gain(450)).connect(oceanF.frequency);
    lfo.start();
    L.surge = gain(0);
    loop(L.brown).connect(filter("lowpass", 220, 0.8)).connect(L.surge).connect(master);

    L.calm = gain(0);
    loop(L.white).connect(filter("bandpass", 520, 0.4)).connect(gain(0.25)).connect(L.calm).connect(master);
    for (const f of [196, 293.66]) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      o.connect(gain(0.05)).connect(L.calm);
      o.start();
    }
    crackle();
    knock();
  }

  function crackle() {
    if (ctx && ctx.state === "running" && mix.fire > 0.02 && level > 0.05) {
      const n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const s = ctx.createBufferSource();
        s.buffer = L.white;
        const g = gain(0);
        const t = ctx.currentTime + Math.random() * 0.08;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime((0.15 + Math.random() * 0.5) * mix.fire, t + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.02 + Math.random() * 0.05);
        s.connect(g).connect(L.crackBus);
        s.start(t, Math.random() * 1.5, 0.1);
      }
    }
    crackleTimer = setTimeout(crackle, 40 + Math.random() * 140);
  }

  function knock() {
    if (ctx && ctx.state === "running" && mix.slide > 0.05 && level > 0.05) {
      const o = ctx.createOscillator();
      o.type = "triangle";
      const t = ctx.currentTime;
      const f = 90 + Math.random() * 140;
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.45, t + 0.18);
      const g = gain(0);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.5 * mix.slide * L.slideBoost, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g).connect(L.knockBus);
      o.start(t);
      o.stop(t + 0.25);
    }
    knockTimer = setTimeout(knock, (120 + Math.random() * 420) / (L.slideBoost || 1));
  }
  L.slideBoost = 1;

  const applyMaster = () => {
    if (!ctx || !built) return;
    ramp(master.gain, muted || paused ? 0 : 0.85 * level, 0.35);
  };

  return {
    get running() {
      return !!ctx && ctx.state === "running";
    },
    get muted() {
      return muted;
    },
    // Dicoba saat halaman dibuka dan pada interaksi pertama. Mengembalikan true bila suara sudah berjalan.
    start() {
      try {
        if (!ctx) create();
      } catch {
        return false;
      }
      if (ctx.state !== "running" && !paused) ctx.resume().catch(() => {});
      applyMaster();
      return ctx.state === "running";
    },
    onState(fn) {
      if (ctx) ctx.addEventListener("statechange", fn);
    },
    setLevel(v) {
      level = Math.max(0, Math.min(1, v));
      applyMaster();
    },
    toggleMute() {
      muted = !muted;
      applyMaster();
      return muted;
    },
    pause() {
      paused = true;
      if (!ctx || !unlocked) return;
      applyMaster();
      clearTimeout(L.suspendT);
      L.suspendT = setTimeout(() => paused && ctx.suspend(), 600);
    },
    resume() {
      paused = false;
      if (!ctx) return;
      clearTimeout(L.suspendT);
      if (unlocked) ctx.resume().catch(() => {});
      applyMaster();
    },
    // Tiap frame: bobot zona 0..1 dan kekuatan peristiwa 0..1
    update(m, ev) {
      Object.assign(mix, m);
      if (!built || ctx.state !== "running") return;
      L.slideBoost = 1 + 2 * ev.slide;
      ramp(L.fireRoar.gain, 0.55 * m.fire);
      ramp(L.quake.gain, (0.12 + 1.6 * ev.quake) * m.quake, 0.08);
      ramp(L.slide.gain, (0.35 + 0.9 * ev.slide) * m.slide);
      ramp(L.rain.gain, 0.12 * m.slide + 0.03 * m.quake);
      ramp(L.ocean.gain, 0.32 * m.ocean);
      ramp(L.surge.gain, 1.3 * ev.surge * m.ocean, 0.15);
      ramp(L.calm.gain, 0.5 * m.calm, 0.5);
    },
    thunder(weight = 1) {
      if (!built || ctx.state !== "running" || weight < 0.05) return;
      burst(L.white, { type: "highpass", freq: 1800, peak: 0.25 * weight, attack: 0.005, decay: 0.25 });
      setTimeout(() => burst(L.long, { type: "lowpass", freq: 180, q: 0.5, peak: 1.4 * weight, attack: 0.08, decay: 3.2, offset: Math.random() * 1.5 }), 450);
    },
    splash(weight = 1) {
      if (!built || ctx.state !== "running" || weight < 0.05) return;
      burst(L.white, { type: "bandpass", freq: 900, q: 0.4, peak: 0.9 * weight, attack: 0.03, decay: 1.6 });
      burst(L.long, { type: "lowpass", freq: 140, peak: 1.2 * weight, attack: 0.05, decay: 2.4 });
    },
    crash(weight = 1) {
      if (!built || ctx.state !== "running" || weight < 0.05) return;
      burst(L.long, { type: "lowpass", freq: 260, peak: 1.0 * weight, attack: 0.02, decay: 1.8 });
      burst(L.white, { type: "bandpass", freq: 1400, q: 0.8, peak: 0.25 * weight, attack: 0.01, decay: 0.7 });
    },
    chime(step = 0) {
      if (!built || ctx.state !== "running") return;
      const t = ctx.currentTime;
      const base = [523.25, 587.33, 659.25, 783.99, 880][step % 5];
      for (const [f, v] of [
        [base, 0.14],
        [base * 2, 0.045],
      ]) {
        const o = ctx.createOscillator();
        o.frequency.value = f;
        const g = gain(0);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(v, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
        o.connect(g).connect(master);
        o.start(t);
        o.stop(t + 1.3);
      }
    },
    dispose() {
      clearTimeout(crackleTimer);
      clearTimeout(knockTimer);
      if (ctx) ctx.close();
    },
  };
}
