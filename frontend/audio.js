// Lanskap suara beranda, disintesis dengan Web Audio (tanpa file audio, tanpa lisensi pihak ketiga).
// Mati secara default. Baru dibuat setelah pengguna menekan tombol suara, karena browser melarang autoplay
// dan suara tanpa izin mengganggu. Tiap lapisan mengikuti zona bencana yang sedang dilihat kamera:
//   api: gemeretak + deru rendah     gempa: gemuruh frekuensi rendah saat guncangan
//   longsor: gemuruh tanah + benturan batu    laut: debur ombak, deru besar saat tsunami datang
//   posko: angin pelan + nada lembut. Denting pendek menandai tiap titik pencatatan yang menyala.

export function createSoundscape() {
  let ctx = null;
  let master = null;
  let enabled = false;
  const L = {};
  let crackleTimer = 0;
  let knockTimer = 0;
  const mix = { fire: 0, quake: 0, slide: 0, ocean: 0, calm: 0 };

  const noiseBuffer = (c, seconds = 2, brown = false) => {
    const b = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate);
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
  const loopNoise = (buf) => {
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

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 4;
    master = gain(0);
    master.connect(comp).connect(ctx.destination);
    const white = noiseBuffer(ctx, 2, false);
    const brown = noiseBuffer(ctx, 4, true);

    // api: deru rendah + gemeretak (letupan pendek terjadwal)
    L.fireRoar = gain(0);
    loopNoise(brown).connect(filter("lowpass", 260)).connect(L.fireRoar).connect(master);
    L.fireCrackBus = gain(0);
    L.fireCrackBus.connect(filter("highpass", 1400)).connect(master);
    L.white = white;

    // gempa: gemuruh sangat rendah, dinaikkan per guncangan
    L.quake = gain(0);
    const qn = loopNoise(brown);
    qn.connect(filter("lowpass", 95, 1.2)).connect(L.quake).connect(master);
    const sub = ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.value = 34;
    const subG = gain(0.5);
    sub.connect(subG).connect(L.quake);
    sub.start();

    // longsor: gemuruh tanah menengah + benturan batu
    L.slide = gain(0);
    loopNoise(brown).connect(filter("bandpass", 320, 0.6)).connect(L.slide).connect(master);
    L.knockBus = gain(0);
    L.knockBus.connect(master);

    // laut: debur ombak (filter bergerak pelan) + deru tsunami
    L.ocean = gain(0);
    const oceanF = filter("lowpass", 700, 0.5);
    loopNoise(white).connect(oceanF).connect(L.ocean).connect(master);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoAmp = gain(450);
    lfo.connect(lfoAmp).connect(oceanF.frequency);
    lfo.start();
    L.surge = gain(0);
    loopNoise(brown).connect(filter("lowpass", 220, 0.8)).connect(L.surge).connect(master);

    // posko: angin pelan + dua nada lembut
    L.calm = gain(0);
    loopNoise(white).connect(filter("bandpass", 520, 0.4)).connect(gain(0.25)).connect(L.calm).connect(master);
    for (const f of [196, 293.66]) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = f;
      const g = gain(0.05);
      o.connect(g).connect(L.calm);
      o.start();
    }
  }

  function crackle() {
    if (!ctx || !enabled) return;
    const amt = mix.fire;
    if (amt > 0.02) {
      const n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const s = ctx.createBufferSource();
        s.buffer = L.white;
        const g = gain(0);
        const t = ctx.currentTime + Math.random() * 0.08;
        const peak = (0.15 + Math.random() * 0.5) * amt;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(peak, t + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.02 + Math.random() * 0.05);
        s.connect(g).connect(L.fireCrackBus);
        s.start(t, Math.random() * 1.5, 0.1);
      }
    }
    crackleTimer = setTimeout(crackle, 40 + Math.random() * 140);
  }

  function knock() {
    if (!ctx || !enabled) return;
    const amt = mix.slide;
    if (amt > 0.05) {
      const o = ctx.createOscillator();
      o.type = "triangle";
      const t = ctx.currentTime;
      const f = 90 + Math.random() * 140;
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.45, t + 0.18);
      const g = gain(0);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.5 * amt, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g).connect(L.knockBus);
      o.start(t);
      o.stop(t + 0.25);
    }
    knockTimer = setTimeout(knock, 120 + Math.random() * 420);
  }

  const ramp = (param, v, time = 0.25) => param.setTargetAtTime(v, ctx.currentTime, time);

  return {
    get enabled() {
      return enabled;
    },
    async setEnabled(on) {
      if (on && !ctx) build();
      if (!ctx) return;
      enabled = on;
      if (on) {
        await ctx.resume();
        ramp(master.gain, 0.8, 0.6);
        L.fireCrackBus.gain.value = 1;
        L.knockBus.gain.value = 1;
        clearTimeout(crackleTimer);
        clearTimeout(knockTimer);
        crackle();
        knock();
      } else {
        ramp(master.gain, 0, 0.2);
        clearTimeout(crackleTimer);
        clearTimeout(knockTimer);
        setTimeout(() => !enabled && ctx.suspend(), 500);
      }
    },
    // Dipanggil tiap frame dari adegan: m = bobot zona 0..1, quake/surge = kekuatan peristiwa 0..1
    update(m, quake, surge) {
      Object.assign(mix, m);
      if (!ctx || !enabled) return;
      ramp(L.fireRoar.gain, 0.55 * m.fire);
      ramp(L.quake.gain, (0.12 + 1.6 * quake) * m.quake, 0.08);
      ramp(L.slide.gain, 0.55 * m.slide);
      ramp(L.ocean.gain, 0.32 * m.ocean);
      ramp(L.surge.gain, 1.3 * surge * m.ocean, 0.15);
      ramp(L.calm.gain, 0.5 * m.calm, 0.5);
    },
    chime(step = 0) {
      if (!ctx || !enabled) return;
      const t = ctx.currentTime;
      const base = [523.25, 587.33, 659.25, 783.99, 880][step % 5];
      for (const [f, v] of [
        [base, 0.16],
        [base * 2, 0.05],
      ]) {
        const o = ctx.createOscillator();
        o.type = "sine";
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
    pause() {
      if (ctx && enabled) ctx.suspend();
    },
    resume() {
      if (ctx && enabled) ctx.resume();
    },
  };
}
