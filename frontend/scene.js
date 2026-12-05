// Adegan 3D beranda: satu pulau, banyak bencana, satu jejak dana.
// Barat ke timur: karhutla, kota yang diguncang gempa, bukit yang longsor, teluk yang diterjang tsunami lalu banjir,
// dan posko penyaluran di dataran tinggi. Gunung api erupsi di latar utara. Garis jejak oranye menghubungkan semuanya:
// itu alur dana (masuk, tersimpan, keluar, diterima, diperiksa). Kamera menyusurinya mengikuti scroll.
//
// Alasan tertulis:
// - Tiap zona punya gerak yang menceritakan bencananya (api berkobar, bangunan berguncang, batu meluncur, gelombang datang).
//   Jejak oranye satu-satunya garis bersih di adegan, jadi mata mengikutinya.
// - Semua geometri dibuat dari kode, tanpa aset unduhan. three.js di-host sendiri.
// - Gerak berhenti bila tab tersembunyi, adegan keluar layar, atau pengguna meminta gerak dikurangi.
// - Suara mati secara default dan baru menyala lewat tombol (audio.js).
import * as THREE from "three";
import { createSoundscape } from "./audio.js";

const root = document.documentElement;
const story = document.querySelector(".lp-story");
const stage = document.querySelector(".lp-stage");
const canvas = document.querySelector("#scene");
const beats = [...document.querySelectorAll("[data-beat]")];
const dots = [...document.querySelectorAll(".lp-progress span")];
const zoneName = document.querySelector(".lp-zone-name");
const zoneNote = document.querySelector(".lp-zone-note");
const soundBtn = document.querySelector(".lp-sound");

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = matchMedia("(max-width: 760px)").matches;

const ZONES = [
  { name: "Satu jejak, banyak bencana", note: "Karhutla, gempa bumi, tanah longsor, tsunami, banjir, dan erupsi gunung api." },
  { name: "Karhutla", note: "Hutan dan lahan gambut terbakar, asap menyebar ke desa." },
  { name: "Gempa bumi", note: "Tanah retak dan bangunan runtuh. Warga mengungsi ke tenda." },
  { name: "Tanah longsor", note: "Lereng runtuh dan menimbun jalan serta rumah di bawahnya." },
  { name: "Tsunami dan banjir", note: "Gelombang menerjang teluk lalu merendam permukiman pesisir." },
  { name: "Posko penyaluran", note: "Bantuan sampai di dataran tinggi. Penerima mengonfirmasi dari wallet-nya." },
];

if (story && stage && canvas) boot();

function boot() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  } catch {
    root.classList.add("no-webgl");
    return;
  }
  const scrolly = !reduced;
  root.classList.add(scrolly ? "is-scrolly" : "is-static");
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.25 : 1.6));
  renderer.setClearColor(0x0b0c0a, 1);

  const FOG = new THREE.Color(0x1f1610);
  const FOG_D = small ? 0.0056 : 0.0046;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(FOG, FOG_D);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 1000);

  // ---------- utilitas ----------
  let seed = 20260612;
  const rnd = () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const gs = (v, c, w) => Math.exp(-(((v - c) / w) ** 2));
  const C = (h) => new THREE.Color(h);
  const tmp = new THREE.Color();
  const m4 = new THREE.Matrix4();
  const q4 = new THREE.Quaternion();
  const eul = new THREE.Euler();
  const v3 = new THREE.Vector3();
  const sc = new THREE.Vector3();

  const glowTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.35, "rgba(255,255,255,0.35)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();

  // ---------- tata letak pulau ----------
  const FIRE = new THREE.Vector3(-104, 0, 2);
  const TOWN = new THREE.Vector3(-47, 0, 2);
  const HILL = new THREE.Vector3(8, 0, -14);
  const BAY = new THREE.Vector3(62, 0, 18);
  const POSKO = new THREE.Vector3(114, 0, -2);
  const VOLC = new THREE.Vector3(-15, 0, -100);
  const SLIDE_A = new THREE.Vector2(8, -21);
  const SLIDE_B = new THREE.Vector2(5, 19);

  const coastZ = (x) => 34 - 22 * gs(x, 62, 16);
  const townMask = (x, z) => gs(x, -47, 15) * gs(z, 2, 15);
  const fireMask = (x) => smooth(-72, -88, x);
  const slideInfo = (x, z) => {
    const ax = SLIDE_B.x - SLIDE_A.x;
    const az = SLIDE_B.y - SLIDE_A.y;
    const len2 = ax * ax + az * az;
    const s = Math.min(1, Math.max(0, ((x - SLIDE_A.x) * ax + (z - SLIDE_A.y) * az) / len2));
    const px = SLIDE_A.x + ax * s - x;
    const pz = SLIDE_A.y + az * s - z;
    return { s, d: Math.sqrt(px * px + pz * pz) };
  };
  const mudMask = (x, z) => {
    const { s, d } = slideInfo(x, z);
    const w = 2.4 + 3.2 * s;
    return smooth(w, w * 0.35, d) * smooth(0, 0.04, s) * smooth(1.05, 0.9, s);
  };

  const heightAt = (x, z) => {
    let hills = 2.4 * Math.sin(x * 0.07 + 1.3) * Math.cos(z * 0.09) + 1.3 * Math.sin(x * 0.19 + z * 0.13) + 0.6 * Math.sin(x * 0.41 - z * 0.37);
    hills *= 1 - 0.85 * townMask(x, z) - 0.6 * gs(x, 62, 22);
    let h = 2.2 + hills;
    h += 22 * Math.exp(-(((x - 8) / 15) ** 2 + ((z + 14) / 11) ** 2));
    h -= 2.2 * mudMask(x, z); // bekas longsoran sedikit cekung
    h += 5.5 * smooth(90, 102, x);
    h += 16 * smooth(-45, -80, z) * (0.6 + 0.4 * Math.sin(x * 0.05));
    const dv = Math.hypot(x - VOLC.x, z - VOLC.z);
    h += Math.max(0, 52 - dv * 1.25);
    if (dv < 7) h -= (7 - dv) * 2.2;
    const land = smooth(coastZ(x) + 7, coastZ(x) - 5, z);
    return h * land - 7 * (1 - land);
  };

  // ---------- medan ----------
  const W = 300;
  const D = 230;
  const SX = small ? 150 : 230;
  const SZ = Math.round((SX * D) / W);
  const geo = new THREE.PlaneGeometry(W, D, SX, SZ);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -25);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const P = {
    gA: C(0x2a5a38), gB: C(0x40784a), char: C(0x1a1511), char2: C(0x2d2017), ember: C(0xff5a26), sand: C(0xb39868),
    sea: C(0x0f2328), dust: C(0x76695a), mud: C(0x6a4628), rock: C(0x3b3531), lava: C(0xe0440f), plateau: C(0x4f8250),
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = heightAt(x, z);
    pos.setY(i, y);
    const n = 0.5 + 0.5 * Math.sin(x * 0.9 + Math.sin(z * 0.7) * 2.0) * Math.sin(z * 0.8 + Math.sin(x * 0.5) * 2.0);
    const c = tmp.copy(P.gA).lerp(P.gB, 0.5 + 0.5 * Math.sin(x * 0.31 + z * 0.27));
    c.lerp(P.plateau, smooth(92, 104, x) * 0.6);
    c.lerp(P.rock, smooth(-50, -85, z) * 0.55);
    const b = fireMask(x);
    c.lerp(P.char.clone().lerp(P.char2, n), b);
    c.lerp(P.ember, smooth(0.88, 0.99, n) * b * 0.95);
    c.lerp(P.dust, townMask(x, z) * 0.85);
    c.lerp(P.mud, mudMask(x, z));
    const dv = Math.hypot(x - VOLC.x, z - VOLC.z);
    c.lerp(P.rock, smooth(36, 20, dv));
    if (dv < 32) {
      const ang = Math.atan2(z - VOLC.z, x - VOLC.x);
      const stripe = smooth(0.84, 0.97, 0.5 + 0.5 * Math.sin(ang * 7 + dv * 0.18)) * smooth(30, 8, dv);
      c.lerp(P.lava, Math.max(stripe * 0.9, smooth(8, 4, dv)));
    }
    c.lerp(P.sand, smooth(1.9, 0.3, y) * (1 - b));
    c.lerp(P.sea, smooth(0, -2.5, y));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));

  // ---------- cahaya ----------
  const ambient = new THREE.AmbientLight(0x8a6a5c, 1.45);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xff9a60, 1.4);
  sun.position.set(-80, 60, 40);
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0x5a6c8a, 0x20140c, 0.9));

  // ---------- langit ----------
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(600, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uFire: { value: new THREE.Vector3(-1, 0.05, 0.05).normalize() },
        uLava: { value: new THREE.Vector3(-0.15, 0.12, -1).normalize() },
        uDawn: { value: 0 },
      },
      vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `varying vec3 vDir; uniform vec3 uFire; uniform vec3 uLava; uniform float uDawn;
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 c = mix(vec3(0.20, 0.09, 0.05), vec3(0.025, 0.03, 0.04), pow(h, 0.45));
          float f = max(dot(d, uFire), 0.0);
          c += vec3(1.0, 0.30, 0.08) * (pow(f, 12.0) * 0.8 + pow(f, 3.0) * 0.14) * (1.0 - h * 0.85);
          float l = max(dot(d, uLava), 0.0);
          c += vec3(1.0, 0.22, 0.05) * pow(l, 30.0) * 0.6;
          float e = max(dot(d, vec3(1.0, 0.05, 0.05)), 0.0);
          c += vec3(1.0, 0.66, 0.34) * (pow(e, 10.0) * 0.8 + pow(e, 2.5) * 0.18) * (1.0 - h * 0.8) * uDawn;
          gl_FragColor = vec4(c, 1.0);
        }`,
    })
  );
  scene.add(sky);

  // ---------- laut dan tsunami (gelombang dihitung di GPU) ----------
  const waterU = {
    uTime: { value: 0 },
    uWaveZ: { value: 160 },
    uWaveAmp: { value: 0 },
    uFogColor: { value: FOG },
    uFogD: { value: FOG_D },
  };
  const WAVE_GLSL = `
    uniform float uTime; uniform float uWaveZ; uniform float uWaveAmp;
    float swell(vec2 p){ return 0.28*sin(p.x*0.15+uTime*1.1)+0.2*sin(p.y*0.22-uTime*1.4)+0.1*sin((p.x+p.y)*0.4+uTime*2.0); }
    float tsunami(vec2 p, out float crest){
      float bay = exp(-pow((p.x-62.0)/30.0, 2.0));
      float front = exp(-pow((p.y-uWaveZ)/5.0, 2.0));
      float trail = smoothstep(uWaveZ, uWaveZ+10.0, p.y) * (1.0 - smoothstep(uWaveZ+10.0, uWaveZ+38.0, p.y)) * 0.32;
      crest = front * bay;
      return uWaveAmp * bay * (front + trail);
    }`;
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(700, 420, small ? 140 : 220, small ? 90 : 140).rotateX(-Math.PI / 2).translate(0, 0, 60),
    new THREE.ShaderMaterial({
      uniforms: waterU,
      vertexShader: `${WAVE_GLSL}
        varying vec3 vWorld; varying float vCrest; varying float vFogDepth; varying float vH;
        void main(){
          vec3 p = position;
          float crest;
          float t = tsunami(p.xz, crest);
          p.y += swell(p.xz) + t;
          vCrest = crest * clamp(uWaveAmp / 6.0, 0.0, 1.0);
          vH = t;
          vec4 w = modelMatrix * vec4(p, 1.0);
          vWorld = w.xyz;
          vec4 mv = viewMatrix * w;
          vFogDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 uFogColor; uniform float uFogD;
        varying vec3 vWorld; varying float vCrest; varying float vFogDepth; varying float vH;
        void main(){
          vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
          if (n.y < 0.0) n = -n;
          vec3 v = normalize(cameraPosition - vWorld);
          vec3 c = mix(vec3(0.03, 0.12, 0.16), vec3(0.07, 0.24, 0.27), clamp(vH * 0.12, 0.0, 1.0));
          float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
          c += vec3(0.25, 0.12, 0.07) * fres;
          vec3 r = reflect(-v, n);
          c += vec3(1.0, 0.4, 0.15) * pow(max(dot(r, normalize(vec3(-1.0, 0.25, 0.1))), 0.0), 24.0) * 0.7;
          c = mix(c, vec3(0.92, 0.95, 0.93), smoothstep(0.35, 0.85, vCrest));
          float fog = 1.0 - exp(-uFogD * uFogD * vFogDepth * vFogDepth);
          gl_FragColor = vec4(mix(c, uFogColor, fog), 1.0);
        }`,
    })
  );
  scene.add(water);

  // buih di puncak gelombang
  const foamCount = small ? 500 : 1100;
  const foamGeo = new THREE.BufferGeometry();
  const foamPos = new Float32Array(foamCount * 3);
  const foamSeed = new Float32Array(foamCount);
  for (let i = 0; i < foamCount; i++) {
    foamPos[i * 3] = 30 + rnd() * 64;
    foamPos[i * 3 + 2] = (rnd() - 0.5) * 6;
    foamSeed[i] = rnd();
  }
  foamGeo.setAttribute("position", new THREE.BufferAttribute(foamPos, 3));
  foamGeo.setAttribute("aSeed", new THREE.BufferAttribute(foamSeed, 1));
  const foam = new THREE.Points(
    foamGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...waterU, uPx: { value: renderer.getPixelRatio() } },
      vertexShader: `${WAVE_GLSL} attribute float aSeed; uniform float uPx; varying float vA;
        void main(){
          vec3 p = position;
          p.z += uWaveZ - 1.5;
          float crest;
          float t = tsunami(p.xz, crest);
          p.y = swell(p.xz) + t + 0.4 + fract(aSeed * 7.0 + uTime * 0.8) * 1.8;
          p.x += sin(uTime * 2.0 + aSeed * 40.0) * 0.6;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (2.0 + 3.0 * aSeed) * uPx * (120.0 / -mv.z);
          vA = crest * clamp(uWaveAmp / 5.0, 0.0, 1.0);
        }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(0.95, 0.97, 0.96, smoothstep(0.5, 0.1, d) * vA * 0.9); }`,
    })
  );
  foam.frustumCulled = false;
  scene.add(foam);

  // genangan banjir setelah gelombang pecah di teluk
  const flood = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 34).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0x4a6a6a, transparent: true, opacity: 0, depthWrite: false })
  );
  flood.position.set(62, 0, 4);
  scene.add(flood);

  // rumah pesisir di teluk
  const hutMat = new THREE.MeshLambertMaterial({ color: 0x7a6650, flatShading: true });
  const hutRoof = new THREE.MeshLambertMaterial({ color: 0x3a2a22, flatShading: true });
  for (let i = 0; i < 9; i++) {
    const x = 48 + rnd() * 30;
    const z = -2 + rnd() * 12;
    const y = heightAt(x, z);
    if (y < 0.4) continue;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2, 1.4, 2), hutMat);
    body.position.y = 0.7;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.7, 1.1, 4), hutRoof);
    roof.position.y = 1.95;
    roof.rotation.y = Math.PI / 4;
    g.add(body, roof);
    g.position.set(x, y, z);
    g.rotation.y = rnd() * 3;
    scene.add(g);
  }

  // ---------- jejak dana ----------
  const ctrl = [
    [-130, 8], [-106, -2], [-84, 10], [-60, 22], [-36, 22], [-14, 21], [6, 25], [26, 10], [44, -2], [62, -7], [80, -5], [98, -2], [115, -2],
  ].map(([x, z]) => new THREE.Vector3(x, heightAt(x, z) + 0.6, z));
  const base = new THREE.CatmullRomCurve3(ctrl, false, "centripetal");
  const pts = base.getSpacedPoints(600).map((p) => new THREE.Vector3(p.x, Math.max(heightAt(p.x, p.z), 0.2) + 0.55, p.z));
  const trail = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.2);
  const TUBE_SEG = 600;
  const RADIAL = 5;
  const tubeGeo = new THREE.TubeGeometry(trail, TUBE_SEG, 0.36, RADIAL, false);
  const glowGeo = new THREE.TubeGeometry(trail, TUBE_SEG, 1.25, 6, false);
  scene.add(
    new THREE.Mesh(tubeGeo, new THREE.MeshBasicMaterial({ color: 0xff6a35, toneMapped: false })),
    new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ color: 0xff5a26, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }))
  );
  const setReveal = (f) => {
    const n = Math.floor(Math.min(1, Math.max(0, f)) * TUBE_SEG);
    tubeGeo.setDrawRange(0, n * RADIAL * 6);
    glowGeo.setDrawRange(0, n * 6 * 6);
  };
  const nearestU = (c) => {
    let best = 0;
    let bd = Infinity;
    for (let u = 0; u <= 1; u += 0.002) {
      const p = trail.getPointAt(Math.min(u, 0.9999));
      const d = (p.x - c.x) ** 2 + (p.z - c.z) ** 2;
      if (d < bd) {
        bd = d;
        best = u;
      }
    }
    return best;
  };
  const stops = [nearestU(FIRE), nearestU(TOWN), nearestU(new THREE.Vector3(6, 0, 25)), nearestU(BAY), 0.999];
  const nodes = stops.map((t, i) => {
    const g = new THREE.Group();
    g.position.copy(trail.getPointAt(Math.min(t, 0.999)));
    const cube = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.7, 1.7), new THREE.MeshBasicMaterial({ color: i === 0 ? 0xff5a26 : 0xffffff, toneMapped: false }));
    cube.position.y = 0.5;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.34, 18, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: i === 0 ? 0xff5a26 : 0xffe6c8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    beam.position.y = 9;
    g.add(cube, beam);
    g.scale.setScalar(0.001);
    scene.add(g);
    return { g, cube, beam, t, lit: 0 };
  });
  const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  scene.add(pulse);

  // ---------- pepohonan ----------
  const nearTrail = (x, z) => {
    for (let i = 0; i < pts.length; i += 5) {
      const dx = pts[i].x - x;
      const dz = pts[i].z - z;
      if (dx * dx + dz * dz < 8) return true;
    }
    return false;
  };
  const treeOk = (x, z) => {
    const y = heightAt(x, z);
    if (y < 1.3) return false;
    if (townMask(x, z) > 0.3 || mudMask(x, z) > 0.03) return false;
    if (x > 100 && x < 130 && z > -16 && z < 12) return false;
    if (x > 44 && x < 82 && z > -4 && z < 16) return false;
    if (Math.hypot(x - VOLC.x, z - VOLC.z) < 34) return false;
    return !nearTrail(x, z);
  };
  const live = [];
  const dead = [];
  const target = small ? 1300 : 2600;
  for (let guard = 0; live.length + dead.length < target && guard < target * 8; guard++) {
    const x = -142 + rnd() * 276;
    const z = -72 + rnd() * 110;
    if (!treeOk(x, z)) continue;
    (fireMask(x) >= 0.55 ? dead : live).push([x, z]);
  }
  const coneGeo = new THREE.ConeGeometry(0.85, 3.6, 6).translate(0, 1.9, 0);
  const liveMesh = new THREE.InstancedMesh(coneGeo, new THREE.MeshLambertMaterial({ flatShading: true }), live.length);
  live.forEach(([x, z], i) => {
    const s = 0.55 + rnd() * 0.7;
    eul.set(0, rnd() * 6.28, 0);
    q4.setFromEuler(eul);
    m4.compose(v3.set(x, heightAt(x, z), z), q4, sc.set(s, s * (0.9 + rnd() * 0.6), s));
    liveMesh.setMatrixAt(i, m4);
    tmp.set(0x245a36).lerp(C(0x4a9a58), rnd()).lerp(C(0x1d1712), smooth(-62, -76, x) * 0.7);
    liveMesh.setColorAt(i, tmp);
  });
  scene.add(liveMesh);
  const snagGeo = new THREE.CylinderGeometry(0.09, 0.22, 3.6, 5).translate(0, 1.8, 0);
  const snagMesh = new THREE.InstancedMesh(snagGeo, new THREE.MeshLambertMaterial({ color: 0x120e0b, flatShading: true }), dead.length);
  dead.forEach(([x, z], i) => {
    const s = 0.6 + rnd() * 0.8;
    eul.set((rnd() - 0.5) * 0.18, rnd() * 6.28, (rnd() - 0.5) * 0.18);
    q4.setFromEuler(eul);
    m4.compose(v3.set(x, heightAt(x, z), z), q4, sc.set(s, s * (0.8 + rnd() * 0.9), s));
    snagMesh.setMatrixAt(i, m4);
  });
  scene.add(snagMesh);

  // ---------- karhutla ----------
  const burning = dead.filter(([x]) => x < -86).filter(() => rnd() < (small ? 0.18 : 0.26));
  const flameMesh = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.8, 3.0, 5).translate(0, 1.5, 0),
    new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    burning.length
  );
  const flameInfo = burning.map(([x, z]) => ({ x, z, y: heightAt(x, z) + 3.0 + rnd() * 1.2, ph: rnd() * 6.28, s: 0.7 + rnd() * 0.9 }));
  flameInfo.forEach((_, i) => flameMesh.setColorAt(i, tmp.set(0xff4a14).lerp(C(0xffc060), rnd())));
  scene.add(flameMesh);

  const poolPts = [];
  for (let i = 0; i < (small ? 80 : 160); i++) {
    const x = -140 + rnd() * 52;
    const z = -40 + rnd() * 74;
    if (heightAt(x, z) > 0.5) poolPts.push(new THREE.Vector3(x, heightAt(x, z) + 0.6, z));
  }
  const pools = new THREE.Points(
    new THREE.BufferGeometry().setFromPoints(poolPts),
    new THREE.PointsMaterial({ map: glowTex, color: 0xff5a1e, size: small ? 20 : 17, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  scene.add(pools);
  const fireLights = [[-126, 6], [-110, -14], [-104, 18], [-92, 0]].map(([x, z]) => {
    const l = new THREE.PointLight(0xff6a2a, 60, 48, 1.6);
    l.position.set(x, heightAt(x, z) + 5, z);
    scene.add(l);
    return l;
  });

  // partikel bertenaga GPU: posisi awal + seed, gerak dihitung di shader
  const pixel = renderer.getPixelRatio();
  const mkPoints = ({ count, place, power = () => 1, vs, fs, blending = THREE.AdditiveBlending, uniforms = {} }) => {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(count * 3);
    const s = new Float32Array(count);
    const w = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const [x, y, z] = place();
      p[i * 3] = x;
      p[i * 3 + 1] = y;
      p[i * 3 + 2] = z;
      s[i] = rnd();
      w[i] = power(x, z);
    }
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(s, 1));
    g.setAttribute("aPower", new THREE.BufferAttribute(w, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending, uniforms: { uTime: { value: 0 }, uPx: { value: pixel }, ...uniforms }, vertexShader: vs, fragmentShader: fs });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    scene.add(pts);
    return pts;
  };
  const head = `attribute float aSeed; attribute float aPower; uniform float uTime; uniform float uPx; varying float vLife; varying float vA;`;
  const roundFS = (body) => `varying float vLife; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; ${body} }`;
  const onLand = (x0, x1, z0, z1) => () => {
    for (let k = 0; k < 20; k++) {
      const x = x0 + rnd() * (x1 - x0);
      const z = z0 + rnd() * (z1 - z0);
      const y = heightAt(x, z);
      if (y > 0.4) return [x, y, z];
    }
    return [x0, heightAt(x0, z0), z0];
  };

  const flames = mkPoints({
    count: small ? 1100 : 2600,
    place: onLand(-142, -86, -42, 36),
    power: (x) => 0.3 + 0.7 * smooth(-88, -120, x),
    vs: `${head} void main(){
      float life = fract(uTime * (0.35 + aSeed * 0.45) + aSeed * 7.0);
      vec3 p = position;
      p.y += life * (4.0 + 9.0 * aPower) + 0.4;
      p.x += life * life * 5.0 + sin(uTime * 2.0 + aSeed * 40.0) * 0.7 * life;
      p.z += cos(uTime * 1.7 + aSeed * 31.0) * 0.8 * life;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      float size = (1.0 - life) * (7.0 + 14.0 * aPower) * (0.6 + aSeed);
      gl_PointSize = min(size * uPx * (80.0 / -mv.z), 64.0 * uPx);
      vLife = life; vA = smoothstep(0.0, 0.08, life) * (1.0 - life) * (0.35 + 0.65 * aPower);
    }`,
    fs: roundFS(`float k = smoothstep(0.5, 0.0, d);
      vec3 hot = mix(vec3(1.0, 0.82, 0.38), vec3(1.0, 0.30, 0.06), smoothstep(0.0, 0.55, vLife));
      gl_FragColor = vec4(mix(hot, vec3(0.30, 0.05, 0.02), smoothstep(0.5, 1.0, vLife)), k * k * vA * 0.9);`),
  });
  const embers = mkPoints({
    count: small ? 400 : 900,
    place: onLand(-142, -80, -40, 36),
    vs: `${head} void main(){
      float life = fract(uTime * (0.07 + aSeed * 0.09) + aSeed * 13.0);
      vec3 p = position;
      p.y += life * (28.0 + 20.0 * aSeed) + 1.0;
      p.x += life * (18.0 + 14.0 * aSeed) + sin(uTime * 1.3 + aSeed * 60.0) * 2.5;
      p.z += sin(uTime * 0.9 + aSeed * 90.0) * 4.0 * life;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = (1.4 + 2.2 * aSeed) * uPx * (110.0 / -mv.z);
      vLife = life; vA = (1.0 - life) * smoothstep(0.0, 0.04, life) * (0.55 + 0.45 * sin(uTime * (8.0 + aSeed * 14.0) + aSeed * 50.0));
    }`,
    fs: roundFS(`gl_FragColor = vec4(mix(vec3(1.0, 0.85, 0.5), vec3(1.0, 0.32, 0.08), vLife), smoothstep(0.5, 0.1, d) * vA);`),
  });
  const smokeVS = (rise, drift, sizeA, sizeB) => `${head} void main(){
      float life = fract(uTime * (0.05 + aSeed * 0.05) + aSeed * 5.0);
      vec3 p = position;
      p.y += 3.0 + life * (${rise} + 16.0 * aSeed);
      p.x += life * (${drift} + 10.0 * aSeed);
      p.z += sin(uTime * 0.25 + aSeed * 30.0) * 5.0;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = min((${sizeA} + ${sizeB} * life) * (0.6 + aSeed) * uPx * (90.0 / -mv.z), 160.0 * uPx);
      vLife = life; vA = smoothstep(0.0, 0.2, life) * (1.0 - life) * (0.35 + 0.65 * aPower);
    }`;
  mkPoints({
    count: small ? 120 : 260,
    place: onLand(-140, -86, -36, 30),
    power: (x) => 0.3 + 0.7 * smooth(-88, -120, x),
    blending: THREE.NormalBlending,
    vs: smokeVS("30.0", "26.0", "26.0", "46.0"),
    fs: roundFS(`gl_FragColor = vec4(mix(vec3(0.20, 0.10, 0.06), vec3(0.09, 0.09, 0.09), vLife), smoothstep(0.5, 0.0, d) * vA * 0.34);`),
  });

  // ---------- gempa bumi: kota yang berguncang ----------
  const quakeU = { value: 0 };
  const blds = [];
  for (let gx = 0; gx < 7; gx++) {
    for (let gz = 0; gz < 6; gz++) {
      if (rnd() < 0.14) continue;
      const x = -61 + gx * 4.5 + (rnd() - 0.5) * 1.2;
      const z = -10 + gz * 4.5 + (rnd() - 0.5) * 1.2;
      const collapsed = rnd() < 0.2;
      const h = 2 + rnd() * 5.5;
      blds.push({
        x, z, y: heightAt(x, z), w: 2 + rnd() * 1.3, d: 2 + rnd() * 1.3, h: collapsed ? h * 0.55 : h, collapsed,
        rx: collapsed ? (rnd() - 0.5) * 0.7 : 0, rz: collapsed ? (rnd() - 0.5) * 0.7 : 0, ph: rnd() * 6.28, ry: (rnd() - 0.5) * 0.3,
      });
    }
  }
  const bldMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ flatShading: true }), blds.length);
  blds.forEach((b, i) => bldMesh.setColorAt(i, tmp.set(b.collapsed ? 0x5a544c : 0x9a948a).lerp(C(0xc4bcae), rnd() * 0.6)));
  const placeBuildings = (q, t) => {
    blds.forEach((b, i) => {
      const j = q * (b.collapsed ? 0.5 : 1);
      eul.set(b.rx + Math.sin(t * 29 + b.ph) * 0.03 * j, b.ry, b.rz + Math.cos(t * 23 + b.ph) * 0.04 * j);
      q4.setFromEuler(eul);
      m4.compose(v3.set(b.x + Math.sin(t * 41 + b.ph) * 0.28 * j, b.y - (b.collapsed ? 0.4 : 0), b.z + Math.cos(t * 37 + b.ph) * 0.28 * j), q4, sc.set(b.w, b.h, b.d));
      bldMesh.setMatrixAt(i, m4);
    });
    bldMesh.instanceMatrix.needsUpdate = true;
  };
  placeBuildings(0, 0);
  scene.add(bldMesh);
  // jendela menyala (titik hangat) pada bangunan yang masih berdiri
  const winPts = [];
  blds.filter((b) => !b.collapsed).forEach((b) => {
    for (let k = 0; k < Math.floor(b.h / 1.6); k++) if (rnd() < 0.5) winPts.push(new THREE.Vector3(b.x + (rnd() - 0.5) * b.w * 0.6, b.y + 1 + k * 1.5, b.z + b.d / 2 + 0.06));
  });
  const windows = new THREE.Points(new THREE.BufferGeometry().setFromPoints(winPts), new THREE.PointsMaterial({ color: 0xffd08a, size: 0.55, transparent: true, opacity: 0.9 }));
  scene.add(windows);
  // retakan tanah: garis gelap + celah merah menyala yang terang saat guncangan
  const segs = [];
  for (let c = 0; c < 8; c++) {
    let x = -62 + rnd() * 30;
    let z = -12 + rnd() * 28;
    let a = rnd() * 6.28;
    for (let k = 0; k < 9; k++) {
      const len = 1.6 + rnd() * 2;
      a += (rnd() - 0.5) * 1.1;
      const nx = x + Math.cos(a) * len;
      const nz = z + Math.sin(a) * len;
      segs.push({ x: (x + nx) / 2, z: (z + nz) / 2, a, len });
      x = nx;
      z = nz;
    }
  }
  const crackDark = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.08, 0.55), new THREE.MeshBasicMaterial({ color: 0x0a0807 }), segs.length);
  const crackGlowMat = new THREE.MeshBasicMaterial({ color: 0xff4a14, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const crackGlow = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.1, 0.2), crackGlowMat, segs.length);
  segs.forEach((s, i) => {
    eul.set(0, -s.a, 0);
    q4.setFromEuler(eul);
    m4.compose(v3.set(s.x, heightAt(s.x, s.z) + 0.06, s.z), q4, sc.set(s.len + 0.3, 1, 1));
    crackDark.setMatrixAt(i, m4);
    m4.compose(v3.set(s.x, heightAt(s.x, s.z) + 0.1, s.z), q4, sc.set(s.len, 1, 1));
    crackGlow.setMatrixAt(i, m4);
  });
  scene.add(crackDark, crackGlow);
  mkPoints({
    count: small ? 200 : 420,
    place: onLand(-64, -30, -14, 18),
    blending: THREE.NormalBlending,
    uniforms: { uQuake: quakeU },
    vs: `${head} uniform float uQuake; void main(){
      float life = fract(uTime * (0.25 + aSeed * 0.3) + aSeed * 9.0);
      vec3 p = position;
      p.y += 0.3 + life * (4.0 + 5.0 * aSeed);
      p.x += sin(aSeed * 50.0 + uTime) * 1.5 * life;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = min((10.0 + 24.0 * life) * uPx * (90.0 / -mv.z), 90.0 * uPx);
      vLife = life; vA = (1.0 - life) * smoothstep(0.0, 0.15, life) * uQuake;
    }`,
    fs: roundFS(`gl_FragColor = vec4(0.62, 0.55, 0.46, smoothstep(0.5, 0.0, d) * vA * 0.55);`),
  });
  // tenda pengungsi di tepi kota
  const tentGeo = new THREE.ConeGeometry(1.3, 1.6, 4).translate(0, 0.8, 0);
  const tentMats = [new THREE.MeshLambertMaterial({ color: 0x2f6fa8, flatShading: true }), new THREE.MeshLambertMaterial({ color: 0xd9d2c0, flatShading: true })];
  for (let i = 0; i < 8; i++) {
    const x = -34 + (i % 4) * 3;
    const z = 12 + Math.floor(i / 4) * 3.2;
    const t = new THREE.Mesh(tentGeo, tentMats[i % 2]);
    t.position.set(x, heightAt(x, z), z);
    t.rotation.y = Math.PI / 4;
    scene.add(t);
  }

  // ---------- tanah longsor ----------
  const slidePoint = (s, lat, out) => {
    const x = SLIDE_A.x + (SLIDE_B.x - SLIDE_A.x) * s;
    const z = SLIDE_A.y + (SLIDE_B.y - SLIDE_A.y) * s;
    const ax = SLIDE_B.x - SLIDE_A.x;
    const az = SLIDE_B.y - SLIDE_A.y;
    const l = Math.hypot(ax, az);
    out.set(x + (-az / l) * lat, 0, z + (ax / l) * lat);
    out.y = heightAt(out.x, out.z);
    return out;
  };
  const rockN = small ? 45 : 80;
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ flatShading: true }), rockN);
  const rockInfo = [];
  for (let i = 0; i < rockN; i++) {
    rockInfo.push({ seed: rnd(), lat: rnd() * 2 - 1, sp: 0.06 + rnd() * 0.07, s: 0.35 + rnd() * 0.9, ax: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize() });
    rocks.setColorAt(i, tmp.set(0x5a4532).lerp(C(0x7a7068), rnd()));
  }
  scene.add(rocks);
  const mudN = small ? 260 : 520;
  const mudGeo = new THREE.BufferGeometry();
  const mudPos = new Float32Array(mudN * 3);
  mudGeo.setAttribute("position", new THREE.BufferAttribute(mudPos, 3));
  const mudInfo = Array.from({ length: mudN }, () => ({ seed: rnd(), lat: rnd() * 2 - 1, sp: 0.1 + rnd() * 0.12 }));
  const mud = new THREE.Points(mudGeo, new THREE.PointsMaterial({ color: 0x7a5636, size: 0.7, transparent: true, opacity: 0.9 }));
  mud.frustumCulled = false;
  scene.add(mud);
  const slideFoot = slidePoint(0.85, 0, new THREE.Vector3());
  mkPoints({
    count: small ? 90 : 180,
    place: () => {
      const p = slidePoint(0.45 + rnd() * 0.55, (rnd() * 2 - 1) * 4, new THREE.Vector3());
      return [p.x, p.y, p.z];
    },
    blending: THREE.NormalBlending,
    vs: `${head} void main(){
      float life = fract(uTime * (0.12 + aSeed * 0.1) + aSeed * 3.0);
      vec3 p = position;
      p.y += 0.5 + life * (6.0 + 6.0 * aSeed);
      p.x += life * 4.0;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = min((14.0 + 30.0 * life) * uPx * (90.0 / -mv.z), 110.0 * uPx);
      vLife = life; vA = (1.0 - life) * smoothstep(0.0, 0.2, life);
    }`,
    fs: roundFS(`gl_FragColor = vec4(0.45, 0.35, 0.25, smoothstep(0.5, 0.0, d) * vA * 0.4);`),
  });
  // rumah yang tertimbun di kaki longsoran
  for (let i = 0; i < 3; i++) {
    const p = slidePoint(0.9 + i * 0.03, (i - 1) * 3.2, new THREE.Vector3());
    const h = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 2.2), hutMat);
    h.position.set(p.x, p.y + 0.2, p.z);
    h.rotation.set(0.25 * (i - 1), rnd(), 0.3);
    scene.add(h);
  }

  // ---------- gunung api ----------
  const crater = new THREE.Vector3(VOLC.x, heightAt(VOLC.x, VOLC.z + 3) + 2, VOLC.z);
  const lavaGlow = new THREE.Points(
    new THREE.BufferGeometry().setFromPoints([crater.clone()]),
    new THREE.PointsMaterial({ map: glowTex, color: 0xff4a10, size: 70, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  scene.add(lavaGlow);
  const lavaLight = new THREE.PointLight(0xff4a10, 900, 140, 1.5);
  lavaLight.position.copy(crater).add(new THREE.Vector3(0, 6, 0));
  scene.add(lavaLight);
  mkPoints({
    count: small ? 160 : 320,
    place: () => [crater.x + (rnd() - 0.5) * 6, crater.y, crater.z + (rnd() - 0.5) * 6],
    blending: THREE.NormalBlending,
    vs: `${head} void main(){
      float life = fract(uTime * (0.03 + aSeed * 0.025) + aSeed * 11.0);
      vec3 p = position;
      p.y += life * (60.0 + 30.0 * aSeed);
      p.x += life * life * (55.0 + 20.0 * aSeed);
      p.z += sin(aSeed * 40.0) * 12.0 * life;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = min((30.0 + 120.0 * life) * (0.6 + aSeed) * uPx * (90.0 / -mv.z), 220.0 * uPx);
      vLife = life; vA = smoothstep(0.0, 0.1, life) * (1.0 - life);
    }`,
    fs: roundFS(`vec3 c = mix(vec3(0.55, 0.18, 0.06), vec3(0.13, 0.12, 0.12), smoothstep(0.0, 0.25, vLife));
      gl_FragColor = vec4(c, smoothstep(0.5, 0.0, d) * vA * 0.55);`),
  });
  mkPoints({
    count: small ? 70 : 140,
    place: () => [crater.x, crater.y, crater.z],
    vs: `${head} void main(){
      float life = fract(uTime * 0.32 + aSeed * 5.0);
      float a = aSeed * 43.98; float r = 3.0 + 7.0 * fract(aSeed * 13.0);
      float tt = life * 3.0;
      vec3 p = position + vec3(cos(a) * r * tt, (13.0 + 9.0 * fract(aSeed * 7.0)) * tt - 4.9 * tt * tt, sin(a) * r * tt);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = (3.0 + 3.0 * aSeed) * uPx * (120.0 / -mv.z);
      vLife = life; vA = (1.0 - life);
    }`,
    fs: roundFS(`gl_FragColor = vec4(mix(vec3(1.0, 0.85, 0.4), vec3(1.0, 0.25, 0.05), vLife), smoothstep(0.5, 0.1, d) * vA);`),
  });

  // ---------- posko penyaluran ----------
  const poskoLamps = [];
  const poskoTentMat = [new THREE.MeshLambertMaterial({ color: 0xd9380f, flatShading: true }), new THREE.MeshLambertMaterial({ color: 0xe8e0cc, flatShading: true })];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const x = POSKO.x + Math.cos(a) * (6 + (i % 2) * 3);
    const z = POSKO.z + Math.sin(a) * (5 + (i % 2) * 3);
    const t = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.9, 4).translate(0, 0.95, 0), poskoTentMat[i % 2]);
    t.position.set(x, heightAt(x, z), z);
    t.rotation.y = a;
    scene.add(t);
    poskoLamps.push(new THREE.Vector3(x, heightAt(x, z) + 2.4, z));
  }
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 7, 6), new THREE.MeshLambertMaterial({ color: 0xdddddd }));
  pole.position.set(POSKO.x, heightAt(POSKO.x, POSKO.z) + 3.5, POSKO.z);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.3, 8, 1), new THREE.MeshLambertMaterial({ color: 0xff5a26, side: THREE.DoubleSide }));
  flag.position.set(POSKO.x + 1.15, heightAt(POSKO.x, POSKO.z) + 6.3, POSKO.z);
  scene.add(pole, flag);
  const flagBase = flag.geometry.attributes.position.array.slice();
  const lampMat = new THREE.PointsMaterial({ map: glowTex, color: 0xffc977, size: small ? 7 : 6, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending });
  scene.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(poskoLamps), lampMat));
  const poskoLight = new THREE.PointLight(0xffb870, 0, 70, 1.4);
  poskoLight.position.set(POSKO.x, heightAt(POSKO.x, POSKO.z) + 8, POSKO.z);
  scene.add(poskoLight);

  // ---------- kamera: satu bidikan per bagian ----------
  const KEYS = [
    [[18, 74, 140], [8, 0, -24]],
    [[-130, 20, 44], [-102, 4, -4]],
    [[-70, 17, 40], [-47, 3, 2]],
    [[-22, 17, 50], [6, 9, -2]],
    [[38, 13, -16], [66, 1, 34]],
    [[90, 19, 30], [114, 7, -2]],
  ];
  const camCurve = new THREE.CatmullRomCurve3(KEYS.map((k) => new THREE.Vector3(...k[0])), false, "centripetal");
  const lookCurve = new THREE.CatmullRomCurve3(KEYS.map((k) => new THREE.Vector3(...k[1])), false, "centripetal");
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener(
    "pointermove",
    (ev) => {
      pointer.tx = (ev.clientX / innerWidth - 0.5) * 2;
      pointer.ty = (ev.clientY / innerHeight - 0.5) * 2;
    },
    { passive: true }
  );
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();

  // ---------- skroll ----------
  const readProgress = () => {
    if (!scrolly) return 0;
    const r = story.getBoundingClientRect();
    return Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - stage.offsetHeight)));
  };
  const sound = createSoundscape();
  let lastBeat = -1;
  const paintBeat = (i) => {
    if (i === lastBeat) return;
    if (i > lastBeat && i >= 1 && lastBeat >= 0) sound.chime(i - 1);
    lastBeat = i;
    beats.forEach((el, k) => {
      const on = k === i;
      el.classList.toggle("is-active", on);
      if (on) el.removeAttribute("aria-hidden");
      else el.setAttribute("aria-hidden", "true");
    });
    dots.forEach((d, k) => d.classList.toggle("is-on", k > 0 && k <= i));
    root.classList.toggle("zone-on", i >= 1);
    if (zoneName) zoneName.textContent = ZONES[i].name;
    if (zoneNote) zoneNote.textContent = ZONES[i].note;
  };

  if (soundBtn) {
    soundBtn.hidden = !scrolly;
    soundBtn.addEventListener("click", async () => {
      const on = !sound.enabled;
      try {
        await sound.setEnabled(on);
      } catch {
        soundBtn.textContent = "Suara tidak didukung";
        soundBtn.disabled = true;
        return;
      }
      soundBtn.setAttribute("aria-pressed", String(on));
      soundBtn.querySelector(".lp-sound-state").textContent = on ? "nyala" : "mati";
    });
  }

  const resize = () => {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 66 : 50;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(stage);
  resize();

  const clock = new THREE.Clock();
  let visible = true;
  new IntersectionObserver(([en]) => {
    visible = en.isIntersecting;
    if (visible && !document.hidden) sound.resume();
    else sound.pause();
  }).observe(stage);

  let progress = 0;
  const zoneW = (c, r) => Math.exp(-((camLook.distanceTo(c) / r) ** 2));

  let lastT = 0;
  const frame = (forceT) => {
    const t = forceT ?? clock.getElapsedTime();
    const dt = Math.min(0.25, Math.max(0, t - lastT));
    lastT = t;
    const target = readProgress();
    // perhalusan berbasis waktu: laju sama di layar 30 maupun 120 fps
    progress += (target - progress) * (1 - Math.exp(-dt * 5));
    pointer.x += (pointer.tx - pointer.x) * (1 - Math.exp(-dt * 3));
    pointer.y += (pointer.ty - pointer.y) * (1 - Math.exp(-dt * 3));

    // posisi bidikan: berhenti sebentar di tiap bidikan, lalu berpindah
    const f = Math.min(5, Math.max(0, progress * 6 - 0.5));
    const i0 = Math.min(4, Math.floor(f));
    const fr = smooth(0.2, 0.8, f - i0);
    const ct = Math.min(1, (i0 + fr) / 5);
    camCurve.getPoint(ct, camPos);
    lookCurve.getPoint(ct, camLook);

    // peristiwa: guncangan gempa (siklus 7 dtk) dan tsunami (siklus 16 dtk)
    const qp = (t % 7) / 7;
    const quake = qp < 0.32 ? Math.sin((qp / 0.32) * Math.PI) ** 1.3 : 0;
    quakeU.value = quake;
    const tp = (t % 16) / 16;
    let waveZ = 160;
    let amp = 0;
    let floodLv = 0;
    if (tp < 0.72) {
      const k = tp / 0.72;
      waveZ = 160 - (160 - (coastZ(62) + 3)) * k;
      amp = 1.5 + 7.5 * k * k;
    } else {
      const k = (tp - 0.72) / 0.28;
      waveZ = coastZ(62) + 3 - k * 6;
      amp = 9 * Math.max(0, 1 - k * 5);
      floodLv = smooth(0, 0.25, k) * (1 - smooth(0.45, 1, k));
    }
    waterU.uTime.value = t;
    waterU.uWaveZ.value = waveZ;
    waterU.uWaveAmp.value = amp;
    flood.position.y = -0.4 + floodLv * 2.6;
    flood.material.opacity = 0.75 * smooth(0, 0.15, floodLv);
    flood.visible = floodLv > 0.005;

    const wQuake = zoneW(TOWN, 40);
    // guncangan kamera saat kota diguncang dan kamera dekat
    const shake = quake * (0.25 + 0.75 * wQuake) * 0.45;
    camPos.x += Math.sin(t * 47) * shake + pointer.x * 2;
    camPos.y += Math.cos(t * 53) * shake - pointer.y * 1.1;
    camera.position.copy(camPos);
    camera.lookAt(camLook);

    const beat = scrolly ? Math.min(5, Math.max(0, Math.floor(target * 6))) : 0;
    paintBeat(beat);

    // jejak tumbuh mengikuti bidikan
    const revealStops = [0.0, ...stops];
    const reveal = scrolly ? Math.min(1, revealStops[i0] + (revealStops[i0 + 1] - revealStops[i0]) * fr + 0.04) : 0.25;
    setReveal(reveal);
    nodes.forEach((n, k) => {
      n.lit += ((reveal >= n.t - 0.01 ? 1 : 0) - n.lit) * 0.08;
      n.g.scale.setScalar(Math.max(0.001, n.lit));
      n.beam.material.opacity = 0.16 * n.lit * (0.8 + 0.2 * Math.sin(t * 3 + k));
      n.cube.rotation.y = t * 0.8 + k;
    });
    pulse.position.copy(trail.getPointAt(Math.min(0.999, ((t * 0.06) % 1) * reveal))).y += 0.5;
    pulse.visible = reveal > 0.05;

    // api
    timeUniforms.forEach((u) => (u.value = t));
    fireLights.forEach((l, k) => (l.intensity = 55 + 25 * Math.sin(t * 7 + k * 2.1) + 12 * Math.sin(t * 13 + k)));
    pools.material.opacity = 0.5 + 0.12 * Math.sin(t * 3.1);
    for (let k = 0; k < flameInfo.length; k++) {
      const fl = flameInfo[k];
      const kk = 0.7 + 0.5 * Math.sin(t * 6 + fl.ph) + 0.25 * Math.sin(t * 11 + fl.ph * 2);
      eul.set(0, fl.ph, 0);
      q4.setFromEuler(eul);
      m4.compose(v3.set(fl.x, fl.y, fl.z), q4, sc.set(fl.s * (0.8 + 0.2 * kk), fl.s * Math.max(0.35, kk), fl.s * (0.8 + 0.2 * kk)));
      flameMesh.setMatrixAt(k, m4);
    }
    flameMesh.instanceMatrix.needsUpdate = true;

    // gempa
    if (quake > 0.001 || bldMesh.userData.moving) {
      placeBuildings(quake, t);
      bldMesh.userData.moving = quake > 0.001;
    }
    crackGlowMat.opacity = 0.25 + 0.75 * quake;
    windows.material.opacity = 0.9 - 0.6 * quake * (0.5 + 0.5 * Math.sin(t * 60));

    // longsor
    for (let k = 0; k < rockN; k++) {
      const r = rockInfo[k];
      const s = (t * r.sp + r.seed) % 1;
      slidePoint(s, r.lat * (1.2 + 3.4 * s), v3);
      const size = r.s * smooth(0, 0.06, s) * smooth(1, 0.86, s);
      v3.y += size * 0.8 + Math.abs(Math.sin(s * 34 + r.seed * 10)) * 0.6 * (1 - s);
      q4.setFromAxisAngle(r.ax, t * 3 + r.seed * 10);
      m4.compose(v3, q4, sc.set(size, size, size));
      rocks.setMatrixAt(k, m4);
    }
    rocks.instanceMatrix.needsUpdate = true;
    for (let k = 0; k < mudN; k++) {
      const m = mudInfo[k];
      const s = (t * m.sp + m.seed) % 1;
      slidePoint(s, m.lat * (1.5 + 3.5 * s), v3);
      mudPos[k * 3] = v3.x;
      mudPos[k * 3 + 1] = v3.y + 0.25;
      mudPos[k * 3 + 2] = v3.z;
    }
    mudGeo.attributes.position.needsUpdate = true;

    // gunung api
    lavaLight.intensity = 800 + 300 * Math.sin(t * 2.3) + 150 * Math.sin(t * 7.1);
    lavaGlow.material.size = 64 + 10 * Math.sin(t * 3.0);

    // posko: bendera berkibar, lampu menyala saat kamera tiba
    const arrive = smooth(0.74, 0.97, progress);
    const fa = flag.geometry.attributes.position;
    for (let k = 0; k < fa.count; k++) {
      const x = flagBase[k * 3] + 1.1;
      fa.setZ(k, Math.sin(t * 4 + x * 2.2) * 0.18 * x);
    }
    fa.needsUpdate = true;
    lampMat.opacity = 0.35 + 0.6 * arrive;
    poskoLight.intensity = 20 + arrive * 120;
    ambient.intensity = 1.45 + arrive * 0.9;
    sky.material.uniforms.uDawn.value = smooth(0.6, 1, progress);

    // suara mengikuti zona yang dilihat
    const hero = 1 - smooth(0.4, 1.2, f);
    sound.update(
      {
        fire: Math.min(1, zoneW(FIRE, 42) + 0.3 * hero),
        quake: Math.min(1, wQuake + 0.25 * hero),
        slide: Math.min(1, zoneW(new THREE.Vector3(6, 6, 6), 36) + 0.15 * hero),
        ocean: Math.min(1, zoneW(BAY, 48) + 0.45 * hero),
        calm: Math.min(1, zoneW(POSKO, 36)),
      },
      quake,
      Math.min(1, amp / 9)
    );

    renderer.render(scene, camera);
  };

  // kumpulkan seluruh uniform waktu partikel sekali saja
  const timeUniforms = [];
  scene.traverse((o) => {
    const u = o.material && o.material.uniforms && o.material.uniforms.uTime;
    if (u && !timeUniforms.includes(u)) timeUniforms.push(u);
  });

  let running = false;
  const loop = () => {
    if (!running) return;
    if (visible && !document.hidden) frame();
    requestAnimationFrame(loop);
  };
  if (scrolly) {
    running = true;
    requestAnimationFrame(loop);
  } else {
    frame(4.2);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) sound.pause();
    else if (visible) sound.resume();
  });
  root.classList.add("scene-ready");
}
