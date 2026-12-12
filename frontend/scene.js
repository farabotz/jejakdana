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
// - Suara hidup selama adegan terlihat dan memudar saat pengunjung masuk ke bagian teks (audio.js).
// - Bloom (pendar cahaya) dan bayangan hanya di layar lebar; di HP dimatikan agar ringan.
// - Tiap zona punya suasana sendiri (warna kabut, langit, cahaya, gradasi warna akhir) yang berbaur saat kamera berpindah.
// - Kehidupan di adegan menceritakan penyaluran: truk bantuan menyusuri jejak, helikopter SAR menyorot teluk,
//   pengungsi di tenda, dan antrean di posko. Titik pencatatan berupa blok berlabel, sesuai lima langkah di teks.
import * as THREE from "three";
import { EffectComposer } from "./vendor/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "./vendor/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "./vendor/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "./vendor/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "./vendor/jsm/postprocessing/OutputPass.js";
import { createSoundscape } from "./audio.js";

const root = document.documentElement;
const story = document.querySelector(".lp-story");
const stage = document.querySelector(".lp-stage");
const canvas = document.querySelector("#scene");
const beats = [...document.querySelectorAll("[data-beat]")];
const dots = [...document.querySelectorAll(".lp-progress span")];
const zoneName = document.querySelector(".lp-zone-name");
const zoneNote = document.querySelector(".lp-zone-note");
const soundHint = null; // tanpa petunjuk visual: suara nyala diam-diam pada interaksi pertama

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
  // Tone mapping filmis: api dan lava yang sangat terang melandai halus, tidak terpotong jadi putih.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  // Tanpa GPU (driver diblokir, VM, browser otomatis) WebGL jatuh ke renderer perangkat lunak. Di sana adegan langsung
  // mulai dari kualitas terendah tanpa bayangan, supaya halaman tetap responsif dan data contract tetap termuat.
  const gl = renderer.getContext();
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  const gpuName = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || "");
  const softGL = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpuName) && !new URLSearchParams(location.search).has("hq");
  const useBloom = !small && !softGL;
  const useShadow = !small && !softGL;
  if (useShadow) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }
  const lockQuality = new URLSearchParams(location.search).has("hq"); // untuk uji visual: kualitas tidak diturunkan
  // Gambar selalu dirender ke target linear lalu dikonversi oleh OutputPass. Warna di shader buatan sendiri ditulis
  // dalam ruang sRGB, jadi perlu dilinearkan dulu agar tidak pucat.
  const LIN = "gl_FragColor.rgb = pow(max(gl_FragColor.rgb, 0.0), vec3(2.2));";

  const FOG_D = small ? 0.0056 : 0.0046;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x1f1610, FOG_D);
  const FOG = scene.fog.color; // linear, untuk material bawaan three
  const fogS = new THREE.Color(); // sRGB, untuk shader buatan sendiri (diperbarui tiap frame)
  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 1000);
  const timeU = { value: 0 }; // waktu bersama untuk material bawaan yang diberi gerak (angin, jendela)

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
  // Gumpalan asap: beberapa lingkaran lembut bertumpuk, jadi tepinya bergelombang seperti asap sungguhan.
  const puffTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    for (let i = 0; i < 14; i++) {
      const a = rnd() * 6.28;
      const r = rnd() * 26;
      const x = 64 + Math.cos(a) * r;
      const y = 64 + Math.sin(a) * r;
      const s = 22 + rnd() * 20;
      const gr = g.createRadialGradient(x, y, 0, x, y, s);
      gr.addColorStop(0, "rgba(255,255,255,0.42)");
      gr.addColorStop(0.6, "rgba(255,255,255,0.16)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 128, 128);
    }
    return new THREE.CanvasTexture(c);
  })();
  // Gabungkan beberapa bentuk sederhana jadi satu geometri berwarna per titik (pohon, truk, orang).
  const merge = (parts) => {
    const pos = [];
    const colr = [];
    for (const [g, hex, mat] of parts) {
      const ng = g.index ? g.toNonIndexed() : g;
      if (mat) ng.applyMatrix4(mat);
      const p = ng.attributes.position.array;
      tmp.set(hex);
      for (let i = 0; i < p.length; i += 3) {
        pos.push(p[i], p[i + 1], p[i + 2]);
        colr.push(tmp.r, tmp.g, tmp.b);
      }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute("color", new THREE.Float32BufferAttribute(colr, 3));
    out.computeVertexNormals();
    return out;
  };
  // urutan YXZ: miringkan dulu, lalu putar mengelilingi sumbu tegak (dipakai untuk pelepah nyiur)
  const at = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), new THREE.Vector3(s, s, s));
  const shade = (o, cast = true, recv = true) => {
    if (!useShadow) return o;
    o.traverse((m) => {
      if (m.isMesh) {
        m.castShadow = cast;
        m.receiveShadow = recv;
      }
    });
    return o;
  };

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
  const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  shade(ground);
  scene.add(ground);

  // ---------- cahaya ----------
  // Matahari rendah dari barat: bayangan panjang membuat bukit, pohon, dan gedung terbaca sebagai bentuk.
  const ambient = new THREE.AmbientLight(0x8a6a5c, 0.9);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xff9a60, 2.6);
  const SUN_DIR = new THREE.Vector3(-0.72, 0.5, 0.48).normalize();
  sun.position.copy(SUN_DIR).multiplyScalar(130);
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0x5a6c8a, 0x20140c, 0.8);
  scene.add(hemi);
  const sunX = new THREE.Vector3().crossVectors(SUN_DIR, THREE.Object3D.DEFAULT_UP).normalize();
  const sunY = new THREE.Vector3().crossVectors(sunX, SUN_DIR).normalize();
  let shadowHalf = 60;
  if (useShadow) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 320;
    sun.shadow.normalBias = 0.35;
    sun.shadow.bias = -0.0004;
  }
  // Kotak bayangan mengikuti titik bidik kamera; posisinya dibulatkan ke ukuran satu piksel peta bayangan
  // agar tepi bayangan tidak berkedip saat kamera bergerak pelan.
  const followSun = (c, dist) => {
    const half = Math.min(110, Math.max(40, Math.round((dist * 0.55) / 10) * 10));
    if (half !== shadowHalf) {
      shadowHalf = half;
      const s = sun.shadow.camera;
      s.left = s.bottom = -half;
      s.right = s.top = half;
      s.updateProjectionMatrix();
    }
    const tx = (2 * half) / 2048;
    const a = Math.round(c.dot(sunX) / tx) * tx;
    const b = Math.round(c.dot(sunY) / tx) * tx;
    sun.target.position.copy(sunX).multiplyScalar(a).addScaledVector(sunY, b).addScaledVector(SUN_DIR, c.dot(SUN_DIR));
    sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 150);
  };
  if (useShadow) {
    shadowHalf = 0;
    followSun(new THREE.Vector3(), 110);
  }

  // ---------- langit ----------
  // Cakrawala memakai warna kabut, jadi medan yang jauh menyatu mulus dengan langit. Awan digambar di kubah langit
  // (diproyeksikan ke bidang datar di atas) dan diterangi dari bawah oleh api, lava, petir, dan fajar.
  const NOISE_GLSL = `
    float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x), u.y); }
    float fbm(vec2 p){ float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++){ v += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }`;
  const skyU = {
    uFire: { value: new THREE.Vector3(-1, 0.05, 0.05).normalize() },
    uLava: { value: new THREE.Vector3(-0.15, 0.12, -1).normalize() },
    uDawn: { value: 0 },
    uFlash: { value: 0 },
    uHorizon: { value: fogS },
    uTime: { value: 0 },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(600, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyU,
      vertexShader: "varying vec3 vDir; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vDir = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `varying vec3 vDir; uniform vec3 uFire; uniform vec3 uLava; uniform float uDawn; uniform float uFlash; uniform vec3 uHorizon; uniform float uTime;
        ${NOISE_GLSL}
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 zen = mix(vec3(0.018, 0.022, 0.035), vec3(0.16, 0.2, 0.32), uDawn);
          vec3 c = mix(uHorizon, zen, pow(smoothstep(0.0, 0.7, h), 0.6));
          float f = max(dot(d, uFire), 0.0);
          vec3 fire = vec3(1.0, 0.30, 0.08) * (pow(f, 12.0) * 0.8 + pow(f, 3.0) * 0.14) * (1.0 - h * 0.85);
          float l = max(dot(d, uLava), 0.0);
          vec3 lava = vec3(1.0, 0.22, 0.05) * (pow(l, 30.0) * 0.6 + pow(l, 6.0) * 0.12);
          float e = max(dot(d, vec3(1.0, 0.05, 0.05)), 0.0);
          vec3 dawn = vec3(1.0, 0.62, 0.32) * (pow(e, 10.0) * 0.8 + pow(e, 2.5) * 0.2) * (1.0 - h * 0.8) * uDawn;
          c += fire + lava + dawn;
          // bintang: samar di balik asap, hilang saat fajar
          vec3 sp = d * 220.0; vec3 cell = floor(sp); vec3 fr = fract(sp) - 0.5;
          float sh = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          vec3 off = vec3(fract(sh * 13.1), fract(sh * 71.7), fract(sh * 29.3)) - 0.5;
          float star = step(0.9965, sh) * smoothstep(0.16, 0.0, length(fr - off * 0.6));
          c += vec3(0.9, 0.92, 1.0) * star * smoothstep(0.08, 0.45, h) * (1.0 - uDawn) * (0.5 + 0.5 * sin(uTime * 2.0 + sh * 90.0)) * 0.7;
          // awan
          if (d.y > 0.0) {
            vec2 uv = d.xz / (d.y + 0.08) * 1.6 + vec2(uTime * 0.012, uTime * 0.004);
            float n = fbm(uv);
            float cov = smoothstep(0.44, 0.78, n) * smoothstep(0.0, 0.22, d.y);
            float thick = smoothstep(0.5, 0.95, n);
            vec3 cc = uHorizon * 0.55 + zen * 0.5;
            cc += (fire * 2.6 + lava * 3.0 + dawn * 1.6) * (1.0 - thick * 0.6) + vec3(0.6, 0.66, 0.85) * uFlash * 2.2;
            c = mix(c, cc, cov * 0.9);
          }
          c += vec3(0.55, 0.6, 0.75) * uFlash * (0.4 + 0.6 * h);
          gl_FragColor = vec4(c, 1.0); ${LIN}
        }`,
    })
  );
  scene.add(sky);

  // ---------- laut dan tsunami (gelombang dihitung di GPU) ----------
  const waterU = {
    uTime: { value: 0 },
    uWaveZ: { value: 160 },
    uWaveAmp: { value: 0 },
    uDraw: { value: 0 },
    uBreak: { value: 0 },
    uFogColor: { value: fogS },
    uFogD: { value: FOG_D },
  };
  // Peta kedalaman laut dari bentuk medan: air dangkal di dekat pantai berwarna toska dan berbuih,
  // laut lepas gelap. Dihitung sekali saat halaman dibuka.
  const DW = 256;
  const DH = 154;
  const depthData = new Uint8Array(DW * DH * 4);
  for (let j = 0; j < DH; j++) {
    for (let i = 0; i < DW; i++) {
      const x = -350 + (i / (DW - 1)) * 700;
      const z = -150 + (j / (DH - 1)) * 420;
      const inside = Math.abs(x) < 150 && z > -140 && z < 90;
      const dep = inside ? Math.min(1, Math.max(0, -heightAt(x, z) / 7)) : 1;
      depthData[(j * DW + i) * 4] = Math.round(dep * 255);
      depthData[(j * DW + i) * 4 + 3] = 255;
    }
  }
  const depthTex = new THREE.DataTexture(depthData, DW, DH);
  depthTex.magFilter = depthTex.minFilter = THREE.LinearFilter;
  depthTex.needsUpdate = true;
  waterU.uDepth = { value: depthTex };
  const WAVE_GLSL = `
    uniform float uTime; uniform float uWaveZ; uniform float uWaveAmp; uniform float uDraw; uniform float uBreak;
    float swell(vec2 p){ return 0.28*sin(p.x*0.15+uTime*1.1)+0.2*sin(p.y*0.22-uTime*1.4)+0.1*sin((p.x+p.y)*0.4+uTime*2.0); }
    // Muka gelombang curam di sisi pantai, punggung landai di sisi laut. Sebelum gelombang tiba, air di teluk surut.
    float tsunami(vec2 p, out float crest){
      float bay = exp(-pow((p.x-62.0)/30.0, 2.0));
      float dz = p.y - uWaveZ;
      float front = dz < 0.0 ? exp(-pow(dz/2.6, 2.0)) : exp(-pow(dz/7.5, 2.0));
      float trail = smoothstep(uWaveZ, uWaveZ+10.0, p.y) * (1.0 - smoothstep(uWaveZ+10.0, uWaveZ+40.0, p.y)) * 0.34;
      float draw = uDraw * bay * smoothstep(uWaveZ - 3.0, uWaveZ - 14.0, p.y) * 2.6;
      crest = exp(-pow(dz/3.0, 2.0)) * bay;
      return uWaveAmp * bay * (front + trail) - draw;
    }`;
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(700, 420, small ? 140 : 220, small ? 90 : 140).rotateX(-Math.PI / 2).translate(0, 0, 60),
    new THREE.ShaderMaterial({
      uniforms: waterU,
      vertexShader: `${WAVE_GLSL}
        varying vec3 vWorld; varying float vCrest; varying float vFogDepth; varying float vH; varying vec3 vN;
        float surf(vec2 q, out float crest){ return swell(q) + tsunami(q, crest); }
        void main(){
          vec3 p = position;
          float crest; float c1; float c2;
          float y = surf(p.xz, crest);
          float yx = surf(p.xz + vec2(0.6, 0.0), c1);
          float yz = surf(p.xz + vec2(0.0, 0.6), c2);
          vN = normalize(vec3(y - yx, 0.6, y - yz));
          p.y += y;
          vCrest = crest * clamp(uWaveAmp / 6.0, 0.0, 1.0);
          vH = y - swell(p.xz);
          vec4 w = modelMatrix * vec4(p, 1.0);
          vWorld = w.xyz;
          vec4 mv = viewMatrix * w;
          vFogDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 uFogColor; uniform float uFogD; uniform float uTime; uniform sampler2D uDepth;
        varying vec3 vWorld; varying float vCrest; varying float vFogDepth; varying float vH; varying vec3 vN;
        ${NOISE_GLSL}
        void main(){
          vec2 q = vWorld.xz;
          // riak kecil: dua lapis derau yang bergerak berlawanan, membuat kilau api dan cahaya bulan pecah-pecah
          float e = 0.35;
          float r0 = vnoise(q * 0.55 + uTime * 0.35) + vnoise(q * 1.3 - uTime * 0.5) * 0.5;
          float rx = vnoise((q + vec2(e, 0.0)) * 0.55 + uTime * 0.35) + vnoise((q + vec2(e, 0.0)) * 1.3 - uTime * 0.5) * 0.5;
          float rz = vnoise((q + vec2(0.0, e)) * 0.55 + uTime * 0.35) + vnoise((q + vec2(0.0, e)) * 1.3 - uTime * 0.5) * 0.5;
          vec3 n = normalize(vN + vec3(r0 - rx, 0.0, r0 - rz) * 0.9);
          vec3 v = normalize(cameraPosition - vWorld);
          float dep = texture2D(uDepth, (q - vec2(-350.0, -150.0)) / vec2(700.0, 420.0)).r;
          vec3 deep = vec3(0.02, 0.075, 0.10);
          vec3 shallow = vec3(0.05, 0.2, 0.2);
          vec3 c = mix(shallow, deep, smoothstep(0.0, 0.55, dep));
          // air dangkal ikut menyerap warna suasana (merah api, biru badai), jadi tidak tampil toska terang di adegan gelap
          c = mix(c, uFogColor * 0.8, 0.3);
          // muka gelombang tsunami tembus cahaya: hijau toska saat menjulang
          c = mix(c, vec3(0.10, 0.36, 0.34), clamp(vH * 0.09, 0.0, 0.7));
          float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
          vec3 r = reflect(-v, n);
          vec3 skyR = mix(uFogColor * 1.25, vec3(0.03, 0.04, 0.06), smoothstep(0.0, 0.6, r.y));
          c = mix(c, skyR, clamp(fres, 0.0, 1.0) * 0.85);
          c += vec3(1.0, 0.42, 0.16) * pow(max(dot(r, normalize(vec3(-1.0, 0.22, 0.1))), 0.0), 60.0) * 1.6;
          c += vec3(1.0, 0.3, 0.08) * pow(max(dot(r, normalize(vec3(-0.15, 0.2, -1.0))), 0.0), 80.0) * 1.2;
          // buih di bibir pantai: pita yang bergerak ke darat, dipecah derau
          float br = vnoise(q * 0.4 + uTime * 0.2);
          float shore = smoothstep(0.22, 0.0, dep);
          float bands = smoothstep(0.6, 1.0, sin(dep * 70.0 + uTime * 1.8 + br * 5.0)) * shore;
          float edge = smoothstep(0.06, 0.0, dep);
          float foamS = clamp(bands * 0.35 + edge * 0.7, 0.0, 1.0) * smoothstep(0.25, 0.6, br + 0.3);
          float crest = smoothstep(0.25, 0.75, vCrest + (vnoise(q * 0.7 + uTime) - 0.5) * 0.45);
          c = mix(c, vec3(0.86, 0.9, 0.88), max(foamS * 0.8, crest));
          float fog = 1.0 - exp(-uFogD * uFogD * vFogDepth * vFogDepth);
          gl_FragColor = vec4(mix(c, uFogColor, fog), 1.0); ${LIN}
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
          float life = fract(aSeed * 7.0 + uTime * 0.8);
          p.y = swell(p.xz) + t + 0.4 + life * 1.8 + uBreak * (2.0 + 10.0 * aSeed) * fract(aSeed * 13.0 + uTime * 1.4);
          p.z -= uBreak * 6.0 * fract(aSeed * 13.0 + uTime * 1.4);
          p.x += sin(uTime * 2.0 + aSeed * 40.0) * 0.6;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (2.0 + 3.0 * aSeed) * uPx * (120.0 / -mv.z);
          vA = max(crest * clamp(uWaveAmp / 5.0, 0.0, 1.0), uBreak * exp(-pow((p.x-62.0)/24.0, 2.0)) * (1.0 - fract(aSeed * 13.0 + uTime * 1.4)));
        }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(0.95, 0.97, 0.96, smoothstep(0.5, 0.1, d) * vA * 0.9); ${LIN} }`,
    })
  );
  foam.frustumCulled = false;
  scene.add(foam);

  // genangan banjir setelah gelombang pecah di teluk
  const floodU = { uTime: waterU.uTime, uOpacity: { value: 0 } };
  const flood = new THREE.Mesh(
    new THREE.PlaneGeometry(64, 36, 64, 36).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: floodU,
      vertexShader: `uniform float uTime; varying vec2 vXZ;
        void main(){ vec3 p = position; p.y += 0.12 * sin(p.x * 0.6 + uTime * 2.2) * sin(p.z * 0.7 - uTime * 1.7); vXZ = p.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform float uTime; uniform float uOpacity; varying vec2 vXZ;
        void main(){
          float r = 0.5 + 0.5 * sin(vXZ.x * 1.3 + uTime * 3.0) * sin(vXZ.y * 1.1 - uTime * 2.4);
          vec3 c = mix(vec3(0.24, 0.27, 0.2), vec3(0.36, 0.42, 0.36), r);
          float edge = smoothstep(32.0, 24.0, abs(vXZ.x)) * smoothstep(18.0, 12.0, abs(vXZ.y));
          gl_FragColor = vec4(c, uOpacity * edge); ${LIN}
        }`,
    })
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
    scene.add(shade(g));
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
  // Titik pencatatan berupa "blok": inti menyala, rangka yang berputar, cincin di tanah, dan label langkahnya.
  // Label diambil dari teks halaman, jadi adegan dan teks selalu memakai kata yang sama.
  const stepNames = [...document.querySelectorAll(".lp-trace-step")].map((el) => el.textContent.trim());
  const STEP_FALLBACK = ["1 · Masuk", "2 · Tersimpan", "3 · Keluar", "4 · Diterima", "5 · Diperiksa"];
  const makeLabel = (text) => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const draw = () => {
      const g = c.getContext("2d");
      g.clearRect(0, 0, 512, 128);
      const font = getComputedStyle(document.body).fontFamily || "sans-serif";
      g.font = `600 54px ${font}`;
      const w = Math.min(500, g.measureText(text).width + 56);
      const x0 = (512 - w) / 2;
      g.fillStyle = "rgba(10,11,9,0.82)";
      g.beginPath();
      g.roundRect(x0, 22, w, 84, 10);
      g.fill();
      g.strokeStyle = "rgba(255,138,84,0.55)";
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = "#f4efe6";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, 256, 66);
      tex.needsUpdate = true;
    };
    draw();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
    return tex;
  };
  const edgeBox = new THREE.EdgesGeometry(new THREE.BoxGeometry(2.6, 2.6, 2.6));
  const nodes = stops.map((t, i) => {
    const g = new THREE.Group();
    g.position.copy(trail.getPointAt(Math.min(t, 0.999)));
    const first = i === 0;
    const core = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.35, 1.35), new THREE.MeshBasicMaterial({ color: first ? 0xff7a3a : 0xd9b896 }));
    core.position.y = 1.4;
    const shell = new THREE.LineSegments(edgeBox, new THREE.LineBasicMaterial({ color: 0xff8a54, transparent: true, opacity: 0.9 }));
    shell.position.y = 1.4;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.7, 2.0, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xff8a54, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    ring.position.y = 0.05;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.3, 22, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: first ? 0xff5a26 : 0xffe6c8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    beam.position.y = 11;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeLabel(stepNames[i] || STEP_FALLBACK[i]), transparent: true, depthWrite: false, opacity: 0 }));
    label.scale.set(8, 2, 1);
    label.position.y = 4.6;
    label.renderOrder = 5;
    g.add(core, shell, ring, beam, label);
    g.scale.setScalar(0.001);
    scene.add(g);
    return { g, core, shell, ring, beam, label, t, lit: 0 };
  });
  // Paket transaksi: tiga komet kecil yang melaju di sepanjang jejak yang sudah terbuka.
  const PK = 3;
  const TAIL = 18;
  const pkPos = new Float32Array(PK * TAIL * 3);
  const pkFade = new Float32Array(PK * TAIL);
  for (let i = 0; i < PK * TAIL; i++) pkFade[i] = 1 - (i % TAIL) / TAIL;
  const pkGeo = new THREE.BufferGeometry();
  pkGeo.setAttribute("position", new THREE.BufferAttribute(pkPos, 3));
  pkGeo.setAttribute("aFade", new THREE.BufferAttribute(pkFade, 1));
  const packets = new THREE.Points(
    pkGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uPx: { value: renderer.getPixelRatio() } },
      vertexShader: `attribute float aFade; uniform float uPx; varying float vF;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = (1.2 + 4.8 * aFade * aFade) * uPx * (140.0 / -mv.z); vF = aFade; }`,
      fragmentShader: `varying float vF; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
        vec3 c = mix(vec3(1.0, 0.45, 0.15), vec3(1.0, 0.95, 0.85), vF * vF);
        gl_FragColor = vec4(c * (0.8 + 0.7 * vF * vF), smoothstep(0.5, 0.0, d) * vF); ${LIN} }`,
    })
  );
  packets.frustumCulled = false;
  scene.add(packets);

  // ---------- kamera: satu bidikan per bagian (didefinisikan di sini agar pohon bisa menghindari jalur pandang) ----------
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

  // ---------- pepohonan ----------
  const nearTrail = (x, z) => {
    for (let i = 0; i < pts.length; i += 5) {
      const dx = pts[i].x - x;
      const dz = pts[i].z - z;
      if (dx * dx + dz * dz < 8) return true;
    }
    return false;
  };
  // Titik-titik di garis pandang kamera yang rendah: pohon di dekatnya dibuang agar tidak menutupi bidikan.
  const sightPts = [];
  {
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let k = 0; k <= 80; k++) {
      camCurve.getPoint(k / 80, a);
      lookCurve.getPoint(k / 80, b);
      for (let s = 0; s <= 0.7; s += 0.05) {
        const p = a.clone().lerp(b, s);
        if (p.y - heightAt(p.x, p.z) < 13) sightPts.push(p);
      }
    }
  }
  const inSight = (x, z) => sightPts.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 100);
  const MOSQUE = new THREE.Vector3(-29, 0, -9);
  const treeOk = (x, z) => {
    const y = heightAt(x, z);
    if (y < 1.3) return false;
    if (townMask(x, z) > 0.3 || mudMask(x, z) > 0.03) return false;
    if (x > 100 && x < 130 && z > -16 && z < 12) return false;
    if (x > 44 && x < 82 && z > -4 && z < 16) return false;
    if (Math.hypot(x - VOLC.x, z - VOLC.z) < 34) return false;
    if (Math.hypot(x - MOSQUE.x, z - MOSQUE.z) < 7) return false;
    return !nearTrail(x, z) && !inSight(x, z);
  };
  const live = [];
  const dead = [];
  const palms = [];
  const target = small ? 1300 : 2600;
  for (let guard = 0; live.length + dead.length < target && guard < target * 8; guard++) {
    const x = -142 + rnd() * 276;
    const z = -72 + rnd() * 110;
    if (!treeOk(x, z)) continue;
    (fireMask(x) >= 0.55 ? dead : live).push([x, z]);
  }
  // nyiur di sepanjang pantai selatan
  for (let guard = 0; palms.length < (small ? 70 : 140) && guard < 4000; guard++) {
    const x = -140 + rnd() * 280;
    const z = coastZ(x) - 1 - rnd() * 7;
    const y = heightAt(x, z);
    if (y < 0.5 || y > 3.2 || fireMask(x) > 0.3 || nearTrail(x, z) || inSight(x, z)) continue;
    if (x > 44 && x < 82 && z > -4 && z < 16) continue;
    palms.push([x, z]);
  }
  // Angin: puncak pohon bergoyang, pangkalnya diam. Fasenya dari posisi pohon, jadi hutan bergelombang, tidak serempak.
  const windMat = (opts) => {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...opts });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = timeU;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;").replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17;
          float bend = max(position.y - 0.9, 0.0);
          transformed.x += (sin(uTime * 1.4 + ph) * 0.05 + sin(uTime * 3.1 + ph * 2.0) * 0.015) * bend * bend * 0.5;
          transformed.z += cos(uTime * 1.1 + ph) * 0.03 * bend * bend * 0.5;
        #endif`
      );
    };
    return m;
  };
  const conifer = merge([
    [new THREE.CylinderGeometry(0.12, 0.2, 1.4, 5), 0x4a3424, at(0, 0.7, 0)],
    [new THREE.ConeGeometry(1.05, 2.3, 7), 0x2e6a3e, at(0, 2.0, 0)],
    [new THREE.ConeGeometry(0.78, 1.8, 7), 0x3a7c48, at(0, 3.05, 0, 0, 0.4)],
    [new THREE.ConeGeometry(0.46, 1.2, 6), 0x4a8e52, at(0, 3.9, 0, 0, 0.9)],
  ]);
  const broad = merge([
    [new THREE.CylinderGeometry(0.14, 0.24, 1.9, 5), 0x51392a, at(0, 0.95, 0)],
    [new THREE.IcosahedronGeometry(1.25, 0), 0x3c7a3a, at(0, 2.5, 0, 0.3, 0.2, 0)],
    [new THREE.IcosahedronGeometry(0.85, 0), 0x4f8c44, at(0.6, 3.1, 0.3, 0.5, 0.8, 0.2)],
    [new THREE.IcosahedronGeometry(0.75, 0), 0x356e36, at(-0.55, 2.8, -0.4, 0.1, 1.4, 0.3)],
  ]);
  const palmParts = [];
  for (let k = 0; k < 4; k++) palmParts.push([new THREE.CylinderGeometry(0.11 - k * 0.012, 0.14 - k * 0.012, 1.05, 5), 0x7a5e44, at(k * k * 0.06, 0.5 + k * 1.0, 0, 0, 0, -0.06 * k)]);
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    const frond = new THREE.BoxGeometry(0.34, 0.05, 2.3).translate(0, 0, 1.1);
    palmParts.push([frond, k % 2 ? 0x4f8a3e : 0x3f7a36, at(0.6, 4.05, 0, 0.42 + (k % 3) * 0.1, a, 0)]);
  }
  const palmGeo = merge(palmParts);
  const plantTrees = (geom, list, scaleFn, colorFn, mat) => {
    const mesh = new THREE.InstancedMesh(geom, mat, list.length);
    list.forEach(([x, z], i) => {
      const s = scaleFn();
      eul.set(0, rnd() * 6.28, 0);
      q4.setFromEuler(eul);
      m4.compose(v3.set(x, heightAt(x, z) - 0.1, z), q4, sc.set(s, s * (0.85 + rnd() * 0.4), s));
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, colorFn(x, z));
    });
    shade(mesh);
    scene.add(mesh);
    return mesh;
  };
  const leafMat = windMat({});
  const coniferList = [];
  const broadList = [];
  live.forEach((p) => (p[1] < -20 || heightAt(p[0], p[1]) > 9 || rnd() < 0.35 ? coniferList : broadList).push(p));
  const scorch = (x) => smooth(-62, -78, x) * 0.75;
  const treeTint = (x, z) => tmp.setScalar(0.78 + rnd() * 0.42).lerp(C(0x2a2018), scorch(x)).multiply(C(heightAt(x, z) > 12 ? 0xd8e6d8 : 0xffffff));
  plantTrees(conifer, coniferList, () => 0.55 + rnd() * 0.6, treeTint, leafMat);
  plantTrees(broad, broadList, () => 0.6 + rnd() * 0.65, treeTint, leafMat);
  plantTrees(palmGeo, palms, () => 0.6 + rnd() * 0.35, () => tmp.setScalar(0.85 + rnd() * 0.3), leafMat);
  // pohon mati di area terbakar: batang hangus dengan dahan patah
  const snagGeo = merge([
    [new THREE.CylinderGeometry(0.09, 0.22, 3.6, 5), 0x1a1410, at(0, 1.8, 0)],
    [new THREE.CylinderGeometry(0.04, 0.08, 1.3, 4), 0x1a1410, at(0.4, 2.4, 0, 0, 0, -0.9)],
    [new THREE.CylinderGeometry(0.03, 0.06, 0.9, 4), 0x1a1410, at(-0.3, 2.9, 0.1, 0.3, 0, 0.8)],
  ]);
  const snagMesh = new THREE.InstancedMesh(snagGeo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), dead.length);
  dead.forEach(([x, z], i) => {
    const s = 0.6 + rnd() * 0.8;
    eul.set((rnd() - 0.5) * 0.18, rnd() * 6.28, (rnd() - 0.5) * 0.18);
    q4.setFromEuler(eul);
    m4.compose(v3.set(x, heightAt(x, z), z), q4, sc.set(s, s * (0.8 + rnd() * 0.9), s));
    snagMesh.setMatrixAt(i, m4);
  });
  shade(snagMesh);
  scene.add(snagMesh);

  // ---------- karhutla ----------
  const burning = dead.filter(([x]) => x < -86).filter(() => rnd() < (small ? 0.18 : 0.26));
  // Lidah api: kerucut yang tepinya memudar (tergantung sudut pandang), inti putih-kuning, ujung bergoyang dan
  // berkerut naik. Dengan pencampuran aditif, tumpukan lidah api terlihat seperti nyala, bukan benda padat.
  const flameMesh = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.8, 3.0, 10, 6, true).translate(0, 1.5, 0),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `uniform float uTime; varying float vY; varying float vRim; varying vec3 vCol;
        void main(){
          vec3 p = position;
          float ph = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;
          vY = p.y / 3.0;
          p.xz *= 1.0 + 0.28 * sin(p.y * 3.2 - uTime * 9.0 + ph);
          p.x += sin(uTime * 4.3 + ph) * 0.45 * vY * vY;
          p.z += cos(uTime * 3.7 + ph) * 0.3 * vY * vY;
          vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0);
          vec3 n = normalize(mat3(modelMatrix * instanceMatrix) * normal);
          vRim = abs(dot(n, normalize(cameraPosition - w.xyz)));
          vCol = instanceColor;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `varying float vY; varying float vRim; varying vec3 vCol;
        void main(){
          float core = pow(vRim, 1.6);
          vec3 hot = mix(vCol, vec3(1.0, 0.78, 0.4), core * (1.0 - vY) * 0.6);
          float fade = (1.0 - smoothstep(0.1, 0.95, vY)) * smoothstep(0.0, 0.08, vY);
          gl_FragColor = vec4(hot * core * fade * 0.75, 1.0); ${LIN}
        }`,
    }),
    burning.length
  );
  flameMesh.frustumCulled = false;
  const flameInfo = burning.map(([x, z]) => ({ x, z, y: heightAt(x, z) + 1.2 + rnd() * 2.2, ph: rnd() * 6.28, s: 0.8 + rnd() * 1.0 }));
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
  const particleSets = []; // untuk mengurangi jumlah partikel saat kualitas diturunkan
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
    particleSets.push({ obj: pts, count });
    return pts;
  };
  const head = `attribute float aSeed; attribute float aPower; uniform float uTime; uniform float uPx; varying float vLife; varying float vA; varying float vRot;`;
  const roundFS = (body) => `varying float vLife; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; ${body} ${LIN} }`;
  // Asap dan debu memakai tekstur gumpalan yang diputar pelan, jadi tidak terlihat seperti bulatan seragam.
  const puffFS = (body) => `uniform sampler2D uPuff; varying float vLife; varying float vA; varying float vRot;
    void main(){ vec2 pc = gl_PointCoord - 0.5; float cs = cos(vRot); float sn = sin(vRot); pc = mat2(cs, -sn, sn, cs) * pc;
      float k = texture2D(uPuff, pc + 0.5).a; if (k < 0.004) discard; ${body} ${LIN} }`;
  const puffU = { uPuff: { value: puffTex } };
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
      float size = (1.0 - life) * (4.5 + 9.0 * aPower) * (0.6 + aSeed);
      gl_PointSize = min(size * uPx * (80.0 / -mv.z), 34.0 * uPx);
      // yang terlalu dekat lensa dipudarkan supaya tidak jadi bulatan bokeh besar
      vLife = life; vA = smoothstep(0.0, 0.08, life) * (1.0 - life) * (0.35 + 0.65 * aPower) * smoothstep(6.0, 22.0, -mv.z);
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
      gl_PointSize = min((1.4 + 2.2 * aSeed) * uPx * (110.0 / -mv.z), 14.0 * uPx);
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
      gl_PointSize = min((${sizeA} + ${sizeB} * life) * (0.6 + aSeed) * uPx * (90.0 / -mv.z), 200.0 * uPx);
      vLife = life; vA = smoothstep(0.0, 0.2, life) * (1.0 - life) * (0.35 + 0.65 * aPower);
      vRot = aSeed * 6.28 + life * 1.6;
    }`;
  mkPoints({
    count: small ? 140 : 320,
    place: onLand(-140, -86, -36, 30),
    power: (x) => 0.3 + 0.7 * smooth(-88, -120, x),
    blending: THREE.NormalBlending,
    uniforms: puffU,
    vs: smokeVS("30.0", "26.0", "30.0", "56.0"),
    fs: puffFS(`vec3 c = mix(vec3(0.42, 0.17, 0.07), vec3(0.11, 0.10, 0.10), smoothstep(0.0, 0.45, vLife));
      gl_FragColor = vec4(c, k * vA * 0.9);`),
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
  // Jendela digambar di shader dinding: kisi per lantai, sebagian menyala hangat, berkedip saat guncangan.
  // Bangunan runtuh (warna gelap) tidak punya lampu. Atap lebih gelap, kaki dinding sedikit kotor.
  const winU = { value: 1 };
  const bldMat = new THREE.MeshLambertMaterial({ flatShading: true });
  bldMat.onBeforeCompile = (sh) => {
    sh.uniforms.uWinOn = winU;
    sh.uniforms.uTime = timeU;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLoc; varying vec3 vScl; varying vec3 vObjN; varying float vInst;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vLoc = position; vObjN = normal;
        #ifdef USE_INSTANCING
          vScl = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vInst = float(gl_InstanceID);
        #else
          vScl = vec3(1.0); vInst = 0.0;
        #endif`
      );
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uWinOn; uniform float uTime; varying vec3 vLoc; varying vec3 vScl; varying vec3 vObjN; varying float vInst; float winLit;\nfloat hh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        {
          vec3 S = vLoc * vScl;
          bool sideX = abs(vObjN.x) > 0.5;
          float roof = step(0.5, vObjN.y);
          vec2 uv = sideX ? vec2(S.z, S.y) : vec2(S.x, S.y);
          vec2 cell = uv / vec2(0.95, 1.15);
          vec2 g = fract(cell);
          vec2 id = floor(cell);
          float win = step(0.28, g.x) * step(g.x, 0.72) * step(0.32, g.y) * step(g.y, 0.74);
          win *= step(0.7, S.y) * step(S.y, vScl.y - 0.35) * (1.0 - roof) * (1.0 - step(0.5, -vObjN.y));
          float alive = step(0.2, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
          float lit = step(0.5, hh(id + vec2(vInst * 3.7, sideX ? 11.0 : 0.0)));
          float flick = step(0.35, hh(vec2(floor(uTime * 14.0), vInst + id.y)));
          winLit = win * lit * alive * mix(1.0, flick, 1.0 - uWinOn);
          diffuseColor.rgb *= mix(1.0, 0.32, win);
          diffuseColor.rgb *= mix(1.0, 0.5, roof);
          diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 0.9, S.y));
          // pita lantai: garis tipis gelap tiap 1,15 satuan
          diffuseColor.rgb *= mix(1.0, 0.82, (1.0 - roof) * step(0.94, fract(S.y / 1.15)) * step(0.7, S.y));
        }`
      )
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.68, 0.34) * 1.6 * winLit;"
      );
  };
  const bldMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), bldMat, blds.length);
  const wallPalette = [0xd8d2c4, 0xc9cfd2, 0xe0d4a8, 0xb9c8b4, 0xd6b8a0, 0xeae6dc];
  blds.forEach((b, i) => bldMesh.setColorAt(i, b.collapsed ? tmp.set(0x5e574e) : tmp.set(wallPalette[Math.floor(rnd() * wallPalette.length)])));
  shade(bldMesh);
  // puing di sekitar bangunan yang runtuh
  const rubbleList = [];
  blds.filter((b) => b.collapsed).forEach((b) => {
    for (let k = 0; k < 9; k++) rubbleList.push([b.x + (rnd() - 0.5) * (b.w + 3), b.z + (rnd() - 0.5) * (b.d + 3), 0.25 + rnd() * 0.55]);
  });
  const rubble = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x7d756a, flatShading: true }), Math.max(1, rubbleList.length));
  rubbleList.forEach(([x, z, s], i) => {
    eul.set(rnd() * 3, rnd() * 3, rnd() * 3);
    q4.setFromEuler(eul);
    m4.compose(v3.set(x, heightAt(x, z) + s * 0.3, z), q4, sc.set(s * 1.4, s * 0.6, s));
    rubble.setMatrixAt(i, m4);
  });
  shade(rubble);
  scene.add(rubble);
  // masjid di tepi kota: bangunan yang tetap berdiri, jadi patokan saat kamera mendekat
  {
    const my = heightAt(MOSQUE.x, MOSQUE.z);
    const white = new THREE.MeshLambertMaterial({ color: 0xece6d8, flatShading: true });
    const green = new THREE.MeshLambertMaterial({ color: 0x2f7a5c, flatShading: true });
    const m = new THREE.Group();
    const hall = new THREE.Mesh(new THREE.BoxGeometry(6, 3.2, 6).translate(0, 1.6, 0), white);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.8, 16).translate(0, 3.6, 0), white);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.25, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 4.0, 0), green);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 9, 8).translate(4.2, 4.5, 2.6), white);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.6, 8).translate(4.2, 9.8, 2.6), green);
    m.add(hall, drum, dome, tower, cap);
    m.position.set(MOSQUE.x, my, MOSQUE.z);
    m.rotation.y = 0.3;
    scene.add(shade(m));
  }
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
    uniforms: { uQuake: quakeU, ...puffU },
    vs: `${head} uniform float uQuake; void main(){
      float life = fract(uTime * (0.25 + aSeed * 0.3) + aSeed * 9.0);
      vec3 p = position;
      p.y += 0.3 + life * (4.0 + 5.0 * aSeed);
      p.x += sin(aSeed * 50.0 + uTime) * 1.5 * life;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = min((12.0 + 30.0 * life) * uPx * (90.0 / -mv.z), 120.0 * uPx);
      vLife = life; vA = (1.0 - life) * smoothstep(0.0, 0.15, life) * uQuake;
      vRot = aSeed * 6.28 + life;
    }`,
    fs: puffFS(`gl_FragColor = vec4(0.62, 0.55, 0.46, k * vA * 1.1);`),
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
    scene.add(shade(t));
  }

  // ---------- tanah longsor ----------
  const slideU = { value: 0 };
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
  shade(rocks, true, false);
  scene.add(rocks);
  const mudN = small ? 260 : 520;
  const mudGeo = new THREE.BufferGeometry();
  const mudPos = new Float32Array(mudN * 3);
  mudGeo.setAttribute("position", new THREE.BufferAttribute(mudPos, 3));
  const mudInfo = Array.from({ length: mudN }, () => ({ seed: rnd(), lat: rnd() * 2 - 1, sp: 0.1 + rnd() * 0.12 }));
  // lumpur: gumpalan lebar yang saling menumpuk, jadi terbaca sebagai aliran, bukan deretan titik
  const mud = new THREE.Points(mudGeo, new THREE.PointsMaterial({ map: puffTex, color: 0x8a6038, size: 2.6, transparent: true, opacity: 1, depthWrite: false }));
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
    uniforms: { uSlide: slideU, ...puffU },
    vs: `${head} uniform float uSlide; void main(){
      float life = fract(uTime * (0.12 + aSeed * 0.1) + aSeed * 3.0);
      vec3 p = position;
      p.y += 0.5 + life * (6.0 + 6.0 * aSeed);
      p.x += life * 4.0;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = min((16.0 + 36.0 * life) * (1.0 + uSlide) * uPx * (90.0 / -mv.z), 200.0 * uPx);
      vLife = life; vA = (1.0 - life) * smoothstep(0.0, 0.2, life) * (0.45 + 0.9 * uSlide);
      vRot = aSeed * 6.28 + life * 1.2;
    }`,
    fs: puffFS(`gl_FragColor = vec4(0.45, 0.35, 0.25, k * vA * 0.85);`),
  });
  // rumah yang tertimbun di kaki longsoran
  for (let i = 0; i < 3; i++) {
    const p = slidePoint(0.9 + i * 0.03, (i - 1) * 3.2, new THREE.Vector3());
    const h = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 2.2), hutMat);
    h.position.set(p.x, p.y + 0.2, p.z);
    h.rotation.set(0.25 * (i - 1), rnd(), 0.3);
    scene.add(shade(h));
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
  // kolom abu: bagian bawah diterangi lava (oranye), makin tinggi makin kelabu dan melebar terbawa angin
  mkPoints({
    count: small ? 200 : 420,
    place: () => [crater.x + (rnd() - 0.5) * 6, crater.y, crater.z + (rnd() - 0.5) * 6],
    blending: THREE.NormalBlending,
    uniforms: puffU,
    vs: `${head} void main(){
      float life = fract(uTime * (0.03 + aSeed * 0.025) + aSeed * 11.0);
      vec3 p = position;
      p.y += life * (60.0 + 30.0 * aSeed);
      p.x += life * life * (55.0 + 20.0 * aSeed);
      p.z += sin(aSeed * 40.0) * 12.0 * life;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = min((34.0 + 140.0 * life) * (0.6 + aSeed) * uPx * (90.0 / -mv.z), 260.0 * uPx);
      vLife = life; vA = smoothstep(0.0, 0.1, life) * (1.0 - life);
      vRot = aSeed * 6.28 + life * 2.0;
    }`,
    fs: puffFS(`vec3 c = mix(vec3(0.75, 0.26, 0.08), vec3(0.15, 0.13, 0.13), smoothstep(0.0, 0.3, vLife));
      gl_FragColor = vec4(c, k * vA * 1.1);`),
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

  // ---------- peristiwa tambahan ----------
  // Gempa: dua gelombang kejut melingkar di tanah dan puing yang jatuh dari gedung saat guncangan.
  const rings = [0, 1].map(() => {
    const r = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1, 72).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffc890, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
    );
    r.position.set(TOWN.x, heightAt(TOWN.x, TOWN.z) + 0.35, TOWN.z);
    scene.add(r);
    return r;
  });
  const standing = blds.filter((b) => !b.collapsed);
  const debN = small ? 40 : 90;
  const debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0x8c857a, flatShading: true }), debN);
  const debInfo = Array.from({ length: debN }, () => {
    const b = standing[Math.floor(rnd() * standing.length)];
    return {
      x: b.x + (rnd() - 0.5) * b.w, z: b.z + (rnd() - 0.5) * b.d, top: b.y + b.h * (0.55 + rnd() * 0.45), ground: b.y + 0.15,
      delay: rnd() * 1.4, vx: (rnd() - 0.5) * 2.4, vz: (rnd() - 0.5) * 2.4, s: 0.18 + rnd() * 0.4,
      ax: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(),
    };
  });
  scene.add(debris);

  // Longsor: hujan deras di atas bukit dan petir yang menyambar puncaknya.
  const rainN = small ? 700 : 1600;
  const rainPos = new Float32Array(rainN * 6);
  const rainSeed = new Float32Array(rainN * 2);
  const rainEnd = new Float32Array(rainN * 2);
  for (let i = 0; i < rainN; i++) {
    const x = -18 + rnd() * 44;
    const z = -36 + rnd() * 52;
    const sd = rnd();
    for (let k = 0; k < 2; k++) {
      rainPos.set([x, 0, z], (i * 2 + k) * 3);
      rainSeed[i * 2 + k] = sd;
      rainEnd[i * 2 + k] = k;
    }
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
  rainGeo.setAttribute("aSeed", new THREE.BufferAttribute(rainSeed, 1));
  rainGeo.setAttribute("aEnd", new THREE.BufferAttribute(rainEnd, 1));
  const rainU = { value: 0.6 };
  const rain = new THREE.LineSegments(
    rainGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uRain: rainU },
      vertexShader: `attribute float aSeed; attribute float aEnd; uniform float uTime;
        void main(){ vec3 p = position; float life = fract(uTime * (0.9 + aSeed * 0.5) + aSeed * 17.0);
          p.y = 40.0 - life * 44.0 + aEnd * 1.6; p.x += life * 4.0 + aEnd * 0.25;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform float uRain; void main(){ gl_FragColor = vec4(0.72, 0.8, 0.9, 0.22 * uRain); ${LIN} }`,
    })
  );
  rain.frustumCulled = false;
  scene.add(rain);
  particleSets.push({ obj: rain, count: rainN * 2 });
  const boltMat = new THREE.MeshBasicMaterial({ color: 0xeef3ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const bolt = new THREE.Mesh(new THREE.BufferGeometry(), boltMat);
  scene.add(bolt);
  const flashLight = new THREE.PointLight(0xc8d8ff, 0, 90, 1.6);
  flashLight.position.set(HILL.x, heightAt(HILL.x, HILL.z) + 30, HILL.z);
  scene.add(flashLight);
  let nextStrike = 3.5;
  let strikeT = -10;
  const strike = (t) => {
    const top = new THREE.Vector3(HILL.x + (rnd() - 0.5) * 30, 90, HILL.z + (rnd() - 0.5) * 24);
    const end = new THREE.Vector3(HILL.x + (rnd() - 0.5) * 6, heightAt(HILL.x, HILL.z) + 0.5, HILL.z + (rnd() - 0.5) * 6);
    const path = new THREE.CurvePath();
    let prev = top;
    for (let i = 1; i <= 16; i++) {
      const p = top.clone().lerp(end, i / 16);
      if (i < 16) {
        p.x += (rnd() - 0.5) * 6;
        p.z += (rnd() - 0.5) * 6;
      }
      path.add(new THREE.LineCurve3(prev, p));
      prev = p;
    }
    bolt.geometry.dispose();
    bolt.geometry = new THREE.TubeGeometry(path, 64, 0.3, 4, false);
    strikeT = t;
    nextStrike = t + 6 + rnd() * 7;
  };

  // Gunung api: aliran lava menuruni alur lereng (titik bercahaya, posisi diikat ke permukaan lereng).
  const lavaN = small ? 160 : 380;
  const lavaPos = new Float32Array(lavaN * 3);
  const lavaInfo = Array.from({ length: lavaN }, () => ({ k: Math.floor(rnd() * 7), seed: rnd(), sp: 0.035 + rnd() * 0.03, jit: (rnd() - 0.5) * 0.06 }));
  const lavaGeo = new THREE.BufferGeometry();
  lavaGeo.setAttribute("position", new THREE.BufferAttribute(lavaPos, 3));
  const lava = new THREE.Points(
    lavaGeo,
    new THREE.PointsMaterial({ map: glowTex, color: 0xff6a1a, size: 2.6, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  lava.frustumCulled = false;
  scene.add(lava);

  // Tsunami: perahu nelayan terangkat gelombang. Tinggi air dihitung dengan rumus yang sama dengan shader laut.
  const waveH = (x, z) => {
    const t = waterU.uTime.value;
    const sw = 0.28 * Math.sin(x * 0.15 + t * 1.1) + 0.2 * Math.sin(z * 0.22 - t * 1.4) + 0.1 * Math.sin((x + z) * 0.4 + t * 2.0);
    const bay = Math.exp(-(((x - 62) / 30) ** 2));
    const dz = z - waterU.uWaveZ.value;
    const front = dz < 0 ? Math.exp(-((dz / 2.6) ** 2)) : Math.exp(-((dz / 7.5) ** 2));
    const wz = waterU.uWaveZ.value;
    const trail = smooth(wz, wz + 10, z) * (1 - smooth(wz + 10, wz + 40, z)) * 0.34;
    const draw = waterU.uDraw.value * bay * smooth(wz - 3, wz - 14, z) * 2.6;
    return sw + waterU.uWaveAmp.value * bay * (front + trail) - draw;
  };
  const boatHull = new THREE.MeshLambertMaterial({ color: 0x8a4a2a, flatShading: true });
  const boatCabin = new THREE.MeshLambertMaterial({ color: 0xe6e0d0, flatShading: true });
  const boats = [[54, 26], [61, 31], [68, 24], [72, 34], [57, 37]].map(([x, z], i) => {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.55, 3), boatHull);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 0.9), boatCabin);
    cabin.position.set(0, 0.55, -0.3);
    g.add(hull, cabin);
    g.position.set(x, 0, z);
    g.rotation.y = i * 0.9;
    scene.add(shade(g, true, false));
    return { g, x, z, ph: i * 1.7 };
  });

  // Banjir: puing kayu mengapung di genangan setelah gelombang masuk.
  const floatN = 18;
  const floaters = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.18, 0.4), new THREE.MeshLambertMaterial({ color: 0x5a4430, flatShading: true }), floatN);
  const floatInfo = Array.from({ length: floatN }, () => ({ x: 46 + rnd() * 32, z: -4 + rnd() * 16, ry: rnd() * 6, ph: rnd() * 6 }));
  scene.add(floaters);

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
    scene.add(shade(t));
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
  // tumpukan kardus bantuan di tengah posko
  const crateList = [];
  for (let k = 0; k < 22; k++) {
    const layer = k < 12 ? 0 : k < 19 ? 1 : 2;
    const idx = layer === 0 ? k : layer === 1 ? k - 12 : k - 19;
    crateList.push([POSKO.x - 3 + (idx % 4) * 0.95 + layer * 0.45, layer * 0.8, POSKO.z + 2.4 + Math.floor(idx / 4) * 0.95 + layer * 0.3]);
  }
  const crates = new THREE.InstancedMesh(new THREE.BoxGeometry(0.85, 0.75, 0.85).translate(0, 0.375, 0), new THREE.MeshLambertMaterial({ color: 0xb88a58, flatShading: true }), crateList.length);
  crateList.forEach(([x, y, z], i) => {
    eul.set(0, (rnd() - 0.5) * 0.3, 0);
    q4.setFromEuler(eul);
    m4.compose(v3.set(x, heightAt(x, z) + y, z), q4, sc.setScalar(1));
    crates.setMatrixAt(i, m4);
  });
  shade(crates);
  scene.add(crates);

  // ---------- kehidupan: orang, truk bantuan, helikopter SAR ----------
  // Orang: badan dan kepala sederhana. Pengungsi berkumpul di tenda kota; di posko, warga antre menuju kardus bantuan.
  const personGeo = merge([
    [new THREE.CylinderGeometry(0.2, 0.26, 0.95, 6), 0xffffff, at(0, 0.48, 0)],
    [new THREE.SphereGeometry(0.17, 8, 6), 0xe0b48c, at(0, 1.13, 0)],
  ]);
  const shirt = [0x2f6fa8, 0xd9380f, 0xe8e0cc, 0x3c8a5a, 0xe0b040, 0x6a4a8a, 0x8a3030];
  const crowd = [];
  for (let k = 0; k < 26; k++) {
    const x = -36 + rnd() * 14;
    const z = 9 + rnd() * 11;
    crowd.push({ x, z, ry: rnd() * 6.28, ph: rnd() * 6.28, q: -1 });
  }
  const QN = small ? 18 : 30;
  for (let k = 0; k < QN; k++) crowd.push({ x: 0, z: 0, ry: 0, ph: rnd() * 6.28, q: k / QN });
  for (let k = 0; k < 10; k++) {
    const a = rnd() * 6.28;
    crowd.push({ x: POSKO.x + Math.cos(a) * (3 + rnd() * 6), z: POSKO.z + Math.sin(a) * (3 + rnd() * 5), ry: rnd() * 6.28, ph: rnd() * 6.28, q: -1 });
  }
  const people = new THREE.InstancedMesh(personGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), crowd.length);
  crowd.forEach((p, i) => people.setColorAt(i, tmp.set(shirt[i % shirt.length])));
  shade(people, true, false);
  scene.add(people);
  // jalur antrean: dari tepi dataran menuju kardus
  const queuePath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(POSKO.x - 18, 0, POSKO.z + 14),
    new THREE.Vector3(POSKO.x - 10, 0, POSKO.z + 9),
    new THREE.Vector3(POSKO.x - 4, 0, POSKO.z + 6),
    new THREE.Vector3(POSKO.x - 1.5, 0, POSKO.z + 4.6),
  ]);

  // Truk bantuan: menyusuri jejak dana sampai titik yang sudah terbuka, lampu depannya menyala.
  const truckGeo = merge([
    [new THREE.BoxGeometry(1.1, 1.0, 0.95), 0xe8e4da, at(0, 0.75, 1.15)],
    [new THREE.BoxGeometry(1.0, 0.35, 0.9), 0x223038, at(0, 1.05, 1.25)],
    [new THREE.BoxGeometry(1.2, 1.25, 2.0), 0xd9a24a, at(0, 0.88, -0.45)],
    [new THREE.BoxGeometry(1.25, 0.18, 2.0), 0xd9380f, at(0, 0.6, -0.45)],
    [new THREE.CylinderGeometry(0.24, 0.24, 1.3, 8), 0x161616, at(0, 0.24, 1.1, 0, 0, Math.PI / 2)],
    [new THREE.CylinderGeometry(0.24, 0.24, 1.3, 8), 0x161616, at(0, 0.24, -1.0, 0, 0, Math.PI / 2)],
  ]);
  const TRUCKS = small ? 3 : 5;
  const trucks = new THREE.InstancedMesh(truckGeo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), TRUCKS);
  shade(trucks, true, false);
  scene.add(trucks);
  const headPos = new Float32Array(TRUCKS * 2 * 3);
  const headGeo = new THREE.BufferGeometry();
  headGeo.setAttribute("position", new THREE.BufferAttribute(headPos, 3));
  const headLights = new THREE.Points(headGeo, new THREE.PointsMaterial({ map: glowTex, color: 0xffe2b0, size: 2.4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  headLights.frustumCulled = false;
  scene.add(headLights);
  const truckU = Array.from({ length: TRUCKS }, (_, k) => k / TRUCKS);

  // Helikopter SAR berputar di atas teluk dengan lampu sorot ke air.
  const heli = new THREE.Group();
  const heliBody = merge([
    [new THREE.SphereGeometry(1, 12, 8), 0xe8e4da, new THREE.Matrix4().makeScale(1.0, 0.95, 1.6)],
    [new THREE.CylinderGeometry(0.16, 0.3, 3.6, 6), 0xd9380f, at(0, 0.25, -2.6, Math.PI / 2 - 0.08, 0, 0)],
    [new THREE.BoxGeometry(0.1, 1.0, 0.6), 0xd9380f, at(0, 0.7, -4.3)],
    [new THREE.BoxGeometry(0.1, 0.1, 2.4), 0x333333, at(0.7, -1.05, 0)],
    [new THREE.BoxGeometry(0.1, 0.1, 2.4), 0x333333, at(-0.7, -1.05, 0)],
    [new THREE.SphereGeometry(0.62, 10, 6), 0x1c2a34, at(0, 0.18, 0.95, 0, 0, 0, 1)],
  ]);
  heli.add(new THREE.Mesh(heliBody, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
  const rotor = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.05, 0.3), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.55 }));
  rotor.position.y = 1.15;
  const rotor2 = rotor.clone();
  rotor2.rotation.y = Math.PI / 2;
  const rotorHub = new THREE.Group();
  rotorHub.add(rotor, rotor2);
  const tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.4, 0.16), rotor.material);
  tailRotor.position.set(0.12, 0.7, -4.3);
  heli.add(rotorHub, tailRotor);
  // Sorot lampu: memudar ke bawah dan ke tepi silinder, jadi terbaca sebagai berkas cahaya di udara berasap, bukan kerucut padat.
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { opacity: { value: 0.1 } },
    vertexShader: `varying float vV; varying float vRim;
      void main(){ vV = uv.y; vec4 w = modelMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(modelMatrix) * normal);
        vRim = abs(dot(n, normalize(cameraPosition - w.xyz)));
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float opacity; varying float vV; varying float vRim;
      void main(){ float a = opacity * pow(vRim, 2.0) * (0.25 + 0.75 * vV * vV);
        gl_FragColor = vec4(1.0, 0.95, 0.85, a); ${LIN} }`,
  });
  const searchBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 3.2, 1, 16, 1, true).translate(0, -0.5, 0), beamMat);
  scene.add(searchBeam);
  const spot = new THREE.Mesh(
    new THREE.CircleGeometry(3.6, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: glowTex, color: 0xfff1d8, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  scene.add(spot);
  const navPos = new Float32Array(6);
  const navCol = new Float32Array([1, 0.15, 0.1, 0.2, 1, 0.3]);
  const navGeo = new THREE.BufferGeometry();
  navGeo.setAttribute("position", new THREE.BufferAttribute(navPos, 3));
  navGeo.setAttribute("color", new THREE.BufferAttribute(navCol, 3));
  const navLights = new THREE.Points(navGeo, new THREE.PointsMaterial({ map: glowTex, vertexColors: true, size: 2.2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  navLights.frustumCulled = false;
  scene.add(heli, navLights);
  shade(heli, true, false);
  const HELI_C = new THREE.Vector3(62, 15, 22);

  // butiran cahaya keemasan yang naik pelan di posko saat fajar: tanda bantuan sudah sampai
  const dawnU = { value: 0 };
  mkPoints({
    count: small ? 60 : 140,
    place: () => [POSKO.x + (rnd() - 0.5) * 26, heightAt(POSKO.x, POSKO.z) + rnd() * 2, POSKO.z + (rnd() - 0.5) * 22],
    uniforms: { uDawn: dawnU },
    vs: `${head} uniform float uDawn; void main(){
      float life = fract(uTime * (0.04 + aSeed * 0.05) + aSeed * 7.0);
      vec3 p = position;
      p.y += life * (9.0 + 6.0 * aSeed);
      p.x += sin(uTime * 0.6 + aSeed * 30.0) * 1.2;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = (1.6 + 2.0 * aSeed) * uPx * (110.0 / -mv.z);
      vLife = life; vA = sin(life * 3.14159) * uDawn;
    }`,
    fs: roundFS(`gl_FragColor = vec4(1.0, 0.82, 0.5, smoothstep(0.5, 0.05, d) * vA * 0.9);`),
  });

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

  // Suara hidup secara default. Browser menahannya sampai interaksi pertama, jadi dicoba sekarang dan pada
  // klik, ketukan, atau tombol keyboard pertama. Tombol M membisukan dan menyalakan lagi (cadangan aksesibilitas).
  const unlockEvents = ["pointerdown", "keydown", "touchend", "click"];
  const refreshHint = () => {
    if (soundHint) soundHint.hidden = !scrolly || sound.running || sound.muted || !visible;
  };
  const unlock = () => {
    sound.start();
    refreshHint();
    if (sound.running) unlockEvents.forEach((ev) => removeEventListener(ev, unlock, true));
  };
  if (scrolly) {
    sound.start();
    sound.onState(() => {
      refreshHint();
      if (sound.running) unlockEvents.forEach((ev) => removeEventListener(ev, unlock, true));
    });
    unlockEvents.forEach((ev) => addEventListener(ev, unlock, { capture: true, passive: true }));
    addEventListener("keydown", (ev) => {
      if ((ev.key === "m" || ev.key === "M") && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")) {
        sound.toggleMute();
        refreshHint();
      }
    });
  }

  const basePR = renderer.getPixelRatio();
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.25 : 1.5));
  composer.addPass(new RenderPass(scene, camera));
  let bloomPass = null;
  if (useBloom) {
    bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.55, 0.7);
    composer.addPass(bloomPass);
  }
  // Gradasi akhir: warna per zona, sedikit lebih jenuh, vinyet agar mata tertuju ke tengah, sedikit pergeseran
  // warna di tepi lensa, dan butiran film halus supaya gradasi gelap tidak bergaris.
  const grade = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uVig: { value: 0.5 },
      uSat: { value: 1.12 },
      uCA: { value: small ? 0 : 1 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uFlash: { value: 0 },
    },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform vec3 uTint; uniform float uVig; uniform float uSat; uniform float uCA; uniform vec2 uRes; uniform float uFlash;
      varying vec2 vUv;
      float h1(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 d = vUv - 0.5;
        float r2 = dot(d, d);
        vec2 off = d * r2 * 0.014 * uCA;
        vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, uSat) * uTint;
        c *= 1.0 - uVig * smoothstep(0.06, 0.62, r2) * (1.0 - uFlash * 0.6);
        float g = h1(vUv * uRes + fract(uTime * 7.13) * 91.7) - 0.5;
        c *= 1.0 + g * 0.07;
        c += g * 0.0015;
        gl_FragColor = vec4(max(c, 0.0), 1.0);
      }`,
  });
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  // Kualitas adaptif: bila perangkat lambat, resolusi, bayangan, dan bloom diturunkan bertahap agar animasi tetap
  // jalan dan halaman (data blockchain, tombol) tetap responsif.
  const QUALITY = [
    { pr: basePR, bloom: true, particles: 1, shadow: true },
    { pr: Math.min(basePR, 1), bloom: false, particles: 0.6, shadow: true },
    { pr: 0.7, bloom: false, particles: 0.25, shadow: false },
    { pr: 0.45, bloom: false, particles: 0.08, shadow: false },
  ];
  let quality = softGL ? QUALITY.length - 1 : 0;
  const applyQuality = () => {
    const q = QUALITY[quality];
    renderer.setPixelRatio(q.pr);
    composer.setPixelRatio(Math.min(q.pr, small ? 1.25 : 1.5));
    if (bloomPass) bloomPass.enabled = q.bloom;
    if (useShadow) sun.castShadow = q.shadow;
    for (const p of particleSets) p.obj.geometry.setDrawRange(0, Math.max(2, Math.floor((p.count * q.particles) / 2) * 2));
    resize();
  };

  const resize = () => {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    grade.uniforms.uRes.value.set(w, h);
    camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 66 : 50;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(stage);
  if (quality) applyQuality();
  else resize();
  if (softGL) root.classList.add("soft-gl");

  const clock = new THREE.Clock();
  let visible = true;
  new IntersectionObserver(([en]) => {
    visible = en.isIntersecting;
    if (visible && !document.hidden) sound.resume();
    else sound.pause();
    refreshHint();
  }).observe(stage);

  let progress = 0;
  let slideClock = 0;
  let lastQuakeCycle = -1;
  let lastWaveCycle = -1;
  let waveBroke = false;
  const zoneW = (c, r) => Math.exp(-((camLook.distanceTo(c) / r) ** 2));

  // Suasana per zona. Urutan: pembuka, karhutla, gempa, longsor, tsunami, posko.
  // Karhutla merah-jingga pekat, gempa debu cokelat, longsor kelabu kebiruan dan basah, tsunami biru laut,
  // posko hangat seperti fajar: perjalanan dari bencana menuju bantuan yang sampai.
  const MOODS = [
    { fog: 0x2a1a12, dens: 0.85, sun: 0xff9a60, sunI: 2.6, amb: 0x8a6a5c, ambI: 0.9, tint: [1.03, 0.98, 0.94] },
    { fog: 0x3a1a0c, dens: 1.15, sun: 0xff7a3a, sunI: 2.2, amb: 0x8a5040, ambI: 0.9, tint: [1.08, 0.96, 0.86] },
    { fog: 0x2e2620, dens: 1.0, sun: 0xffb080, sunI: 2.5, amb: 0x7a6a60, ambI: 0.95, tint: [1.03, 0.99, 0.95] },
    { fog: 0x1c242b, dens: 1.3, sun: 0xa8b8d0, sunI: 1.3, amb: 0x5a6670, ambI: 1.0, tint: [0.93, 0.99, 1.07] },
    { fog: 0x22323c, dens: 0.8, sun: 0xffa878, sunI: 2.6, amb: 0x6a7a8a, ambI: 1.15, tint: [0.95, 1.0, 1.05] },
    { fog: 0x6a4a38, dens: 0.75, sun: 0xffc890, sunI: 3.0, amb: 0xa08070, ambI: 1.2, tint: [1.05, 1.0, 0.93] },
  ].map((m) => ({ ...m, fogC: C(m.fog), sunC: C(m.sun), ambC: C(m.amb), tint0: m.tint[0], tint1: m.tint[1], tint2: m.tint[2] }));
  const moodW = new Array(MOODS.length).fill(0);
  const blendC = (out, key) => {
    out.setRGB(0, 0, 0);
    MOODS.forEach((m, i) => {
      out.r += m[key].r * moodW[i];
      out.g += m[key].g * moodW[i];
      out.b += m[key].b * moodW[i];
    });
  };
  const blendN = (key) => MOODS.reduce((s, m, i) => s + m[key] * moodW[i], 0);
  const UP = THREE.Object3D.DEFAULT_UP;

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
    // kamera melayang pelan di sekitar titik bidik agar adegan tidak terasa diam
    const drift = Math.sin(t * 0.13) * 0.07;
    v3.copy(camPos).sub(camLook).applyAxisAngle(THREE.Object3D.DEFAULT_UP, drift);
    camPos.copy(camLook).add(v3);
    camPos.y += Math.sin(t * 0.21) * 0.6;
    // pembukaan: kamera turun dari ketinggian dalam ~4 detik pertama
    const intro = scrolly && forceT === undefined ? (1 - smooth(0, 4.5, t)) ** 2 : 0;
    if (intro > 0) {
      v3.copy(camPos).sub(camLook).normalize();
      camPos.addScaledVector(v3, intro * 70).y += intro * 55;
    }
    const wQuake = zoneW(TOWN, 40);
    const wSlide = zoneW(new THREE.Vector3(6, 6, 6), 36);
    const wOcean = zoneW(BAY, 48);
    const wFire = zoneW(FIRE, 42);
    const wPosko = zoneW(POSKO, 36);
    const hero = 1 - smooth(0.4, 1.2, f);

    // suasana: kabut, cahaya, dan warna akhir berbaur menurut zona yang sedang dilihat
    moodW[0] = hero * 1.3;
    moodW[1] = wFire;
    moodW[2] = wQuake;
    moodW[3] = wSlide;
    moodW[4] = wOcean;
    moodW[5] = wPosko * 1.2;
    const wsum = moodW.reduce((a, b) => a + b, 0) || 1;
    for (let k = 0; k < moodW.length; k++) moodW[k] /= wsum;
    blendC(scene.fog.color, "fogC");
    fogS.copy(scene.fog.color).convertLinearToSRGB();
    scene.fog.density = FOG_D * blendN("dens");
    waterU.uFogD.value = scene.fog.density;
    blendC(sun.color, "sunC");
    blendC(ambient.color, "ambC");
    grade.uniforms.uTint.value.set(blendN("tint0"), blendN("tint1"), blendN("tint2"));

    // peristiwa: guncangan gempa (siklus 7 dtk) dan tsunami (siklus 16 dtk)
    const qp = (t % 7) / 7;
    const quake = qp < 0.32 ? Math.sin((qp / 0.32) * Math.PI) ** 1.3 : 0;
    quakeU.value = quake;
    const qCycle = Math.floor(t / 7);
    if (qCycle !== lastQuakeCycle) {
      lastQuakeCycle = qCycle;
      sound.crash(0.25 + 0.75 * wQuake);
    }
    rings.forEach((r, k) => {
      const kk = (qp - k * 0.07) / 0.3;
      const on = kk > 0 && kk < 1;
      r.visible = on;
      if (on) {
        r.scale.setScalar(2 + kk * 46);
        r.material.opacity = (1 - kk) * 0.75;
      }
    });
    for (let k = 0; k < debN; k++) {
      const d = debInfo[k];
      const age = qp * 7 - d.delay;
      if (age < 0 || qp > 0.97) {
        m4.makeScale(0.0001, 0.0001, 0.0001);
      } else {
        const fall = Math.min(age, Math.sqrt((2 * (d.top - d.ground)) / 9.8));
        const y = Math.max(d.ground, d.top - 4.9 * age * age);
        const shrink = 1 - smooth(0.85, 0.97, qp);
        q4.setFromAxisAngle(d.ax, fall * 6);
        m4.compose(v3.set(d.x + d.vx * fall, y, d.z + d.vz * fall), q4, sc.setScalar(d.s * shrink));
      }
      debris.setMatrixAt(k, m4);
    }
    debris.instanceMatrix.needsUpdate = true;
    const tp = (t % 16) / 16;
    let waveZ = 160;
    let amp = 0;
    let floodLv = 0;
    if (tp < 0.72) {
      const k = tp / 0.72;
      waveZ = 160 - (160 - (coastZ(62) + 3)) * k;
      amp = 1.5 + 9.5 * k * k;
    } else {
      const k = (tp - 0.72) / 0.28;
      waveZ = coastZ(62) + 3 - k * 6;
      amp = 11 * Math.max(0, 1 - k * 5);
      floodLv = smooth(0, 0.25, k) * (1 - smooth(0.45, 1, k));
    }
    waterU.uTime.value = t;
    waterU.uWaveZ.value = waveZ;
    waterU.uWaveAmp.value = amp;
    waterU.uDraw.value = tp < 0.72 ? smooth(0.38, 0.62, tp) : Math.max(0, 1 - (tp - 0.72) / 0.03);
    waterU.uBreak.value = tp >= 0.72 && tp < 0.88 ? Math.sin(((tp - 0.72) / 0.16) * Math.PI) : 0;
    const wCycle = Math.floor(t / 16);
    if (wCycle !== lastWaveCycle) {
      lastWaveCycle = wCycle;
      waveBroke = false;
    }
    if (!waveBroke && tp >= 0.72) {
      waveBroke = true;
      sound.splash(0.2 + 0.8 * wOcean);
    }
    flood.position.y = -0.4 + floodLv * 2.6;
    floodU.uOpacity.value = 0.85 * smooth(0, 0.15, floodLv);
    flood.visible = floodLv > 0.005;
    for (const b of boats) {
      const h = waveH(b.x, b.z);
      const slope = (waveH(b.x, b.z + 1) - waveH(b.x, b.z - 1)) / 2;
      b.g.position.y = h + 0.15;
      b.g.rotation.x = Math.atan(slope) * 0.9;
      b.g.rotation.z = Math.sin(t * 1.3 + b.ph) * 0.08;
    }
    for (let k = 0; k < floatN; k++) {
      const f = floatInfo[k];
      const show = floodLv > 0.08 ? 1 : 0.0001;
      eul.set(Math.sin(t * 1.7 + f.ph) * 0.15, f.ry + t * 0.1, 0);
      q4.setFromEuler(eul);
      m4.compose(v3.set(f.x + Math.sin(t * 0.4 + f.ph) * 1.5, flood.position.y + 0.12, f.z), q4, sc.setScalar(show));
      floaters.setMatrixAt(k, m4);
    }
    floaters.instanceMatrix.needsUpdate = true;

    // guncangan kamera saat kota diguncang dan kamera dekat
    const shake = quake * (0.25 + 0.75 * wQuake) * 0.45;
    camPos.x += Math.sin(t * 47) * shake + pointer.x * 2;
    camPos.y += Math.cos(t * 53) * shake - pointer.y * 1.1;
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    if (useShadow && sun.castShadow) followSun(camLook, camPos.distanceTo(camLook));

    const beat = scrolly ? Math.min(5, Math.max(0, Math.floor(target * 6))) : 0;
    paintBeat(beat);

    // jejak tumbuh mengikuti bidikan
    const revealStops = [0.0, ...stops];
    const reveal = scrolly ? Math.min(1, revealStops[i0] + (revealStops[i0 + 1] - revealStops[i0]) * fr + 0.04) : 0.25;
    setReveal(reveal);
    nodes.forEach((n, k) => {
      n.lit += ((reveal >= n.t - 0.01 ? 1 : 0) - n.lit) * (1 - Math.exp(-dt * 5));
      n.g.scale.setScalar(Math.max(0.001, n.lit));
      n.beam.material.opacity = 0.055 * n.lit * (0.8 + 0.2 * Math.sin(t * 3 + k));
      n.core.rotation.y = t * 0.6 + k;
      n.shell.rotation.set(t * 0.35 + k, -t * 0.5, 0);
      n.core.position.y = n.shell.position.y = 1.4 + Math.sin(t * 1.6 + k) * 0.18;
      const rp = (t * 0.6 + k * 0.3) % 1;
      n.ring.scale.setScalar(1 + rp * 1.6);
      n.ring.material.opacity = 0.55 * (1 - rp) * n.lit;
      // label hanya terbaca saat kamera cukup dekat, supaya bidikan pembuka tidak penuh tulisan
      const dist = camPos.distanceTo(n.g.position);
      n.label.material.opacity = n.lit * smooth(95, 55, dist);
      n.label.visible = n.label.material.opacity > 0.01;
    });
    // paket transaksi: kepala di depan, ekor memudar di belakang
    for (let p = 0; p < PK; p++) {
      const u0 = ((t * 0.045 + p / PK) % 1) * reveal;
      for (let k = 0; k < TAIL; k++) {
        const u = Math.max(0, u0 - k * 0.0028);
        trail.getPointAt(Math.min(0.999, u), v3);
        const o = (p * TAIL + k) * 3;
        pkPos[o] = v3.x;
        pkPos[o + 1] = v3.y + 0.45;
        pkPos[o + 2] = v3.z;
      }
    }
    pkGeo.attributes.position.needsUpdate = true;
    packets.visible = reveal > 0.05;

    // truk bantuan menyusuri jejak, sedikit ke kiri jalur, hanya sejauh jejak yang sudah terbuka
    const fwd = new THREE.Vector3();
    for (let k = 0; k < TRUCKS; k++) {
      const u = Math.min(0.995, ((truckU[k] + t * 0.012) % 1) * Math.max(reveal, 0.02));
      trail.getPointAt(u, v3);
      trail.getTangentAt(u, fwd);
      fwd.y = 0;
      fwd.normalize();
      const sx = v3.x - fwd.z * 1.7;
      const sz = v3.z + fwd.x * 1.7;
      const gy = Math.max(heightAt(sx, sz), 0.1);
      q4.setFromUnitVectors(new THREE.Vector3(0, 0, 1), fwd);
      const show = reveal > 0.05 && u < reveal - 0.01 ? 1 : 0.0001;
      m4.compose(v3.set(sx, gy, sz), q4, sc.setScalar(show));
      trucks.setMatrixAt(k, m4);
      for (let s = 0; s < 2; s++) {
        const o = (k * 2 + s) * 3;
        headPos[o] = sx + fwd.x * 1.7 + fwd.z * (s ? 0.4 : -0.4);
        headPos[o + 1] = show > 0.5 ? gy + 0.7 : -50;
        headPos[o + 2] = sz + fwd.z * 1.7 - fwd.x * (s ? 0.4 : -0.4);
      }
    }
    trucks.instanceMatrix.needsUpdate = true;
    headGeo.attributes.position.needsUpdate = true;

    // helikopter SAR
    const ha = t * 0.16;
    heli.position.set(HELI_C.x + Math.cos(ha) * 20, HELI_C.y + Math.sin(t * 0.7) * 0.8, HELI_C.z + Math.sin(ha) * 14);
    heli.rotation.set(0.12, -ha, -0.18, "YXZ");
    rotorHub.rotation.y = t * 26;
    tailRotor.rotation.x = t * 40;
    const sx = heli.position.x;
    const sz = heli.position.z + 1.5;
    const sh = waveH(sx, sz);
    spot.position.set(sx, sh + 0.25, sz);
    searchBeam.position.copy(heli.position).y -= 0.9;
    searchBeam.scale.set(1, Math.max(1, heli.position.y - 0.9 - sh), 1);
    beamMat.uniforms.opacity.value = 0.55 + 0.1 * Math.sin(t * 9);
    const blink = Math.sin(t * 6) > 0.6 ? 1 : 0.15;
    v3.set(1.1, 0, 0).applyEuler(heli.rotation).add(heli.position);
    navPos.set([v3.x, v3.y, v3.z], 0);
    v3.set(-1.1, 0, 0).applyEuler(heli.rotation).add(heli.position);
    navPos.set([v3.x, v3.y, v3.z], 3);
    navGeo.attributes.position.needsUpdate = true;
    navLights.material.opacity = blink;

    // orang: pengungsi bergerak sedikit, antrean posko maju pelan
    for (let k = 0; k < crowd.length; k++) {
      const p = crowd[k];
      let x = p.x;
      let z = p.z;
      let ry = p.ry;
      if (p.q >= 0) {
        const u = (p.q + t * 0.008) % 1;
        queuePath.getPointAt(u, v3);
        queuePath.getTangentAt(u, fwd);
        x = v3.x + Math.sin(p.ph) * 0.3;
        z = v3.z + Math.cos(p.ph) * 0.3;
        ry = Math.atan2(fwd.x, fwd.z);
      }
      const bob = Math.abs(Math.sin(t * 2.2 + p.ph)) * 0.05;
      eul.set(0, ry + Math.sin(t * 0.5 + p.ph) * 0.3, 0);
      q4.setFromEuler(eul);
      m4.compose(v3.set(x, heightAt(x, z) + bob, z), q4, sc.setScalar(1));
      people.setMatrixAt(k, m4);
    }
    people.instanceMatrix.needsUpdate = true;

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
    winU.value = 1 - Math.min(1, quake * 2.5);

    // longsor: longsoran besar tiap 11 detik, hujan, petir
    const sp = (t % 11) / 11;
    const slideEv = sp < 0.4 ? Math.sin((sp / 0.4) * Math.PI) : 0;
    slideU.value = slideEv;
    // Dari bidikan pembuka hujan hanya tirai tipis; tirai penuh muncul saat kamera dekat longsor.
    rainU.value = (0.55 + 0.45 * slideEv) * (1 - 0.8 * hero);
    slideClock += dt * (0.6 + 2.6 * slideEv);
    if (scrolly && t > nextStrike) {
      strike(t);
      sound.thunder(0.25 + 0.75 * wSlide);
    }
    const fk = t - strikeT;
    const flash = fk < 0 || fk > 0.4 ? 0 : fk < 0.06 ? 1 : fk < 0.11 ? 0.25 : fk < 0.17 ? 0.9 : Math.max(0, 1 - (fk - 0.17) / 0.23);
    boltMat.opacity = flash;
    bolt.visible = flash > 0.01;
    flashLight.intensity = flash * 700;
    sky.material.uniforms.uFlash.value = flash * 0.35;
    for (let k = 0; k < rockN; k++) {
      const r = rockInfo[k];
      const s = (slideClock * r.sp + r.seed) % 1;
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
      const s = (slideClock * m.sp + m.seed) % 1;
      slidePoint(s, m.lat * (1.5 + 3.5 * s), v3);
      mudPos[k * 3] = v3.x;
      mudPos[k * 3 + 1] = v3.y + 0.25;
      mudPos[k * 3 + 2] = v3.z;
    }
    mudGeo.attributes.position.needsUpdate = true;

    // gunung api
    lavaLight.intensity = 800 + 300 * Math.sin(t * 2.3) + 150 * Math.sin(t * 7.1);
    lavaGlow.material.size = 64 + 10 * Math.sin(t * 3.0);
    for (let k = 0; k < lavaN; k++) {
      const L = lavaInfo[k];
      const s = (t * L.sp + L.seed) % 1;
      const dv = 7 + s * 21;
      const ang = (Math.PI / 2 - dv * 0.18 + Math.PI * 2 * L.k) / 7 + L.jit;
      const x = VOLC.x + Math.cos(ang) * dv;
      const z = VOLC.z + Math.sin(ang) * dv;
      lavaPos[k * 3] = x;
      lavaPos[k * 3 + 1] = heightAt(x, z) + 0.5;
      lavaPos[k * 3 + 2] = z;
    }
    lavaGeo.attributes.position.needsUpdate = true;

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
    ambient.intensity = blendN("ambI") + arrive * 0.4 + flash * 0.5;
    sun.intensity = blendN("sunI") * (1 - flash * 0.3);
    hemi.intensity = 0.8 + flash * 0.6;
    skyU.uDawn.value = smooth(0.6, 1, progress);
    skyU.uTime.value = t;
    dawnU.value = arrive;
    timeU.value = t;
    grade.uniforms.uTime.value = t;
    grade.uniforms.uFlash.value = flash;

    // suara mengikuti zona yang dilihat, volumenya mengikuti seberapa banyak adegan masih terlihat di layar
    sound.update(
      {
        fire: Math.min(1, wFire + 0.3 * hero),
        quake: Math.min(1, wQuake + 0.25 * hero),
        slide: Math.min(1, wSlide + 0.15 * hero),
        ocean: Math.min(1, wOcean + 0.45 * hero),
        calm: Math.min(1, wPosko),
      },
      { quake, surge: Math.min(1, amp / 11), slide: slideEv }
    );
    const sr = stage.getBoundingClientRect();
    const seen = Math.max(0, Math.min(sr.bottom, innerHeight) - Math.max(sr.top, 0)) / Math.max(1, sr.height);
    sound.setLevel(smooth(0.3, 0.9, seen));

    composer.render();
  };

  // kumpulkan seluruh uniform waktu partikel sekali saja
  const timeUniforms = [];
  scene.traverse((o) => {
    const u = o.material && o.material.uniforms && o.material.uniforms.uTime;
    if (u && !timeUniforms.includes(u)) timeUniforms.push(u);
  });

  let running = false;
  let lastStamp = 0;
  let slowFrames = 0;
  let restUntil = 0;
  const loop = (stamp) => {
    if (!running) return;
    requestAnimationFrame(loop);
    if (!visible || document.hidden) {
      lastStamp = 0;
      return;
    }
    if (stamp < restUntil) return;
    const delta = lastStamp ? stamp - lastStamp : 16;
    lastStamp = stamp;
    slowFrames = delta > 45 ? slowFrames + (delta > 150 ? 5 : 1) : Math.max(0, slowFrames - 1);
    if (slowFrames > 15 && quality < QUALITY.length - 1 && !lockQuality) {
      // sangat lambat (di atas 300 ms per frame): langsung ke kualitas terendah
      quality = delta > 300 ? QUALITY.length - 1 : quality + 1;
      slowFrames = 0;
      applyQuality();
    }
    frame();
    // Di kualitas terendah dan masih lambat: beri jeda selama satu frame agar tugas lain (data, input) tetap jalan.
    if (quality === QUALITY.length - 1 && delta > 45) restUntil = stamp + Math.min(250, delta);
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
