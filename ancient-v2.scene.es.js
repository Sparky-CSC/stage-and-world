// Ghost Light v2, Ancient Worlds: a firelit ritual ground after dark. The shared engine is v2-engine.js; this file is only the set.
// Places follow the cards: cave art and burial sites (t-ritual), painted bark panels (t-ritualuses), a stela (t-abydos),
// clay tablets (t-neareast), bronze ritual vessels (t-chinashamans).
import { run, THREE, texLoader, mat, flameLight, firewood, crack, placeProp, rolledSheet, makeProp, dingModel, canvasTex } from "./v2-engine.js";
import { OFFERING_STONE } from "./assets/ancient/offering-stone.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

const RING = 5.4;
const LOG = [-5.9, 3.0];  // the fallen log, outside the spectators' ring  // the ring of spectators' stones around the fire
// a field stone: a noisy, flattened icosahedron, seeded so no two match, base set just into the ground
function rockGeo(w, h, d, seed) {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = new THREE.Vector3();
  const n = (x, y, z) => Math.sin(x * 2.1 + seed) * Math.cos(y * 1.7 + seed * 1.3) * Math.sin(z * 2.6 + seed * 0.7);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + 0.2 * n(v.x, v.y, v.z) + 0.07 * n(v.x * 3, v.y * 3, v.z * 3);
    v.multiplyScalar(k); v.set(v.x * w / 2, (v.y < 0 ? v.y * 0.55 : v.y) * h / 2, v.z * d / 2); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeBoundingBox(); g.translate(0, -g.boundingBox.min.y - 0.04, 0); g.computeVertexNormals(); return g;
}
// fire-ring stone i: each its own size, shape and turn, blackened by smoke and heat on the face toward the fire (local -z after placement)
function fireStoneGeo(i) {
  const g = rockGeo(0.34 + (i * 7 % 5) * 0.05, 0.2 + (i * 3 % 4) * 0.035, 0.28 + (i * 11 % 4) * 0.04, 13.7 + i * 4.9), p = g.attributes.position, c = new Float32Array(p.count * 3);
  g.computeBoundingBox(); const bb = g.boundingBox;
  for (let k = 0; k < p.count; k++) { const z = p.getZ(k), y = p.getY(k), inner = Math.max(0, -z / (bb.max.z - bb.min.z) * 2), top = Math.max(0, y / bb.max.y);
    const sm = Math.min(1, Math.max(0, inner * 2 + 0.35)), v = 1 - 0.95 * sm * sm * (3 - 2 * sm) * (0.8 + 0.2 * top) - 0.12 * Math.sin(k * 12.9898) ** 2; c.set([v, v * 0.97, v * 0.94], k * 3); }  // soot fades toward the outside and the base
  g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return g; }
const fireStoneAt = i => { const a = i / 10 * Math.PI * 2 + (i % 3 - 1) * 0.06, r = 0.82 + (i * 5 % 3) * 0.04; return [Math.sin(a) * r, Math.cos(a) * r, a]; };  // ry turns local -z to face the fire
// a teepee of split firewood: cut ends on the ground, burnt tops leaning together in the flames (playtest 2026-12-06: "The logs look like stone.")
function fireTeepee() { const g = new THREE.Group();
  for (let i = 0; i < 5; i++) { const a = i * 1.26, foot = new THREE.Vector3(Math.sin(a) * 0.5, 0.05, Math.cos(a) * 0.5), top = new THREE.Vector3(Math.sin(a) * 0.05, 0.42, Math.cos(a) * 0.05), dir = top.clone().sub(foot), l = firewood(dir.length() + 0.08, 0.065 + (i % 2) * 0.015);
    l.position.copy(foot).add(top).multiplyScalar(0.5); l.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()); g.add(l); }
  return g; }
// a Mesopotamian "pillow" tablet: a small slab of clay with rounded, swollen faces
function pillowTablet(w = 0.07, h = 0.1, d = 0.026) { const g = new THREE.BoxGeometry(w, h, d, 10, 14, 4), p = g.attributes.position, rr = 0.008, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const c = new THREE.Vector3(Math.max(-w / 2 + rr, Math.min(w / 2 - rr, v.x)), Math.max(-h / 2 + rr, Math.min(h / 2 - rr, v.y)), Math.max(-d / 2 + rr, Math.min(d / 2 - rr, v.z)));
    const n = v.clone().sub(c); if (n.lengthSq() > 0) n.setLength(rr); v.copy(c).add(n); v.z *= 1 + 0.35 * (1 - (2 * v.x / w) ** 2) * (1 - (2 * v.y / h) ** 2); p.setXYZ(i, v.x, v.y, v.z); }  // rectangular with rounded corners and edges, faces gently convex
  g.computeVertexNormals(); return new THREE.Mesh(g, tabletMat ??= (() => { let q = 3; const r = () => ((q = (q * 1664525 + 1013904223) >>> 0) / 4294967296);
    const c = canvasTex(128, 128, (x, w, h) => { x.fillStyle = "#7a5b3e"; x.fillRect(0, 0, w, h); for (let i = 0; i < 200; i++) { x.fillStyle = i % 2 ? "rgba(60,42,26,.22)" : "rgba(160,128,92,.18)"; x.fillRect(r() * w, r() * h, 1 + r() * 6, 1 + r() * 4); }
      x.fillStyle = "rgba(34,22,12,.8)"; for (let y = 12; y < h - 8; y += 14) { x.fillRect(6, y + 10, w - 12, 0.7); for (let X = 8; X < w - 10;) { const s = 3.5 + r() * 3; x.beginPath(); x.moveTo(X, y); x.lineTo(X + s, y + s * 0.5); x.lineTo(X, y + s); x.fill(); if (r() < .6) x.fillRect(X + s * .6, y + s * .45, 2 + r() * 3, 0.9); X += s + 5 + r() * 6; } } });  // rows of impressed wedges on ruled lines (blank, no invented text)
    return new THREE.MeshStandardMaterial({ roughness: 1, color: 0xa08a74, map: c, bumpMap: c, bumpScale: -1.5 }); })()); }  // sun-dried clay, matte so the lantern doesn't flare on it
let tabletMat;  // sun-dried clay, matte so the lantern doesn't flare on it
// a Shang-style ding: round bowl on three legs, two upright handles on the rim, gold-brown bronze
function ding() { return dingModel(1); }  // Shang-style ding, dull patinated bronze (v2-engine dingModel)
// round-topped limestone stela with incised registers (blank bands of lines: no invented inscription)
function stela() { const sh = new THREE.Shape(), w = 0.325, h = 1.0; sh.moveTo(-w, 0); sh.lineTo(w, 0); sh.lineTo(w, h - w); sh.absarc(0, h - w, w, 0, Math.PI, false); sh.lineTo(-w, 0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }); g.translate(0, 0, -0.1);
  const c = document.createElement("canvas"); c.width = 64; c.height = 128; const x = c.getContext("2d"); x.fillStyle = "#c9bc9f"; x.fillRect(0, 0, 64, 128);
  x.fillStyle = "#8f846c"; for (let y = 42; y < 120; y += 7) x.fillRect(8, y, 48, 1.5); x.fillRect(8, 36, 48, 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (2 * w) + 0.5, p.getY(i) / h);
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 })); }
const polar = (r, a, y = 0.06) => [Math.sin(a) * r, y, Math.cos(a) * r];
const MOUND = [7.4, 2.6], CAVE_X = -8.6;
const BARROW = { x0: 5.92, x1: 10.3 }, barrowW = u => 1.55 - 0.5 * u, barrowH = u => 1.3 - 0.95 * u;  // the long mound: half-width and height along its length (u 0 = facade, 1 = east end)
const ASH = [0.95, -0.95];  // radius 1.34: just outside the fire collider (1.15)
// every solid prop blocks the player: [x, z, radius] circles (three.js x/z). Flat path stones and the reed mat are walkable on purpose.
const SOLIDS = [[5.65, MOUND[1] - 0.45, 0.24], [5.65, MOUND[1] + 0.45, 0.24], [-3.2, -2.6, 0.55], [-2.4, -3.2, 0.55], [2.9, 1.9, 0.7], [-2.6, 3.6, 0.2], [7.1, -2.6, 0.45], [7.6, -5.6, 0.55], [-5.6, 4.4, 0.32], [4.5, 6.4, 0.32],
  [-6.6, -6, 0.35], [-6, -6, 0.35], [-5.4, -6, 0.35], [LOG[0] + 0.23, LOG[1] + 0.45, 0.35], [LOG[0] - 0.23, LOG[1] - 0.45, 0.35], [LOG[0], LOG[1], 0.35],
  ...[-0.75, 0, 0.75].flatMap(t => [[3.6 + Math.cos(0.6) * t, -3.6 + Math.sin(0.6) * t, 0.35], [3.85 + Math.cos(0.6) * t, -3.95 + Math.sin(0.6) * t, 0.3]]),
  ...Array.from({ length: 16 }, (_, i) => i / 16 * Math.PI * 2).filter(a => Math.abs(Math.sin(a / 2)) >= 0.2).map(a => [Math.sin(a) * RING, Math.cos(a) * RING, 0.47])];

// a sarsen for the mound passage: w x h x d exactly, finely divided so its edges are worn and uneven up close, never a polygon outline
function wornStone(w, h, d, seed) {
  let g = new THREE.IcosahedronGeometry(1, 9); g.deleteAttribute("uv"); g.deleteAttribute("normal"); g = mergeVertices(g); const p = g.attributes.position, v = new THREE.Vector3();
  const n = (x, y, z) => Math.sin(x * 2.1 + seed) * Math.cos(y * 1.7 + seed * 1.3) * Math.sin(z * 2.6 + seed * 0.7), P = 3.6;
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const { x, y, z } = v, r = (Math.abs(x) ** P + Math.abs(y) ** P + Math.abs(z) ** P) ** (-1 / P);  // a block with its corners worn right down
    v.multiplyScalar(r * (1 + 0.12 * n(x, y, z) + 0.06 * n(x * 3, y * 3, z * 3) + 0.03 * n(x * 7, y * 7, z * 7) + 0.014 * n(x * 15, y * 15, z * 15))); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeBoundingBox(); const b = g.boundingBox, s = b.getSize(new THREE.Vector3()); g.translate(-(b.min.x + s.x / 2), -b.min.y, -(b.min.z + s.z / 2)); g.scale(w / s.x, h / s.y, d / s.z); g.computeVertexNormals(); g.computeBoundingBox(); return g;
}

// rock texture wrapped round a stone's long axis like a sleeve, to scale (one tile per 1.5 m), with its one join turned to the hidden side
function wrapUV(g0, long, join) {  // long: "y" upright or "z" lying across; join: the angle of the hidden side
  const g0b = g0.boundingBox, g = g0.toNonIndexed(), p = g.attributes.position, n = p.count, uv = new Float32Array(n * 2), N = 256, P = 3.6, up = long === "y";
  const A = g0b.max.x, B = up ? g0b.max.z : (g0b.max.y - g0b.min.y) / 2, mid = up ? 0 : (g0b.max.y + g0b.min.y) / 2, L0 = up ? g0b.min.y : g0b.min.z, L1 = up ? g0b.max.y : g0b.max.z;
  const edge = t => { const c = Math.cos(t), q = Math.sin(t), r = (Math.abs(c / A) ** P + Math.abs(q / B) ** P) ** (-1 / P); return [c * r, q * r, r]; }, arc = [0];  // the stone's outline at mid-length, measured round
  for (let k = 1; k <= N; k++) { const a = edge(join + (k - 1) / N * Math.PI * 2), b = edge(join + k / N * Math.PI * 2); arc.push(arc[k - 1] + Math.hypot(a[0] - b[0], a[1] - b[1])); }
  for (let i = 0; i < n; i++) { const a = p.getX(i), b = up ? p.getZ(i) : p.getY(i) - mid, l = up ? p.getY(i) : p.getZ(i), t = Math.atan2(b, a), f = (((t - join) / (Math.PI * 2)) % 1 + 1) % 1 * N, k = Math.min(N - 1, f | 0), r = edge(t)[2];
    const inward = Math.max(0, r - Math.hypot(a, b)) * (l > (L0 + L1) / 2 ? 1 : -1);  // carries the texture on over the rounded ends instead of smearing it
    uv[i * 2] = arc[k] + (arc[k + 1] - arc[k]) * (f - k); uv[i * 2 + 1] = l + inward; }
  for (let i = 0; i < n; i += 3) { const m = Math.max(uv[i * 2], uv[i * 2 + 2], uv[i * 2 + 4]); for (let k = i; k < i + 3; k++) if (m - uv[k * 2] > arc[N] / 2) uv[k * 2] += arc[N]; }  // triangles across the join
  for (let i = 0; i < n * 2; i++) uv[i] /= 1.5; g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); return g;
}

const ROOM = {
  page: "papyrus",  // torn scraps are papyrus in this era
  // Decision B: cards about cultures with no writing get pages from a modern researcher's notebook
  pageFor: { "t-ritual": "notebook", "t-ritualuses": "notebook", "t-origintheories": "notebook", "t-vedas": "notebook" },
  label: "El terreno ritual a oscuras",
  player: { x: 0, z: 8.5, yaw: 0 },  // yaw 0 faces the fire and the bark panel (−z)
  lowMaps: { rock: ["assets/ancient/rock-col-512.jpg", "assets/ancient/rock-nor-512.jpg"], bark: ["assets/ancient/bark-col-512.jpg", "assets/ancient/bark-nor-512.jpg"] },  // Low copies of the set's Poly Haven CC0 textures
  lowPick: c => { const h = {}; c.getHSL(h); return h.l < 0.08 ? null : h.s > 0.25 && h.l < 0.3 ? "bark" : h.s > 0.35 ? null : "rock"; },
  beam: [-4.5, 3.5], beamGain: 0.4,  // user 2026-12-07: soft moonlight off the fire line, not a visible blue column
  groundColor: 0x241e17,
  groundMap: ["assets/ancient/ground-col-512.jpg", "assets/ancient/ground-nor-512.jpg"], groundTint: 0xffffff, lowLampGain: 2.8,  // Low only: lifts the far lantern pool to match High, which adds bloom (measured 62/26, 78/29, 97/45 at pitch 0)
   // untinted, as the set's own Ground is on High, so Low reads the same tan gravel (auditor 2026-12-13: 0x9a8670 made Low about 40% of High). Low: the set's own dry stony earth (Poly Haven dry_ground_rocks, CC0), not a flat dark disc
  set: "assets/ancient/ancient-set.glb",
  shapes: { "t-ritual": () => stoneMask(true), "t-ritualuses": "framedrum", "t-origintheories": "staff", "t-coronation": "pschent", "t-pyramidtexts": "carvedfragment",
    "t-memphite": "shabaka", "t-abydos": "stela", "t-neareast": () => pillowTablet(), "t-vedas": "pothi", "t-chinashamans": "ding" },  // each card's own period object
  build(scene) {
    const torches = [flameLight(scene, 0, 0.55, 0, 15, 2.2)];  // the central fire
    // no standing torches: no sourced form for them; the fire lights the ring
    const A0 = scene.children.length;
    const rock = mat(0x6b6158, 0.95), dark = mat(0x3d352d, 0.95), wood = mat(0x4a3424, 0.85), earth = mat(0x4a3b2c, 1);
    const add = (geo, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
    // fire pit: a ring of stones and logs
    { const fm = rock.clone(); fm.vertexColors = true; for (let i = 0; i < 10; i++) { const [x, z, ry] = fireStoneAt(i); add(fireStoneGeo(i), fm, x, 0, z, ry); } }  // ten field stones, each unique, sooted on the fire side
    scene.add(fireTeepee());
    // the ring of spectators' stones (open to the south so the player walks in)
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; if (Math.abs(Math.sin(a / 2)) < 0.2) continue; add(rockGeo(0.62 + (i * 37 % 5) * 0.05, 0.36 + (i % 3) * 0.06, 0.45 + (i * 13 % 4) * 0.04, i * 2.3), rock, Math.sin(a) * RING, 0, Math.cos(a) * RING, a); }
    // drum stones: two hide drums on flat stones
    for (const [x, z, r] of [[-3.2, -2.6, 0.38], [-2.4, -3.2, 0.28]]) { add(new THREE.CylinderGeometry(0.45, 0.5, 0.25, 12), dark, x, 0.25, z); add(new THREE.CylinderGeometry(r, r * 0.9, 0.55, 16), mat(0x7a5a3a, 0.7), x, 0.65, z);
      for (const a of [0.3, 2.4, 4.4]) add(new THREE.IcosahedronGeometry(0.1, 1), dark, x + Math.cos(a) * 0.34, 0.07, z - Math.sin(a) * 0.34); }  // lifted on three small stones: a gap to look under
    // painted bark panel on two posts, the backdrop to the north
    for (const x of [-1.7, 1.7]) add(new THREE.CylinderGeometry(0.07, 0.09, 2.5, 8), wood, x, 1.25, -7.2);
    // elders' seat: a long log bench with a backrest stone
    // the log lies straight on the ground (playtest 2026-12-06: no stones under it)
    { const b = add(new THREE.CylinderGeometry(0.22, 0.24, 1.8, 14), mat(0x4a3424, 0.9), 3.51, 0.23, -3.47, -0.6); b.rotation.z = Math.PI / 2; b.rotation.order = "YXZ"; }
    add(rockGeo(1.9, 0.7, 0.3, 41), rock, 3.85, 0, -3.95, -0.6);
    // mask pole
    add(new THREE.CylinderGeometry(0.06, 0.08, 2.6, 8), wood, -2.6, 1.3, 3.6);
    add(new THREE.BoxGeometry(0.9, 0.05, 0.05), wood, -2.6, 2.2, 3.6);
    for (const dx of [-0.38, 0.38]) add(new THREE.CylinderGeometry(0.006, 0.006, 0.34, 4), mat(0x5a4632, 1), -2.6 + dx, 2.03, 3.6);  // Low: hanging cords on the bar, so the pole reads as a mask rack (High hangs the masks themselves)
    // offering stone
    { // the set's own offering stone and the three stones it rests on, the same shapes as High (auditor 2026-12-13: High and Low match); geometry copied from ancient-set.glb into a small file
      const T = (u, srgb) => { const t = texLoader.load(u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
      const m = new THREE.MeshStandardMaterial({ map: T("assets/ancient/rock-col-512.jpg", true), normalMap: T("assets/ancient/rock-nor-512.jpg"), normalScale: new THREE.Vector2(1, -1), roughness: 1 });  // as the set's rock_face_03 on High
      const S = OFFERING_STONE, raw = (b64, A) => { const s = atob(b64), u = new Uint8Array(s.length); for (let k = 0; k < s.length; k++) u[k] = s.charCodeAt(k); return new A(u.buffer); };
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(raw(S.p, Int16Array), v => v / 1000), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(Float32Array.from(raw(S.n, Int8Array), v => v / 127), 3)); g.setAttribute("uv", new THREE.BufferAttribute(Float32Array.from(raw(S.u, Int16Array), v => v / 1000), 2));
      g.setIndex(new THREE.BufferAttribute(raw(S.i, Uint16Array), 1)); g.computeBoundingSphere(); add(g, m, 0, 0, 0); }
    // the painted cave wall: a long rock face to the west
    add(new THREE.BoxGeometry(1.4, 3.4, 9), rock, CAVE_X - 0.5, 1.7, -2.4);
    crack(scene, CAVE_X + 0.21, 0.95, -5.2);  // Low: the cave crack (High uses the carved fissure)
    // processional path: a line of flat stones running north-east
    for (let i = 0; i < 9; i++) if (Math.abs(6 - i * 1.5 - MOUND[1]) > barrowW(0) + 0.3) add(rockGeo(0.75 + (i * 7 % 3) * 0.08, 0.1, 0.62 + (i * 5 % 4) * 0.05, 70 + i * 3.1), dark, 5.6 + i * 0.12, -0.02, 6 - i * 1.5, i * 0.9);  // flat field stones, each its own shape; none under the barrow, where one showed as a grey slab in the passage mouth on Low (tester 2026-12-13)
    // the niche stone beside the path: a block with a recess carved into the side facing the path
    for (const [w, h, d, x, y, z] of [[0.25, 1, 0.5, 7.275, 0.5, -2.6], [0.35, 0.3, 0.5, 6.975, 0.85, -2.6], [0.35, 0.35, 0.5, 6.975, 0.175, -2.6],
      [0.35, 0.35, 0.06, 6.975, 0.525, -2.83], [0.35, 0.35, 0.06, 6.975, 0.525, -2.37]]) add(new THREE.BoxGeometry(w, h, d), rock, x, y, z);
    // stela base (the stela itself is built below and stays on High)
    add(new THREE.BoxGeometry(0.9, 0.3, 0.5), rock, 7.6, 0.15, -5.6);
    // shelf of clay tablets (Near East)
    add(new THREE.BoxGeometry(1.6, 0.08, 0.5), wood, -6, 0.9, -6); for (const x of [-6.7, -5.3]) add(new THREE.BoxGeometry(0.08, 0.9, 0.45), wood, x, 0.45, -6);
        // ash raked out at the fire's edge (south-east): a low soft mound with charcoal; on High the set's AshBed replaces it
    { const a = add(new THREE.SphereGeometry(0.5, 20, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x3a3633, 1), ASH[0], 0, ASH[1], Math.PI / 4); a.scale.set(1, 0.12, 0.75);
      for (const [dx, dz] of [[0.12, 0.05], [-0.15, -0.08], [0.02, -0.18]]) add(new THREE.IcosahedronGeometry(0.045, 0), mat(0x141110, 0.9), ASH[0] + dx, 0.05, ASH[1] + dz); }
    const prim = scene.children.slice(A0);
    // the bark panel (both qualities; High hides the set's outer-bark slab): a flattened sheet of smooth inner stringybark, washed with ochre,
    // its edges left natural and ragged, wide enough to rest against both posts. No designs are painted on it: motifs are not ours to invent.
    { const c = document.createElement("canvas"); c.width = 512; c.height = 320; const x = c.getContext("2d"); let h = 77; const r = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296);
      x.fillStyle = "#8a4a2a"; x.fillRect(0, 0, 512, 320);  // red-brown ochre ground
      for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${r() < 0.5 ? "150,90,50" : "110,58,34"},${0.08 + r() * 0.12})`; x.beginPath(); x.ellipse(r() * 512, r() * 320, 8 + r() * 40, 4 + r() * 16, 0, 0, 7); x.fill(); }  // an uneven hand-rubbed wash
      for (let i = 0; i < 420; i++) { const px = r() * 512; x.strokeStyle = `rgba(${r() < 0.5 ? "60,30,18" : "190,130,80"},${0.05 + r() * 0.1})`; x.lineWidth = 0.6 + r() * 1.4;
        x.beginPath(); x.moveTo(px, r() * 320); x.lineTo(px + (r() - 0.5) * 6, r() * 320); x.stroke(); }  // the long fibres of inner bark, running the length of the sheet
      const e = x.createLinearGradient(0, 0, 0, 320); e.addColorStop(0, "rgba(50,28,16,.55)"); e.addColorStop(0.06, "rgba(0,0,0,0)"); e.addColorStop(0.94, "rgba(0,0,0,0)"); e.addColorStop(1, "rgba(50,28,16,.55)"); x.fillStyle = e; x.fillRect(0, 0, 512, 320);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      const W = 3.42, H = 1.9, sh = new THREE.Shape(), N = 64, rag = k => { const u = Math.sin(k * 12.9898 + 78.233) * 43758.5453 % 1, w = Math.sin(k * 4.1414 + 3.7) * 9631.17 % 1; return 0.012 + 0.05 * u * u - (Math.abs(w) > 0.93 ? 0.16 * Math.abs(w) : 0); };  // ragged natural edges: uneven tears, and here and there a deeper split
      sh.moveTo(-W / 2, -H / 2 + rag(0)); for (let k = 1; k <= N; k++) sh.lineTo(-W / 2 + W * k / N, -H / 2 + rag(k));
      for (let k = 1; k <= N / 2; k++) sh.lineTo(W / 2 + rag(k + 50) * 0.6, -H / 2 + H * k / (N / 2));
      for (let k = N - 1; k >= 0; k--) sh.lineTo(-W / 2 + W * k / N, H / 2 + rag(k + 90));
      for (let k = N / 2 - 1; k >= 1; k--) sh.lineTo(-W / 2 + rag(k + 130) * 0.6, -H / 2 + H * k / (N / 2));
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.018, bevelEnabled: false, curveSegments: 1 }), p = g.attributes.position, uvA = g.attributes.uv;
      for (let k = 0; k < p.count; k++) { const px = p.getX(k), py = p.getY(k); p.setZ(k, p.getZ(k) + 0.03 * Math.cos(px / W * Math.PI) * (1 - Math.abs(py) / H));  // a slight bow, as a dried sheet keeps
        uvA.setXY(k, (px + W / 2) / W, (py + H / 2) / H); }
      g.computeVertexNormals();
      const panel = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, metalness: 0 })); panel.position.set(0, 1.35, -7.2 + 0.1); panel.castShadow = panel.receiveShadow = true; scene.add(panel);
      for (const px of [-1.7, 1.7]) for (const py of [0.75, 1.95]) { const tie = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 5, 14), new THREE.MeshStandardMaterial({ color: 0x5a4630, roughness: 1 })); tie.rotation.x = Math.PI / 2; tie.position.set(px, py, -7.2 + 0.02); tie.scale.set(1, 1.6, 1); scene.add(tie); } }  // fibre cord lashing the sheet to each post
    // two Neolithic stone masks hang from the pole's crossbar on cords (stays on High too)
    for (const x of [-2.9, -2.3]) { const mk = stoneMask(false); mk.position.set(x, 1.82, 3.62); scene.add(mk);  // hung by a cord through its top edge hole
      add(new THREE.CylinderGeometry(0.004, 0.004, 0.08, 4), mat(0x5a4632, 1), x, 2.17, 3.6); }
    // small things that stay on High too: a fallen log by the ring, a reed mat by the tablets
    { const tl = texLoader, bt = (u, srgb) => { const t = tl.load(u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1.5, 2); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };  // bark on the fallen log (Poly Haven bark_brown_02, CC0)
      const LX = LOG[0], LZ = LOG[1], R = 0.25, L = 1.2, G = new THREE.Group();
      const g = new THREE.CylinderGeometry(R, R, L, 28, 12, true), p = g.attributes.position;  // rough bark: furrows along the grain, lumps, a slight taper
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
        const k = 1 + 0.06 * Math.abs(Math.sin(a * 9 + Math.sin(y * 3) * 0.8)) - 0.03 + 0.04 * Math.sin(a * 3 + y * 5) * Math.cos(y * 2.3) - 0.04 * y / L; p.setX(i, x * k); p.setZ(i, z * k); }
      g.computeVertexNormals();
      G.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: bt("assets/ancient/bark-col-512.jpg", true), normalMap: bt("assets/ancient/bark-nor-512.jpg"), normalScale: new THREE.Vector2(2, 2), color: 0xb08c6c, roughness: 1 })));
      const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d"); x.fillStyle = "#d2bc98"; x.fillRect(0, 0, 256, 256);  // a solid sawn end: pale sapwood, darker heartwood, growth rings out to the bark (user 2026-12-13: no thin rim around a flat disc)
      const hw = x.createRadialGradient(128, 128, 4, 128, 128, 104); hw.addColorStop(0, "#9a7650"); hw.addColorStop(0.75, "#b8986e"); hw.addColorStop(1, "rgba(210,188,152,0)"); x.fillStyle = hw; x.fillRect(0, 0, 256, 256);
      for (let r = 126; r > 4; r -= 3 + (r % 7) * 0.4) { x.strokeStyle = `rgba(110,78,50,${0.22 + (r % 5) * 0.06})`; x.lineWidth = 1 + (r % 3) * 0.5; x.beginPath(); for (let t = 0; t <= 64; t++) { const a = t / 64 * 7, rr = r * (1 + 0.03 * Math.sin(a * 5 + r)); x.lineTo(128 + Math.cos(a) * rr + (126 - r) * 0.04, 128 + Math.sin(a) * rr); } x.stroke(); }
      x.fillStyle = "#5a3e26"; x.beginPath(); x.arc(129, 128, 3, 0, 7); x.fill();  // the pith
      { const w = x.createRadialGradient(128, 128, 60, 128, 128, 130); w.addColorStop(0, "rgba(70,60,50,0)"); w.addColorStop(1, "rgba(70,60,50,.55)"); x.fillStyle = w; x.fillRect(0, 0, 256, 256); }  // weathered grey toward the bark: an old cut, not a fresh one
      for (const [a, r0, w] of [[0.4, 30, 7], [2.3, 46, 5], [3.9, 22, 9], [5.2, 58, 4]]) { x.fillStyle = "rgba(48,32,20,.75)"; x.beginPath(); x.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0);  // drying checks: few, slightly wavy wedges, wide at the bark and closing toward the heart
        for (let t = 0; t <= 8; t++) { const r = r0 + (128 - r0) * t / 8, aa = a + Math.sin(t * 1.7 + a) * 0.03 + (w / r) * (t / 8); x.lineTo(128 + Math.cos(aa) * r, 128 + Math.sin(aa) * r); }
        for (let t = 8; t >= 0; t--) { const r = r0 + (128 - r0) * t / 8, aa = a + Math.sin(t * 1.7 + a) * 0.03 - (w / r) * (t / 8); x.lineTo(128 + Math.cos(aa) * r, 128 + Math.sin(aa) * r); } x.closePath(); x.fill(); }
      const et = new THREE.CanvasTexture(c); et.colorSpace = THREE.SRGBColorSpace;
      const rgeo = new THREE.CircleGeometry(R * 1.03, 28), ruv = rgeo.attributes.uv, rp = rgeo.attributes.position; for (let i = 0; i < rp.count; i++) ruv.setXY(i, 0.5 + rp.getX(i) / (2 * R * 1.03), 0.5 + rp.getY(i) / (2 * R * 1.03));
      for (const s of [1, -1]) { const e = new THREE.Mesh(rgeo, new THREE.MeshStandardMaterial({ map: et, color: 0x5a4e40, roughness: 1 })); e.rotation.x = -s * Math.PI / 2; e.position.y = s * L / 2; G.add(e); }
      G.traverse(o => { o.castShadow = o.receiveShadow = true; }); G.rotation.order = "YXZ"; G.rotation.y = -1.1; G.rotation.z = Math.PI / 2; G.position.set(LX, R, LZ); /* lies along the ring, so neither cut end faces the fire and glows alone while the bark beside it stays dark */ scene.add(G); }  // well outside the ring of stones, lying on the ground
    const matTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"); x.fillStyle = "#8a7a4a"; x.fillRect(0, 0, 64, 64);
      for (let i = 0; i < 64; i += 4) { x.fillStyle = (i / 4) % 2 ? "#75653a" : "#9a8a58"; x.fillRect(0, i, 64, 3); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 4); t.colorSpace = THREE.SRGBColorSpace; return t; })();  // woven reed strips
    const drape = add(new THREE.BoxGeometry(1, 0.025, 0.7), new THREE.MeshStandardMaterial({ map: matTex, roughness: 1 }), -5.2, 0.04, -5.1, 0.2);
    const folded = add(new THREE.CylinderGeometry(0.09, 0.09, 0.7, 12), new THREE.MeshStandardMaterial({ map: matTex, roughness: 1 }), -5.95, 0.09, -4.95, 0.2); folded.rotation.order = "YXZ"; folded.rotation.x = Math.PI / 2;  // the mat rolled up beside its spot
    // mound passage (both qualities), after West Kennet Long Barrow: a passage lined with rough sarsen uprights, roofed with unworked capstones
    // (https://www.english-heritage.org.uk/visit/places/west-kennet-long-barrow/history/); every stone its own shape, the set's door-stone texture on High
    const stone = rock.clone(); { const T = (u, srgb) => { const t = texLoader.load(u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }, [c, n] = ROOM.lowMaps.rock; stone.map = T(c, true); stone.normalMap = T(n); stone.color.multiplyScalar(1.8); }  // Low's rock, as on the other stones; High swaps in the set's
    const passage = [], ps = (w, h, d, seed, x, y, z, ry = 0) => { const o = new THREE.Mesh(wornStone(w, h, d, seed), stone); o.position.set(x, y, z); o.rotation.y = ry; o.updateMatrixWorld(); passage.push(o); return o; };
    // roofing first, then each upright is cut to the height that just touches the stone above it: they carry the roof without cutting into it
    const caps = [0, 1, 2].map(k => ps([0.4, 0.38, 0.55][k], 0.15, 1.1 + k * 0.04, 31 + k * 2.3, [6.02, 6.42, 6.91][k], 0.8 + (k % 2) * 0.03, MOUND[1], 0)), lintel = ps(0.36, 0.2, 1.24, 47.7, 5.64, 0.82, MOUND[1]), up = new THREE.Raycaster(), UP = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3();
    const under = (roof, o) => { const p = o.geometry.attributes.position, top = o.geometry.boundingBox.max.y; let s = Infinity;
      for (let i = 0; i < p.count; i++) { if (p.getY(i) < top - 0.06) continue; at.fromBufferAttribute(p, i); const y = at.y; at.y = 0; o.localToWorld(at); up.set(at, UP); const hit = up.intersectObject(roof, false)[0]; if (hit) s = Math.min(s, (hit.point.y - o.position.y) / y); }
      o.geometry.scale(1, s, 1); o.geometry.computeBoundingBox(); };
    for (const s of [-1, 1]) { under(lintel, ps(0.3, 0.8, 0.22, 50 + s * 4.5, 5.65, -0.04, MOUND[1] + s * 0.43));  // the two door stones
      caps.forEach((c, k) => under(c, ps(0.38, 0.8, 0.18, 11 + k * 3.1 + s, 6.02 + k * 0.4, -0.04, MOUND[1] + s * 0.39))); }  // orthostats
    under(caps[2], ps(0.16, 0.8, 0.92, 53.1, 7.11, -0.04, MOUND[1]));  // the back stone closing the passage
    const stones = add(mergeGeometries(passage.map((o, i) => wrapUV(o.geometry, i < 4 ? "z" : "y", i < 3 ? Math.PI / 2 : i === 3 || i === 12 ? 0 : Math.sign(o.position.z - MOUND[1]) * Math.PI / 2).applyMatrix4(o.matrixWorld))), stone, 0, 0, 0);  // one draw for all thirteen
    // the long barrow over the passage (both qualities; High hides the set's old dome): an earth-and-turf wedge, highest at the sarsen facade
    // and tapering east, after West Kennet's long mound (same English Heritage page), at a smaller scale; dirt texture from Poly Haven "dirt" (CC0)
    { const tl = texLoader, tx = (u, srgb) => { const t = tl.load(u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 1); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
      const turf = new THREE.MeshStandardMaterial({ map: tx("assets/ancient/barrow-earth-col-512.jpg", true), normalMap: tx("assets/ancient/barrow-earth-nor-512.jpg"), color: 0xc8cc9c, roughness: 1, metalness: 0, side: THREE.DoubleSide });
      const NU = 72, NV = 28, pos = [], idx = [], uv = [], n = (x, z) => 0.09 * Math.sin(x * 1.9 + z * 1.3) + 0.06 * Math.sin(x * 4.3 - z * 3.1 + 1.3) + 0.035 * Math.sin(x * 8.9 + z * 6.7) + 0.02 * Math.sin(x * 17.3 - z * 13.1);  // lumpy, never smooth
      for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) {
        const u = i / NU, v = j / NV * 2 - 1, x = BARROW.x0 + u * (BARROW.x1 - BARROW.x0), w = barrowW(u), z = MOUND[1] + v * w;
        const end = u > 0.9 ? Math.sqrt(Math.max(0, 1 - ((u - 0.9) / 0.1) ** 2)) : 1, h = barrowH(u) * end * (1 - v * v) ** 0.6;
        pos.push(x, Math.max(0, h + (h > 0.05 ? n(x, z) : 0)) - 0.02, z); uv.push(x * 0.6, z * 0.6 + Math.max(0, h) * 0.6); }  // world-scale texture, no stretching up the sides
      for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + NV + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const body = new THREE.Mesh(g, turf); body.castShadow = body.receiveShadow = true; scene.add(body);
      // the front face, behind the facade stones, with the passage mouth left open
      const W0 = barrowW(0), H0 = barrowH(0), sh = new THREE.Shape(); sh.moveTo(-W0, -0.02);
      sh.lineTo(-0.4, -0.02); sh.lineTo(-0.4, 0.95); sh.lineTo(0.4, 0.95); sh.lineTo(0.4, -0.02);  // the mouth is a notch down to the ground: a closed hole left a 4 cm strip of turf across the passage floor, seen as a dark line (tester 2026-12-13)
      for (let k = 32; k >= 0; k--) { const v = k / 32 * 2 - 1; sh.lineTo(v * W0, H0 * (1 - v * v) ** 0.6 - 0.02); }
      const fg = new THREE.ShapeGeometry(sh, 24), fp = fg.attributes.position; for (let k = 0; k < fp.count; k++) fg.attributes.uv.setXY(k, fp.getX(k) * 0.6, fp.getY(k) * 0.6);
      const face = new THREE.Mesh(fg, turf); face.position.set(BARROW.x0, 0, MOUND[1]); face.rotation.y = -Math.PI / 2; face.receiveShadow = true; scene.add(face); }
    let lidPivot;
    // the Ramesseum box: a wooden box "about 18x12x12 inches", white plaster, a jackal roughly drawn in black ink on the lid; papyri and a bundle of reed pens
    // inside (Quibell 1898, quoted by UCL Digital Egypt: https://www.ucl.ac.uk/museums-static/digitalegypt/writing/library/mk.html)
    { const plaster = new THREE.MeshStandardMaterial({ roughness: 1, color: 0xa29e96, map: (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d");
        x.fillStyle = "#e2dccd"; x.fillRect(0, 0, 64, 64); let h = 9; const r = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296);
        for (let i = 0; i < 120; i++) { x.fillStyle = `rgba(${r() < 0.5 ? "70,60,45" : "200,190,165"},${0.08 + r() * 0.12})`; x.beginPath(); x.arc(r() * 64, r() * 64, 1 + r() * 5, 0, 7); x.fill(); }  // mottled, worn plaster
        const e = x.createLinearGradient(0, 0, 64, 0); e.addColorStop(0, "rgba(40,32,22,.45)"); e.addColorStop(0.08, "rgba(0,0,0,0)"); e.addColorStop(0.92, "rgba(0,0,0,0)"); e.addColorStop(1, "rgba(40,32,22,.45)");
        x.fillStyle = e; x.fillRect(0, 0, 64, 64); x.save(); x.translate(64, 0); x.rotate(Math.PI / 2); x.fillStyle = e; x.fillRect(0, 0, 64, 64); x.restore();  // darker worn edges and corners
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })() }), cx = 4.5, cz = 6.4, ry = 0.3 + Math.PI, g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = ry; scene.add(g);
      const pc = (w, h, d, x, y, z, m = plaster) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = false; o.receiveShadow = true; g.add(o); return o; };  // thin walls cast no lantern shadow, so the lantern can light the rolls inside
      pc(0.46, 0.02, 0.3, 0, 0.01, 0); pc(0.46, 0.28, 0.02, 0, 0.16, 0.14); pc(0.46, 0.28, 0.02, 0, 0.16, -0.14); pc(0.02, 0.28, 0.26, 0.22, 0.16, 0); pc(0.02, 0.28, 0.26, -0.22, 0.16, 0);
      lidPivot = new THREE.Group(); lidPivot.position.set(0, 0.31, -0.15); g.add(lidPivot);  // the hinge along the back top edge
      const jackal = plaster.clone(); jackal.map = (() => { const c = document.createElement("canvas"); c.width = 256; c.height = 170; const x = c.getContext("2d"); x.drawImage(plaster.map.image, 0, 0, 256, 170);
        let h = 21; const r = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296) - 0.5, w = (px, py) => [px + r() * 2.2, py + r() * 2.2];  // a shaky hand
        x.strokeStyle = "rgba(18,14,10,.85)"; x.fillStyle = "rgba(18,14,10,.8)"; x.lineWidth = 4; x.lineCap = x.lineJoin = "round";
        const line = pts => { x.beginPath(); pts.forEach(([a, b], i) => { const [p, q] = w(a, b); i ? x.lineTo(p, q) : x.moveTo(p, q); }); x.stroke(); };
        x.beginPath(); [[70, 110], [95, 88], [150, 86], [185, 96], [190, 112], [70, 114]].forEach(([a, b], i) => { const [p, q] = w(a, b); i ? x.lineTo(p, q) : x.moveTo(p, q); }); x.closePath(); x.fill();  // the lying body
        line([[178, 96], [188, 72], [200, 64], [214, 68], [210, 76], [198, 80], [192, 96]]); line([[196, 66], [192, 44], [200, 62]]); line([[202, 64], [206, 42], [208, 64]]);  // neck, long muzzle, tall pointed ears
        line([[180, 112], [222, 116]]); line([[160, 112], [214, 120]]);  // forelegs stretched out in front
        line([[72, 108], [50, 112], [36, 128]]);  // the tail hanging down
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.02, 0.32), [plaster, plaster, jackal, plaster, plaster, plaster]); lid.position.set(0, 0.01, 0.15); lid.receiveShadow = true;  // no cast shadow: an open lid threw a hard black board on the ground  (the ink jackal is on the lid's top face)
 lidPivot.add(lid);
      for (const [x, y, z, r] of [[-0.08, 0.046, 0.07, 0.06], [-0.07, 0.046, -0.06, -0.05], [-0.075, 0.098, 0.005, 0.03]]) { const roll = rolledSheet(0.26, 0.028, "papyrus"); roll.position.set(x, y, z); roll.rotation.set(0, Math.PI / 2 + r, 0); roll.castShadow = true; roll.traverse(k => { if (k.isMesh) { if (k.geometry.type === "PlaneGeometry") k.visible = false; else { k.material = k.material.clone(); k.material.color.set(0xb0a080); } } }); g.add(roll); }
      { const pens = new THREE.Group(), reed = new THREE.MeshStandardMaterial({ color: 0x9a8656, roughness: 0.8 });  // a tied bundle of reed pens, 16 in (0.41 m) long, a tenth of an inch thick, lying diagonally
        for (let i = 0; i < 9; i++) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.00125, 0.00125, 0.41, 5), reed); p.rotation.z = Math.PI / 2; p.position.set((i % 3) * 0.004, Math.floor(i / 3) * 0.0026, (i % 3) * 0.0027 - 0.003); pens.add(p); }
        for (const bx of [-0.1, 0.1]) { const tie = new THREE.Mesh(new THREE.TorusGeometry(0.0075, 0.0012, 4, 10), new THREE.MeshStandardMaterial({ color: 0x5a4630, roughness: 1 })); tie.rotation.y = Math.PI / 2; tie.position.set(bx, 0.0026, 0); pens.add(tie); }
        pens.position.set(0.015, 0.128, 0); pens.rotation.y = 0.35; g.add(pens); } }  // pens rest across the top roll, clear of the walls; packed rolls, no loose tongues (they read as one flat patch from above), a dim warm lift for the shaded box
    // the stela, round-topped, standing in a slot in its base
    { const s = stela(); s.position.set(7.6, 0.28, -5.6); s.rotation.y = -0.5; s.castShadow = s.receiveShadow = true; scene.add(s); }
    // the ding, standing on the ground (no stand)
    { const d = ding(); d.position.set(-5.6, 0, 4.4); scene.add(d); }
    // the tablet shelf holds ten pillow tablets standing on edge, leaning back against each other
    for (let i = 0; i < 10; i++) { const t = pillowTablet(0.065 + (i % 3) * 0.008, 0.09 + (i % 2) * 0.015); t.position.set(-6.55 + i * 0.13, 0.94 + 0.05, -6.08); t.rotation.set(-0.22, (i % 4 - 1.5) * 0.06, 0); t.castShadow = true; scene.add(t); }
    const zp = {
      fire: [1.75, 0.02, 0.9],  // outside the fire-ring stones, so the card's object (placed 0.5 m west) doesn't sit in the flames
      drums: [-3.2, 0.95, -2.6], ring: polar(RING - 0.5, 0.9), bark: [-0.9, 0.06, -6.8], elders: [3.51, 0.55, -3.47],
      maskpole: [-2.6, 2.3, 3.6], offering: [2.9, 0.71, 1.9], cave: [CAVE_X + 0.5, 0.06, -1.0], mound: [MOUND[0] - 1.5, 0.06, MOUND[1] + 1.4],
      // path sits on PathStone4, clear of the mound skirt (at (6.4, 1.5) pieces lay inside the High mound)
      path: [6.06, 0.1, 0.01], stela: [7.3, 0.31, -5.1], tablets: [-6, 0.98, -6], bronze: [-5.6, 0.06, 3.8], chest: [4.95, 0.02, 6.05], inChest: [4.5, 0.035, 6.4],
      underDrum: [-3.05, 0.02, -2.45], behindBark: [0.9, 0.06, -7.7], inMound: [MOUND[0] - 0.6, 0.02, MOUND[1]], crack: [-8.42, 0.45, -5.2],
      underSeat: [4.59, 0.06, -2.92], ash: [ASH[0], 0.08, ASH[1]], underOffering: [2.43, 0.02, 2.17],  /* tucked at the stone's foot, its middle showing on both qualities (on Low it sat wholly inside the boulder; auditor 2026-12-13 line-of-sight rule) */ log: [LOG[0], 0.6, LOG[1]],
      mat: [-5.2, -0.04, -5.1], /* below the mat, so settle() keeps the piece on the ground under it */ behindPole: [-2.6, 0.06, 3.1], niche: [6.98, 0.4, -2.6],
    };
    return {
      spots: { offering: [[2.9, 0.71, 1.9], [3.55, 0.02, 2.55]], path: [[6.06, 0.1, 0.01], [5.2, 0.02, 0.95]],  // one offering piece on the stone, the second on the ground beyond it (no clusters); the second path piece on open ground between path stones, not half under one
      maskpole: [[-2.42, 0.02, 3.86], [-2.82, 0.02, 3.92], [-2.2, 0.02, 3.8]] },  // at the foot of the pole on the side the player arrives from (behindPole is the fire side): seen standing, never up on the crossbar out of sight
      prim, zp, torches, covers: [{ zone: "mat", drape, folded }],
      doors: [{ id: "chestLid", pivot: lidPivot, axis: "x", swing: -1.9, lid: "el cofre", zone: "inChest" }],  // E opens and closes it like a door
      passage, floor: () => 0, inside: (x, z) => x > BARROW.x0 - 0.5 && x < MOUND[0] && Math.abs(z - MOUND[1]) < 0.3,  // the mound passage
      blocked: (x, z, _d, kneeling) => Math.hypot(x, z) > 11 || Math.hypot(x, z) < 1.15 || (x < CAVE_X + 0.3 && z > -7 && z < 2.2)
        || (x > BARROW.x0 && x < BARROW.x1 && Math.abs(z - MOUND[1]) < barrowW(Math.max(0, (x - BARROW.x0) / (BARROW.x1 - BARROW.x0))) + 0.1 && !(kneeling && x < MOUND[0] - 0.85 && Math.abs(z - MOUND[1]) < 0.22)) ||  // only a kneeling player fits through the passage, and stops an arm's length from the back stone
        (Math.abs(z + 7.2) < 0.35 && Math.abs(x) < 1.8) || SOLIDS.some(([sx, sz, r]) => Math.hypot(x - sx, z - sz) < r),
      onSet(lib, objs, setRoot) {  // modelled props replace the stand-ins where the set has them
        setRoot.traverse(o => { if (/^FireLog/.test(o.name)) o.visible = false; }); setRoot.add(fireTeepee());
        { let fm; setRoot.traverse(o => { const m = /^FireStone(\d)$/.exec(o.name); if (!m || !o.isMesh) return; fm ??= Object.assign(o.material.clone(), { vertexColors: true });
          const i = +m[1], [x, z, ry] = fireStoneAt(i); o.geometry = fireStoneGeo(i); o.material = fm; o.position.set(x, 0, z); o.rotation.set(0, ry, 0); o.scale.set(1, 1, 1); }); }  // the set's ten identical stones become unique, sooted field stones
        setRoot.traverse(o => { if (/^Mound/.test(o.name) || o.name === "BarkPanel") o.visible = false; });  // the barrow, its own door stones and the inner-bark sheet replace these  // the set's dome gives way to the long barrow
        let door; setRoot.traverse(o => { if (!door && /^MoundDoor/.test(o.name) && o.isMesh) door = o.material; }); if (door) stones.material = door;  // passage stones take the door stones' rock texture  (the set's bark-panel logs read as stone, so the firewood teepee is added on High too)
        for (const [name, pos, s] of [["Prop_Drum", [-3.2, 0.38, -2.6], 1]]) {  // on the lifted drum stone
          if (lib[name]) { const d = placeProp(lib[name].clone(), ...pos, s); setRoot.add(d); lib[name].visible = false;
            d.traverse(o => { if (o.isMesh && /skin/i.test(o.name + (o.material.name || ""))) { o.material = o.material.clone(); o.material.roughness = 1; o.material.metalness = 0;
              if ("specularIntensity" in o.material) o.material.specularIntensity = 0; o.material.color.setHex(0xb49c7c); o.material.map = hideTex(); } }); }  // a matt hide head: the lantern no longer blows it out  // the set keeps its template at the origin, in the fire: hide it
        }
      },
    };
  },
};
function hideTex() {  // stretched rawhide: uneven tone, darker toward the rim, faint hair follicles and scraping marks, so it never reads as a flat white disc
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"); let h = 11; const r = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296);
  g.fillStyle = "#c9b48e"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 140; i++) { g.fillStyle = `rgba(${r() < .5 ? "120,90,60" : "220,200,160"},${.06 + r() * .1})`; g.beginPath(); g.ellipse(r() * 256, r() * 256, 10 + r() * 40, 6 + r() * 24, r() * 3, 0, 7); g.fill(); }
  for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(70,50,30,${.15 + r() * .2})`; g.fillRect(r() * 256, r() * 256, 1, 1); }
  for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(90,66,44,${.08 + r() * .1})`; g.lineWidth = .7; const x = r() * 256, y = r() * 256; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * 50, y + (r() - .5) * 12); g.stroke(); }
  const v = g.createRadialGradient(128, 128, 60, 128, 128, 128); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(60,40,24,.6)"); g.fillStyle = v; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/* Neolithic stone mask, after the Pre-Pottery Neolithic B mask from Horvat Duma in the Israel Museum (c. 9,000 years old, stone,
   22.5 x 15.6 x 6.6 cm): deep eye sockets, a nose, a gaping mouth, and holes around the edge (for hair, or to hang it).
   lying = laid face-up on the ground as a card's object; otherwise upright with its centre 0.2 m above the origin. */
let limeTex;
function stoneMask(lying) {
  if (!limeTex) { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"); let h = 5; const r = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296);
    g.fillStyle = "#b8a684"; g.fillRect(0, 0, 128, 128);  // buff limestone with a weathered patina
    for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(${r() < .5 ? "120,100,70" : "214,200,170"},${.08 + r() * .12})`; g.beginPath(); g.ellipse(r() * 128, r() * 128, 4 + r() * 18, 3 + r() * 12, r() * 3, 0, 7); g.fill(); }
    for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(60,48,32,${.2 + r() * .3})`; g.fillRect(r() * 128, r() * 128, 1 + (r() < .2), 1); }  // pitting
    limeTex = new THREE.CanvasTexture(c); limeTex.colorSpace = THREE.SRGBColorSpace; }
  const stone = new THREE.MeshStandardMaterial({ map: limeTex, color: 0xb0a490, roughness: 0.95, metalness: 0, side: THREE.DoubleSide }), hole = new THREE.MeshBasicMaterial({ color: 0x0b0906 }),
    G = new THREE.Group(), F = new THREE.Group(), add = (geo, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = o.receiveShadow = true; F.add(o); return o; };
  const face = add(new THREE.SphereGeometry(1, 26, 18, 0, Math.PI), stone, 0, 0, 0, 0.078, 0.1125, 0.045);
  { const p = face.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, p.getZ(i) * (1 - 0.25 * Math.max(0, -y)) + 0.04 * Math.sin(x * 9 + y * 7)); } face.geometry.computeVertexNormals(); }  // flatter at the chin, uneven as hand-pecked stone
  for (const sx of [-1, 1]) {
    add(new THREE.CircleGeometry(1, 16), hole, sx * 0.028, 0.025, 0.05, 0.017, 0.015, 1);  // deep round eye sockets
    add(new THREE.TorusGeometry(1, 0.25, 6, 16), stone, sx * 0.028, 0.025, 0.043, 0.02, 0.018, 0.012);  // the raised rim of the socket
  }
  const nose = add(new THREE.ConeGeometry(0.013, 0.045, 6), stone, 0, 0.0, 0.047); nose.rotation.x = Math.PI - 0.25; nose.scale.z = 0.7;
  add(new THREE.CircleGeometry(1, 18), hole, 0, -0.05, 0.043, 0.03, 0.019, 1).rotation.x = -0.35;  // the gaping mouth
  for (let k = 0; k < 9; k++) { const a = Math.PI * (0.15 + 1.7 * k / 8) + Math.PI / 2, x = Math.cos(a) * 0.071, y = Math.sin(a) * 0.104;  // drilled holes round the edge
    add(new THREE.CircleGeometry(0.0045, 8), hole, x, y, Math.sqrt(Math.max(0, 1 - (x / 0.078) ** 2 - (y / 0.1125) ** 2)) * 0.045 + 0.002); }
  G.add(F);
  if (lying) { F.rotation.x = -Math.PI / 2 + 0.12; G.updateMatrixWorld(true); F.position.y = -new THREE.Box3().setFromObject(F).min.y; }
  else F.position.y = 0.2;
  return G;
}
export const init = ctx => run(ctx, ROOM);
export { stoneMask };  // the Hub hangs the approved Neolithic masks beside the Ancient door
