// Ghost Light v2, Classical Greece: the Theatre of Dionysus after dark. The shared engine is v2-engine.js; this file is only the set.
import { run, THREE, texLoader, mat, flameLight, crack, placeProp, oilLamp, lampFlame, assetURL } from "./v2-engine.js";
import { toCreasedNormals, mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const TIER = 1.3, R0 = 7, H = 0.45, N = 7;
const tierY = r => r < R0 ? 0 : H * (Math.min(N - 1, Math.floor((r - R0) / TIER)) + 1);
const STAIR_A = -0.5;  // the radial stairway's bearing; on the stair strip each tier has a half-height step in front
const stairY = (x, z, r) => { if (z <= 0 || Math.abs(x * Math.cos(STAIR_A) - z * Math.sin(STAIR_A)) > 0.45) return null;
  const i = Math.floor((r - R0) / TIER) + 1; return i >= 0 && i < N && r >= R0 + i * TIER - TIER / 2 ? H * i + H / 2 : null; };
// the approach (user rule 2026-12-06; route sourced in greece-set-sources.md): the Peripatos, the public walkway across the seats (the single diazoma),
// reached by a long ramp at its east end; the player walks it, then climbs down the klimax (STAIR_A) to the orchestra
const EPI_N = 5, EPI1 = R0 + TIER * N + 2.3 + TIER * EPI_N, EY = H * N + H * EPI_N;  // the epitheatron (upper seats) above the walkway: rows, outer radius, top height
const PERI0 = R0 + TIER * N, PERI1 = PERI0 + 2.3, PY = H * N, PA = Math.PI / 2 + 0.3;  // walkway radii, height (level with the top row of the lower seats), end bearing
const RS = [Math.sin(PA) * (PERI0 + PERI1) / 2, Math.cos(PA) * (PERI0 + PERI1) / 2], RD = [Math.cos(PA), -Math.sin(PA)], RL = 10, RW = 2.3, RP = 6;  // ramp start, heading, length, width, flat path beyond
const rampUV = (x, z) => [(x - RS[0]) * RD[0] + (z - RS[1]) * RD[1], (x - RS[0]) * RD[1] - (z - RS[1]) * RD[0]];  // u along the ramp (downhill), v across
const inRamp = (x, z, pad = 0) => { const [u, v] = rampUV(x, z); return u > -0.4 && u < RL + RP && Math.abs(v) < RW / 2 + pad; };
const rampY = (x, z) => { const u = rampUV(x, z)[0]; return u <= 0 ? PY : u >= RL ? 0 : PY * (1 - u / RL); };
const inPeri = (x, z) => { const r = Math.hypot(x, z); return r > PERI0 - 1.4 && r < PERI1 - 0.25 && Math.abs(Math.atan2(x, z)) <= PA; };
const inSeats = (x, z) => Math.abs(Math.atan2(x, z)) <= PA;  // the lower rows run a little past the half circle, to the same end bearing as the walkway (user playtest 2026-12-09: the player walked into the row ends)
// the end face of every row above the first is a wall: stop 0.3 m short of it, so the camera never enters the stone (row 1 is a normal 0.45 m step)
const atRowEnd = (x, z) => { const r = Math.hypot(x, z), d = (Math.abs(Math.atan2(x, z)) - PA) * r; return d > 0 && d < 0.3 && r > R0 + TIER - 0.3 && r < PERI1; };
const EPA = Math.PI / 2 + 0.18;  // the upper rows' end bearing (their ring runs from PI - 0.18 through PI + 0.36)
// the upper rows are walkable like the lower ones (user 2026-12-08): inside their arc, from the Peripatos's back edge to just short of the Katatome face
const inEpi = (x, z) => { const r = Math.hypot(x, z); return r >= PERI1 - TIER / 2 && r < EPI1 - 0.3 && Math.abs(Math.atan2(x, z)) * r <= EPA * r - 0.35; };
const epiY = (x, z, r) => { const q = r - PERI1, i = Math.floor(q / TIER) + 1;  // the klimax half-step in front of each upper riser, as on the lower stairway
  if (z > 0 && Math.abs(x * Math.cos(STAIR_A) - z * Math.sin(STAIR_A)) <= 0.45 && i >= 0 && i < EPI_N && q >= i * TIER - TIER / 2) return PY + H * i + H / 2;
  return q < 0 ? PY : PY + H * (Math.min(EPI_N - 1, i - 1) + 1); };
const polar = (r, a, onTier) => [Math.sin(a) * r, (onTier ? tierY(r) : 0) + 0.06, Math.cos(a) * r];
// solid props as [x, z, radius] circles: the statue base, the pot, the mask rack. The seat tiers are steps (walkable on purpose).
const RACK = [-6.4, -5.9];  // the mask rack stands just in front of the left paraskenion (front face z -6.4)
const SOLIDS = [[-7.5, -3.3, 0.55],
  [8.2, -3.5, 0.38], ...[-0.55, 0, 0.55].map(d => [RACK[0] + d, RACK[1], 0.2])];

const inSkene = (x, z) => z < -7.6 && Math.abs(x) < 7.2;  // inside the skene passage: never label a paraskenion from here (auditor 2026-12-13)
const DOORS = [[-4, "L"], [0, "C"], [4, "R"]], DOOR_Z = -7.56;  // skene doors: centre x, id; each hinges on its left edge and swings in

const ROOM = {
  // part names, shown once each the first time the player sees the part (engine: labelTick); the three the stage puzzle asks about wait until it is solved
  labels: [{ name: "Peripatos", at: [0, PY, (PERI0 + PERI1) / 2], on: (x, z) => inPeri(x, z) && Math.hypot(x, z) >= PERI0 }, { name: "Parodos", at: [8.7, 1, -4.6], r: 7 }, { name: "Parodos", at: [-8.7, 1, -4.6], r: 7 },
    { name: "Paraskenion", at: [6.9, 1.7, -7.1], r: 7, off: inSkene }, { name: "Paraskenion", at: [-6.9, 1.7, -7.1], r: 7, off: inSkene }, { name: "Altar", at: [0, 0.6, 0], r: 5 },
    { name: "Theatron", at: [0, 1.5, 11], r: 14, after: "stage" }, { name: "Orchestra", at: [0, 0, 0], r: 9, after: "stage" }, { name: "Skene", at: [0, 2, -8.6], r: 12, after: "stage" }],
  page: "papyrus",  // torn scraps are papyrus in this era
  label: "El teatro a oscuras",
  player: { x: RS[0] + RD[0] * (RL + RP - 1.2), z: RS[1] + RD[1] * (RL + RP - 1.2), yaw: Math.atan2(RD[0], RD[1]) },  // at the foot of the ramp, facing up it toward the theatre (yaw 0 faces -z)
  beam: [0, -1],
  lowMaps: { blocks: ["assets/greece/blocks-col-512.jpg", "assets/greece/blocks-nor-512.jpg"], marble: ["assets/greece/marble-col-512.jpg", "assets/greece/marble-nor-512.jpg"], planks: ["assets/greece/planks-col-512.jpg", "assets/greece/planks-nor-512.jpg"] },  // Low copies of the set's Poly Haven CC0 textures
  propAt: { "t-thespis#1": [0.95, -0.72, -0.6] },  // Thespis's cart: one spot on both qualities, turned so bed, axle and a wheel all show, clear of the altar (auditor 2026-12-13)
  lowPick: c => { const h = {}; c.getHSL(h); return h.l < 0.08 ? null : h.s > 0.25 && h.l < 0.25 ? "planks" : h.s > 0.4 ? null : h.l > 0.45 ? "marble" : "blocks"; },
  shapes: { "t-aeschylus": () => lyingMask("tragicM"), "t-aristophanes": () => lyingMask("comic"), "t-menander": () => lyingMask("comic") },  // the featured masks on both qualities, not blank eggs
  set: "assets/greece/greece-set.glb",
  groundMap: ["assets/greece/ground-dirt-col-512.jpg", "assets/greece/ground-dirt-nor-512.jpg"], groundTint: 0xc4b49c,  // packed earth around the orchestra and before the skene (Poly Haven "dirt", CC0, 512 px copy)
  build(scene) {
    const torches = [];
    // no standing torches (no sourced form for this room): clay lamps set on the paving in front of the skene, between the doors
    // (Met 47.129, a Classical Greek terracotta lamp, 5th c. BCE; https://www.metmuseum.org/art/collection/search/254594)
    for (const x of [-2.385, 2.385]) {  // between the doors
      // user 2026-12-06: lamps rest on a surface, never in it; so the lamp sits on the paving 0.3 m out from the skene wall (z -7.477), base lifted to y 0
      const L = oilLamp("greek"); L.g.rotation.y = -Math.PI / 2; L.g.position.set(x, 0, -7.18); L.g.updateMatrixWorld(true); L.g.position.y -= new THREE.Box3().setFromObject(L.g).min.y; scene.add(L.g);
      const F = lampFlame(scene, L, 1.2); F.L.position.z += 0.4; torches.push(F);  // light out from the wall, so the stone shows no hot spot
    }
    const A0 = scene.children.length;  // primitive architecture starts here; High swaps it for the Blender set
    const stone = mat(0x8e8576, 0.85), darkStone = mat(0x5d574e, 0.9), wood = mat(0x4a3424, 0.8);
    // the orchestra floor is packed earth, as the ground around it (greece-set-sources.md: no paving source for the c. 330 BCE phase; marble paving is Roman), the same on High and Low
    const orchEarth = (() => { const t = (u, c) => { const x = texLoader.load(u); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.repeat.set(8, 8); x.anisotropy = 4; if (c) x.colorSpace = THREE.SRGBColorSpace; return x; };
      return new THREE.MeshStandardMaterial({ map: t(ROOM.groundMap[0], true), normalMap: t(ROOM.groundMap[1]), color: ROOM.groundTint, roughness: 1 }); })();
    const orchDisc = () => { const o = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 0.08, 64), orchEarth); o.position.y = 0.04; o.receiveShadow = true; return o; };
    const orch = orchDisc(); scene.add(orch);
    for (let i = 0; i < N; i++) {
      const r = R0 + i * TIER, h = H * (i + 1);
      const riser = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 64, 1, true, -Math.PI / 2 - 0.3, Math.PI + 0.6), i % 2 ? stone : darkStone);
      riser.material.side = THREE.DoubleSide; riser.position.y = h / 2; riser.receiveShadow = true; scene.add(riser);
      const tread = new THREE.Mesh(new THREE.RingGeometry(r, r + TIER, 64, 1, Math.PI - 0.3, Math.PI + 0.6), stone);
      tread.rotation.x = -Math.PI / 2; tread.position.y = h; tread.receiveShadow = true; scene.add(tread);
    }
    { // the skene is hollow: a 13.6 m passage behind the three doors (front wall z -7.6..-7.8, back wall -9.4..-9.6, 3 m inside)
      const sk = mat(0x8e8576, 0.8)  /* Low: the engine maps this to the block texture ×1.8 = the seats' limestone b9ae9b, as High (auditor 2026-12-13); 0x7a6e5e fell into "planks" */, box = (w, h, d, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), sk); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; scene.add(b); };
      box(14, 4.2, 0.2, 0, 2.1, -9.5); box(0.2, 4.2, 2, -6.9, 2.1, -8.6); box(0.2, 4.2, 2, 6.9, 2.1, -8.6); box(14, 1.2, 2, 0, 3.6, -8.6);
      for (const [x0, x1] of [[-7, -4.65], [-3.35, -0.65], [0.65, 3.35], [4.65, 7]]) box(x1 - x0, 3, 0.2, (x0 + x1) / 2, 1.5, -7.7);
      for (const [x] of DOORS) box(1.3, 0.6, 0.2, x, 2.7, -7.7); }
    // no colonnade before the skene: a free-standing one is later than this room's c. 330 BCE (REALISM-AUDIT.md Decision A; greece-set-sources.md)
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 0.7, 16, 1, true), mat(0x8a4b2a, 0.7)); pot.material.side = THREE.DoubleSide; pot.position.set(8.2, 0.35, -3.5); scene.add(pot);
    { const c = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.4, 0.02), mat(0x1a0e08, 1)); c.position.set(8.2 - 0.29, 0.45, -3.5); c.rotation.z = 0.2; scene.add(c); }  // the crack in the pot
    const altar = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.6, 24), mat(0x8e8576, 0.8)); altar.position.set(0, 0.3, 0); altar.castShadow = altar.receiveShadow = true; scene.add(altar);  // Low: the engine brightens ×1.8 (linear), giving the seats' limestone tint b9ae9b (auditor 2026-12-13)
    { const b = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), mat(0xa39886, 0.7)); b.position.set(-7.5, 0.4, -3.3); scene.add(b); }  // statue base by the left entrance, on the ground (playtest 2026-12-06: not in the seats)
    { const rack = new THREE.Group(), bar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.3), wood); bar.position.y = 0.7; rack.add(bar);
      for (const x of [-0.55, 0.55]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.4, 0.08), wood); post.position.set(x, 0.7, 0); rack.add(post); }
      rack.position.set(RACK[0], 0, RACK[1]); scene.add(rack); }
    for (const sx of [-1, 1]) { const w = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3.4, 1.4), mat(0x6e6354, 0.85)); w.position.set(sx * 6.9, 1.7, -7.1); w.castShadow = true; scene.add(w); }
    // a radial stairway between seat blocks (a = STAIR_A): a half-height step in front of every tier
    for (let i = 0; i < N; i++) { const r = R0 + i * TIER - TIER / 4, b = new THREE.Mesh(new THREE.BoxGeometry(0.9, H / 2, TIER / 2), stone); b.position.set(Math.sin(STAIR_A) * r, H * i + H / 4, Math.cos(STAIR_A) * r); b.rotation.y = STAIR_A; b.receiveShadow = true; scene.add(b); }
    // a worn, illegible carved inscription on the riser below the middle seats
    { // Low: the same worn letter-like strokes as the carved set (generic Greek capital forms, no word), drawn as dark incisions on the riser
      const G = { H: [[0,0,0,1],[1,0,1,1],[0,.5,1,.5]], L: [[0,0,.5,1],[.5,1,1,0]], K: [[0,0,0,1],[0,.5,1,1],[.2,.6,1,0]], T: [[0,1,1,1],[.5,1,.5,0]],
        O: [[.5,0,1,.5],[1,.5,.5,1],[.5,1,0,.5],[0,.5,.5,0]], M: [[0,0,0,1],[0,1,.5,.4],[.5,.4,1,1],[1,1,1,0]], S: [[1,1,0,1],[0,1,.5,.5],[.5,.5,0,0],[0,0,1,0]],
        N: [[0,0,0,1],[0,1,1,0],[1,0,1,1]], A: [[0,0,.5,1],[.5,1,1,0],[.25,.45,.75,.45]], P: [[0,0,0,1],[0,1,1,1],[1,1,1,0]] };
      const r = R0 + 5 * TIER - 0.009, groove = mat(0x0e0c0a, 1);
      [..."HLKTOMSNAP"].forEach((ch, i) => { const a = 1.25 - (i - 4.5) * 0.12 / r;
        for (const [x0, y0, x1, y1] of G[ch]) { const dx = (x1 - x0) * 0.08, dy = (y1 - y0) * 0.13, g = new THREE.Mesh(new THREE.PlaneGeometry(Math.hypot(dx, dy) + 0.01, 0.012), groove);
          const u = ((x0 + x1) / 2 - 0.5) * 0.08; g.position.set(Math.sin(a) * r - Math.cos(a) * u, H * 5 + 0.15 + (y0 + y1) / 2 * 0.13, Math.cos(a) * r + Math.sin(a) * u); /* u runs to the viewer's right */
          g.rotation.set(0, a + Math.PI, Math.atan2(dy, dx)); /* face the orchestra */ scene.add(g); } });
    }
    for (const sx of [-1, 1]) { const wall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.2, 3.2), darkStone); wall.position.set(sx * 8.7, 1.1, -4.6); wall.receiveShadow = true; scene.add(wall); }
    crack(scene, -8.44, 0.65, -5.0);  // Low: the crack in the left parodos wall (High uses the carved fissure)
    const prim = scene.children.slice(A0);
    { // the approach, on both qualities: hillside, Peripatos walkway, ramp (the set has none of these)
      const tl = texLoader, tx = (u, srgb) => { const t = tl.load(u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
      const earth = new THREE.MeshStandardMaterial({ map: tx(ROOM.groundMap[0], true), normalMap: tx(ROOM.groundMap[1]), color: ROOM.groundTint, roughness: 1, vertexColors: true });
      const worldUV = (g, k = 1 / 2.5) => { const p = g.attributes.position, uv = new Float32Array(p.count * 2), c = new Float32Array(p.count * 3).fill(1);
        for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * k; uv[i * 2 + 1] = p.getZ(i) * k; } g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); if (!g.attributes.color) g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return g; };
      const put = (g, m) => { const o = new THREE.Mesh(g, m); o.receiveShadow = true; scene.add(o); return o; };
      // Peripatos: packed earth, level with the top row of the lower seats; the epitheatron rises on its uphill side
      { const g = new THREE.RingGeometry(PERI0, PERI1, 72, 2, Math.PI - 0.3, Math.PI + 0.6); g.rotateX(-Math.PI / 2); g.translate(0, PY, 0); put(worldUV(g), earth); }
      // box-style UVs for solid stone pieces (each face mapped from its own plane, world scale), so vertical faces never get stretched stripes
      const boxUV = (g, k = 1 / 1.6) => { const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
        for (let i = 0; i < P.count; i++) { const ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)), az = Math.abs(N.getZ(i));
          U.setXY(i, (ay > ax && ay > az ? P.getX(i) : ax > az ? P.getZ(i) : P.getX(i)) * k, (ay > ax && ay > az ? P.getZ(i) : P.getY(i)) * k); } return g; };
      // moonlight on the Acropolis rock (auditor 2026-12-07, option 2): no light object, no shadows, no extra draws; a steady cool rim in the material,
      // weighted by a per-vertex "moon" value that is 1 only on the cut-rock face and the top three upper rows (never on a search place)
      const moonlit = (m, gain = 1) => { m = m.clone(); m.onBeforeCompile = sh => { sh.vertexShader = `attribute float moon;
varying float vMoon;
` + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
vMoon = moon;`);
        sh.fragmentShader = `varying float vMoon;
` + sh.fragmentShader.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * vec3(0.42, 0.5, 0.7) * vMoon * ${gain.toFixed(2)} * (0.25 + 1.1 * max(dot(normal, normalize((viewMatrix * vec4(0.35, 0.75, -0.55, 0.0)).xyz)), 0.0));  /* a fixed moon high in the south-west: faces turned to it catch more, so cut ledges and relief read */`); };
        m.customProgramCacheKey = () => "moonlit" + gain; return m; };
      const moonAttr = (g, v) => g.setAttribute("moon", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(v), 1));
      // the epitheatron: the smaller upper block of seats rising from the Peripatos to the Katatome (Diazoma: one diazoma, two unequal parts, the lower larger);
      // each row is a riser and a seat top, with the klimax half-steps lined up with the lower stairway (STAIR_A); merged into one mesh in the block texture
      { const tl2 = texLoader, t2 = (u, c) => { const x = tl2.load(u); x.wrapS = x.wrapT = THREE.RepeatWrapping; if (c) x.colorSpace = THREE.SRGBColorSpace; return x; };
        const seatM = new THREE.MeshStandardMaterial({ map: t2(ROOM.lowMaps.blocks[0], true), normalMap: t2(ROOM.lowMaps.blocks[1]), color: 0xa89f90, roughness: 0.9 }), gs = [], a0 = Math.PI - 0.18, al = Math.PI + 0.36;  /* a little inside the walkway's ends; beyond them the bank of the hill carries on */
        for (let i = 0; i < EPI_N; i++) { const r0 = PERI1 + TIER * i, y = PY + H * (i + 1);
          const top = new THREE.RingGeometry(r0, r0 + TIER, 72, 1, a0, al); top.rotateX(-Math.PI / 2); top.translate(0, y, 0); const mv = 1;  /* all five upper rows, tops and risers, so from the top row the rows below read as seats, not a pit (main 2026-12-08); none is a search place */ gs.push(moonAttr(worldUV(top, 1 / 1.6), mv));
          const rise = new THREE.CylinderGeometry(r0, r0, H, 72, 1, true, a0 + Math.PI / 2, al); rise.translate(0, y - H / 2, 0); { const P = rise.attributes.position, U = rise.attributes.uv; for (let k = 0; k < P.count; k++) U.setXY(k, Math.atan2(P.getX(k), P.getZ(k)) * r0 / 1.6, P.getY(k) / 1.6); } { const ix = rise.index.array; for (let k = 0; k < ix.length; k += 3) [ix[k + 1], ix[k + 2]] = [ix[k + 2], ix[k + 1]]; const nn = rise.attributes.normal; for (let k = 0; k < nn.count; k++) nn.setXYZ(k, -nn.getX(k), 0, -nn.getZ(k)); }  /* face the orchestra */ rise.setAttribute("color", new THREE.BufferAttribute(new Float32Array(rise.attributes.position.count * 3).fill(1), 3)); gs.push(moonAttr(rise, mv));
          const st = new THREE.BoxGeometry(0.9, H / 2, TIER / 2); st.translate(0, y - H + H / 4, 0); st.rotateY(STAIR_A); st.translate(Math.sin(STAIR_A) * (r0 - TIER / 4), 0, Math.cos(STAIR_A) * (r0 - TIER / 4));  /* on the row below, in front of this riser, as on the lower stairway */ const sn = st.toNonIndexed(); sn.setAttribute("color", new THREE.BufferAttribute(new Float32Array(sn.attributes.position.count * 3).fill(1), 3)); gs.push(moonAttr(boxUV(sn), mv)); }
        const ep = new THREE.Mesh(mergeGeometries(gs.map(g => (g.index ? g.toNonIndexed() : g))), moonlit(seatM)); ep.receiveShadow = true; ep.castShadow = true; scene.add(ep); }
      // the Katatome: the vertical cutting in the Acropolis rock behind the top row, quarried in tool-cut working faces with set-back ledges (about 1.4 m lifts),
      // vertical tooling grooves and rough relief; Poly Haven rock texture (CC0, the copy already used in the Ancient room); moonlit like the top rows
      { const NA = 420, NV = 66, A1 = PA - 0.05,  /* fine enough (about 0.2 m) for the grooves and ledge edges to land on vertices */ pos = [], uv = [], mv = [], idx = [], Hk = 6.6, lift = 1.3, set = 0.5;
        const rn = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
        for (let j = 0; j <= NV; j++) for (let i = 0; i <= NA; i++) { const a = -A1 + 2 * A1 * i / NA, t = j / NV, h = t * Hk, step = Math.floor(h / lift - 0.02);
          const seg = Math.floor(a * EPI1 / 1.7 + 0.6 * rn(step, 3)), blockOut = 0.22 * rn(seg, step);  // quarried in blocks: each lift is cut back in uneven bays, leaving vertical working faces between them
          let r = EPI1 + 0.12 + set * Math.max(0, step) + blockOut + 0.05 * Math.abs(Math.sin(a * EPI1 * 18)) + 0.04 * Math.sin(a * 9 + h * 1.7);
          if (j === NV) r = EPI1 + 3.05;  // the top lip runs back to meet the slope
          const y = EY - 0.3 + h; pos.push(Math.sin(a) * r, y, Math.cos(a) * r); uv.push(a * EPI1 / 1.3, y / 1.3); mv.push(1); }
        for (let j = 0; j < NV; j++) for (let i = 0; i < NA; i++) { const q = j * (NA + 1) + i; idx.push(q, q + 1, q + NA + 1, q + 1, q + NA + 2, q + NA + 1); }
        const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute("moon", new THREE.Float32BufferAttribute(mv, 1)); g.setIndex(idx); g.computeVertexNormals();
        { // relief baked into vertex colour (like the fire-stone soot): ledge tops and moon-facing faces lighter, ledge undersides and groove bottoms darker, ±10% per bay
          const P = g.attributes.position, N = g.attributes.normal, C = new Float32Array(P.count * 3), md = new THREE.Vector3(0.35, 0.75, -0.55).normalize();
          for (let v = 0; v < P.count; v++) { const x = P.getX(v), y = P.getY(v), z = P.getZ(v), a = Math.atan2(x, z), ny = N.getY(v), facing = N.getX(v) * md.x + ny * md.y + N.getZ(v) * md.z;
            const groove = Math.abs(Math.sin(a * EPI1 * 18)), step = Math.floor((y - EY + 0.3) / lift - 0.02), bay = Math.floor(a * EPI1 / 1.7 + 0.6 * rn(step, 3));
            let k = ny > 0.45 ? 1.45 : ny < -0.25 ? 0.5 : 1; if (facing > 0.45) k *= 1.3; if (groove < 0.22) k *= 0.55; k *= 0.9 + 0.2 * rn(bay, step + 7);
            C[v * 3] = C[v * 3 + 1] = C[v * 3 + 2] = Math.min(1.6, k); }
          g.setAttribute("color", new THREE.BufferAttribute(C, 3)); }
        const tl3 = texLoader, t3 = (u, c) => { const x = tl3.load(u); x.wrapS = x.wrapT = THREE.RepeatWrapping; if (c) x.colorSpace = THREE.SRGBColorSpace; return x; };
        const rockM = moonlit(new THREE.MeshStandardMaterial({ map: t3("assets/ancient/rock-col-512.jpg", true), normalMap: t3("assets/ancient/rock-nor-512.jpg"), color: 0xb5a690, roughness: 0.95, vertexColors: true }), 2.2);  /* bare pale rock catches more moon than the dark worn seats */
        const k = new THREE.Mesh(g, rockM); k.receiveShadow = true; scene.add(k);
        // the sculpted Katatome (proposals/v2/katatome.blend, seeded; 9 uneven lifts, 457 quarried and spalled blocks, worn bevels, baked tone /1.6) replaces the stand-in once it loads
        new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(assetURL("assets/greece/katatome.glb"), gl => { gl.scene.traverse(o => { if (!o.isMesh) return;
            const m = moonlit(new THREE.MeshStandardMaterial({ map: rockM.map, normalMap: rockM.normalMap, color: 0x4a4339, roughness: 1, vertexColors: true }), 2.2);  /* under half the albedo so the lantern never lights the rock brighter than the dressed skene stone at the same distance (main 2026-12-08); double moon gain keeps the far moonlit look */  // vertex colours carry ledge light and riser shade; keep it no brighter than the seats
            o.geometry.deleteAttribute("color_1"); o.geometry.setAttribute("moon", new THREE.BufferAttribute(new Float32Array(o.geometry.attributes.position.count).fill(1), 1));
            o.material = m; o.receiveShadow = true; });
          gl.scene.updateMatrixWorld(true);
          // world-space UVs (1.3 m tile): blocks sharing a plane share one texture run, so joints read from the bevels and set-backs, not from a texture break (main 2026-12-08)
          { const p = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3(); gl.scene.traverse(o => { if (!o.isMesh) return; const P = o.geometry.attributes.position, N = o.geometry.attributes.normal, U = new Float32Array(P.count * 2); nm.getNormalMatrix(o.matrixWorld);
            for (let v = 0; v < P.count; v++) { p.fromBufferAttribute(P, v).applyMatrix4(o.matrixWorld); n.fromBufferAttribute(N, v).applyMatrix3(nm).normalize(); const r = Math.hypot(p.x, p.z), rad = Math.abs(n.x * p.x + n.z * p.z) / r;  // the face is a curve: wrap faces turned to the orchestra round the arc, end faces along the radius
              if (Math.abs(n.y) > 0.7) { U[v * 2] = p.x / 1.3; U[v * 2 + 1] = p.z / 1.3; } else if (rad > 0.5) { U[v * 2] = Math.atan2(p.x, p.z) * EPI1 / 1.3; U[v * 2 + 1] = p.y / 1.3; } else { U[v * 2] = r / 1.3; U[v * 2 + 1] = p.y / 1.3; } }
            o.geometry.setAttribute("uv", new THREE.BufferAttribute(U, 2)); }); } gl.scene.traverse(o => { o.matrixAutoUpdate = false; });  // meshopt keeps the dequantise scale on the node: compose it before freezing
          scene.remove(k); g.dispose(); scene.add(gl.scene); }, undefined, () => {}); }
      // the Acropolis south slope behind it, one heightfield; it steepens into dark bare rock far back (no buildings modelled)
      { const NA = 48, NR = 26, A1 = PA + 0.3, pos = [], col = [], idx = [], moonV = [];
        for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) { const a = -A1 + 2 * A1 * i / NA, r = PERI1 + (52 - PERI1) * (j / NR) ** 1.25, e = 1 - Math.min(1, Math.max(0, (Math.abs(a) - PA) / 0.3)) ** 2;
          const q = r - EPI1, rock = q < 0 ? 0 : Math.max(0, r - 34) + Math.max(0, 3 - q), y = q < 0 ? (PY + (EY - PY) * (r - PERI1) / (EPI1 - PERI1) - 0.25) * e : q < 3 ? (EY - 0.4) * e : (EY + 2.2 * Math.min(q, 3) + 0.45 * Math.max(0, q - 3) ** 1.12 + 2.4 * Math.max(0, r - 34) + 0.3 * Math.sin(a * 9 + r * 0.8) * Math.sin(r * 0.55) * Math.min(1, q / 2)) * e;  // the Katatome: a steep cut-rock face straight behind the top row, then the slope
          pos.push(Math.sin(a) * r, y, Math.cos(a) * r); moonV.push(q < 0 ? 0 : Math.max(0.25, 1 - Math.max(0, q - 8) / 14) * e); const k = rock > 0 ? 0.55 - 0.25 * Math.min(1, rock / 8) : 1 - 0.15 * Math.min(1, (r - PERI1) / 15); col.push(k, k, k * 0.97); }
        for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const q = j * (NA + 1) + i; idx.push(q, q + NA + 1, q + 1, q + 1, q + NA + 1, q + NA + 2); }
        const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
        g.setAttribute("moon", new THREE.Float32BufferAttribute(moonV, 1)); put(worldUV(g, 1 / 3), moonlit(earth)); }
      // the ramp: a sloping earth top on stone retaining walls, from the Peripatos down to the ground
      { const C = (u, v, y) => [RS[0] + RD[0] * u + RD[1] * v, y, RS[1] + RD[1] * u - RD[0] * v], h = RW / 2, top = new THREE.BufferGeometry(), side = new THREE.BufferGeometry(), K = 10, tp = [], sp = [];
        for (let k = 0; k < K; k++) { const u0 = RL * k / K, u1 = RL * (k + 1) / K, y0 = PY * (1 - u0 / RL), y1 = PY * (1 - u1 / RL);
          tp.push(...C(u0, -h, y0), ...C(u1, h, y1), ...C(u0, h, y0), ...C(u0, -h, y0), ...C(u1, -h, y1), ...C(u1, h, y1));  // wound to face up: it faced down before, so the slope was invisible from above (user playtest 2026-12-09)
          for (const sg of [-1, 1]) { const a = C(u0, sg * h, y0), b = C(u1, sg * h, y1), c = C(u1, sg * h, 0), d = C(u0, sg * h, 0); sp.push(...a, ...c, ...b, ...a, ...d, ...c); } }
        top.setAttribute("position", new THREE.Float32BufferAttribute(tp, 3)); top.computeVertexNormals(); { const g = worldUV(top), c = g.attributes.color; for (let i = 0; i < c.count; i++) c.setXYZ(i, 1.35, 1.32, 1.25); } put(top, earth);
        // retaining walls: ashlar courses 0.42 m high, block lengths varied and joints staggered like a mason lays them, every edge chamfered 1.5 cm;
        // the wall top runs 1.1 m above the ramp surface, so the top course is cut to the slope as sloped coping (no stair-like steps)
        const blk = new THREE.MeshStandardMaterial({ map: tx(ROOM.lowMaps.blocks[0], true), normalMap: tx(ROOM.lowMaps.blocks[1]), color: 0xb8ad9a, roughness: 0.92 }), T = 0.6, CH = 0.42, WT = 1.1, parts = [];
        const yTop = u => PY * (1 - Math.min(RL, Math.max(0, u)) / RL) + WT, ang = Math.atan2(-RD[1], RD[0]);
        let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (const sg of [-1, 1]) for (let c = 0; c * CH < PY + WT; c++) { const y0 = c * CH; let u = -0.3 - (c % 2) * 0.45 - rnd() * 0.2;
          const uEnd = Math.min(RL, RL * (1 - (y0 + 0.06 - WT) / PY));  // past here the slope line is below this course: stop, so no course runs out past the one under it
          while (u < uEnd) { const len = 0.75 + rnd() * 0.4, u1 = Math.min(uEnd, u + len), um = (u + u1) / 2;
            if (y0 < Math.max(yTop(u), yTop(u1)) - 0.03) { const g = new RoundedBoxGeometry(u1 - u - 0.012, CH - 0.012, T, 1, 0.015);
              const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const lu = um + P.getX(i), wy = P.getY(i) + y0 + CH / 2, top = yTop(lu); if (wy > top) P.setY(i, Math.max(-CH / 2 + 0.03, top - y0 - CH / 2)); }
              g.translate(0, y0 + CH / 2, 0); g.rotateY(ang); const [cx, , cz] = C(um, sg * (h + T / 2), 0); g.translate(cx, 0, cz);
              const uv = g.attributes.uv, nm = g.attributes.normal; g.computeVertexNormals();
              for (let i = 0; i < uv.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), al = x * RD[0] + z * RD[1], ac = x * RD[1] - z * RD[0]; uv.setXY(i, (Math.abs(g.attributes.normal.getY(i)) > 0.6 ? ac : al + ac) / 1.6, (Math.abs(g.attributes.normal.getY(i)) > 0.6 ? al : y) / 1.6); }
              parts.push(g.index ? g.toNonIndexed() : g); }
            u = u1; } }
        const walls = new THREE.Mesh(mergeGeometries(parts), blk); walls.castShadow = walls.receiveShadow = true; scene.add(walls); }
      // the skene seen from the approach: its back and end walls get a 0.6 m ashlar outer face (same block texture), so from outside it reads as solid stone, not thin boards
      { const blk2 = new THREE.MeshStandardMaterial({ map: tx(ROOM.lowMaps.blocks[0], true), normalMap: tx(ROOM.lowMaps.blocks[1]), color: 0xb8ad9a, roughness: 0.92 }), gs = [];
        const slab = (w, d, x, z) => { const g = new RoundedBoxGeometry(w, 4.25, d, 1, 0.02); g.translate(x, 2.125, z); const P = g.attributes.position, N = g.attributes.normal, uv = g.attributes.uv;
          for (let i = 0; i < P.count; i++) uv.setXY(i, (Math.abs(N.getX(i)) > 0.6 ? P.getZ(i) : P.getX(i)) / 1.6, (Math.abs(N.getY(i)) > 0.6 ? P.getZ(i) : P.getY(i)) / 1.6); gs.push(g); };
        slab(15.0, 0.6, 0, -9.9); slab(0.6, 2.3, -7.3, -9.0); slab(0.6, 2.3, 7.3, -9.0);  /* starts behind the paraskenia (z -7.8) so the two never overlap */
        const sh = new THREE.Mesh(mergeGeometries(gs), blk2); sh.castShadow = sh.receiveShadow = true; scene.add(sh); }
      // a goal to walk toward: warm lamplight from the theatre spilling over the top of the ramp (the lamps themselves stand on the Peripatos, out of sight)
      { const glow = new THREE.PointLight(0xffa860, 160, 14, 1.2); glow.position.set(RS[0] - RD[0] * 3.2, PY + 2.2, RS[1] - RD[1] * 3.2); scene.add(glow); }
      // the west end of the Peripatos stops at a retaining wall
      { const w = new THREE.Mesh(new THREE.BoxGeometry(PERI1 - PERI0, PY, 0.5), darkStone); const a = -PA; w.position.set(Math.sin(a) * (PERI0 + PERI1) / 2, PY / 2, Math.cos(a) * (PERI0 + PERI1) / 2); w.rotation.y = a + Math.PI / 2; w.receiveShadow = true; scene.add(w); }
    }
    let clothMat, clothMesh;
    { // a cloth lying on the ground, draped over the piece hidden under it (playtest 2026-12-06: nothing hovers)
      const g = new THREE.PlaneGeometry(0.9, 0.7, 54, 42); g.rotateX(-Math.PI / 2); const P = g.attributes.position;
      const folds = [[0.9, 0.4, 7, 0.06, 0.3], [-0.5, 1, 11, 0.04, 1.7], [1, -0.7, 5, 0.05, 4.1], [0.2, 1, 15, 0.02, 2.2]];  // soft folds running different ways
      for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), r2 = x * x + z * z;
        const mound = 0.15 * Math.exp(-r2 / 0.022);  // the lump where the piece lies
        let ridge = 0; for (const [ax, az, f, amp, ph] of folds) ridge += amp * Math.pow(Math.max(0, Math.sin((x * ax + z * az) * f + ph)), 3) * (0.5 + 0.5 * Math.sin(x * 9 + z * 5 + ph));
        ridge *= Math.min(1, r2 / 0.04);
        const edge = Math.max(Math.abs(x) / 0.45, Math.abs(z) / 0.35), droop = Math.max(0, edge - 0.85) * 0.03;
        P.setY(i, 0.006 + mound + ridge - droop + 0.5 * Math.max(0, x + z - 0.55) ** 2 * 4);  // a lifted corner, edges settling to the ground
        P.setX(i, x + 0.02 * Math.sin(z * 13 + 1) * edge * edge); P.setZ(i, z + 0.02 * Math.sin(x * 11) * edge * edge); }  // not a perfect square
      g.computeVertexNormals();
      const cv = document.createElement("canvas"); cv.width = cv.height = 512; const c = cv.getContext("2d");  // undyed linen plain weave, one thread every 4 px, tiled so a thread is ~1.4 mm
      c.fillStyle = "#a59c8a"; c.fillRect(0, 0, 512, 512); let sd = 31; const rnd = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let k = 0; k < 512; k += 4) { const wv = 0.75 + 0.5 * rnd(), wf = 0.75 + 0.5 * rnd();  // uneven hand-spun threads
        c.fillStyle = `rgba(52,38,22,${0.2 * wv})`; c.fillRect(0, k + 3, 512, 1); c.fillStyle = `rgba(52,38,22,${0.2 * wf})`; c.fillRect(k + 3, 0, 1, 512);  // gaps between threads
        for (let m = 0; m < 512; m += 8) { const o = ((k >> 2) % 2) * 4; c.fillStyle = `rgba(255,244,220,${0.1 * wv})`; c.fillRect(m + o, k, 3, 3); }  // over-under highlights
      }
      for (let k = 0; k < 40; k++) { c.fillStyle = k % 2 ? "rgba(80,64,46,.16)" : "rgba(225,212,186,.14)"; const y = Math.floor(rnd() * 128) * 4; c.fillRect(rnd() * 512, y, 20 + rnd() * 60, 3); }  // slubs along single threads
      const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(5, 4); tx.anisotropy = 8;
      { const cA = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { const e = Math.max(Math.abs(g.attributes.uv.getX(i) - 0.5), Math.abs(g.attributes.uv.getY(i) - 0.5)) * 2, t = 1 + 0.25 * Math.max(0, (e - 0.88) / 0.12); cA.set([t, t, t], i * 3); } g.setAttribute("color", new THREE.BufferAttribute(cA, 3)); }  // edge band a little paler in the albedo, so loose threads read as linen
            const av = document.createElement("canvas"); av.width = av.height = 256; const ac = av.getContext("2d"); ac.fillStyle = "#fff"; ac.fillRect(0, 0, 256, 256); ac.fillStyle = "#000";
      const fr = () => 2 + Math.random() ** 2.2 * 16 + (Math.random() < 0.06 ? 10 : 0); for (let k = 0; k < 256; k += 1 + Math.floor(Math.random() * 3)) { const t = 0.8 + Math.random() * 1.2; for (const [x0, y0, w0, h0] of [[0, k, fr(), t], [256, k, -fr(), t], [k, 0, t, fr()], [k, 256, t, -fr()]]) ac.fillRect(x0, y0, w0, h0); }  /* thread ends of uneven length, the odd longer loose thread */  // ragged, frayed threads at every edge
      const alpha = new THREE.CanvasTexture(av);
      clothMat = new THREE.MeshStandardMaterial({ map: tx, bumpMap: tx, bumpScale: 1.2, alphaMap: alpha, alphaTest: 0.5, vertexColors: true, color: 0x948a78, roughness: 1, side: THREE.DoubleSide });  /* toned down so the lantern shows the folds instead of a white glare */ clothMesh = new THREE.Mesh(g, clothMat); clothMesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaMap: alpha, alphaTest: 0.5 });  /* frayed threads cast thread shadows, not solid spikes */ clothMesh.position.set(1.9, 0, -6.55); clothMesh.rotation.y = 0.4; clothMesh.receiveShadow = clothMesh.castShadow = true; scene.add(clothMesh); }
    const zp = {  // one spot per place (scenery names live in the page data)
      rampFoot: [RS[0] + RD[0] * (RL + 1.2) + RD[1] * 0.55, 0.06, RS[1] + RD[1] * (RL + 1.2) - RD[0] * 0.55],  // on the path at the foot of the ramp, by the right wall
      rampTop: [RS[0] + RD[0] * 0.5 - RD[1] * 0.6, PY + 0.06, RS[1] + RD[1] * 0.5 + RD[0] * 0.6],  // at the head of the ramp, by the left wall
      peripatos: [Math.sin(0.95) * (PERI1 - 0.6), PY + 0.06, Math.cos(0.95) * (PERI1 - 0.6)],  // on the walkway, against its outer edge
      altar: [0.55, 0.62, 0.1], rim: polar(5.5, 1.2), parodosL: [-7.6, 0.06, -4.2], parodosR: [7.6, 0.06, -4.2],
      skeneIn: [1.2, 0.06, -8.45],  // on the earth floor inside the skene, right of the central door, clear of the leaf that swings in on the left
      doorC: [0.3, 0.06, -7.15], doorL: [-4.3, 0.06, -7.15], paraskenion: [7.4, 0.06, -6.05],
      rack: [RACK[0], 0.06, RACK[1] + 0.25], statue: [-7.5, 0.86, -3.3],
      thrones: polar(R0 + 0.6, 0.35, true), lampL: [-2.85, 0.06, -6.8], lampR: [2.85, 0.06, -6.8],  // user: "Reword to lamps"; outer side of each clay lamp, clear of the columns and doors
      middle: polar(R0 + TIER * 3.5, 0.9, true), stair: polar(R0 + TIER * 2.75, -0.5, true),
      back: polar(R0 + TIER * 6.5, -0.4, true), behind: [2.5, 0.06, -10.65], pot: [8.02, 0.06, -3.2],  /* "at the foot of a cracked pot": beside the base, off the lantern hotspot when you face the pot */
      step: polar(R0 - 0.25, 0.1), inscr: polar(R0 + TIER * 5.5, 1.25, true), gutter: polar(6.15, -0.6),
      statueB: [-8.15, 0.06, -3.25],  /* behind the base, away from the orchestra */ rackIn: [RACK[0], 0.75, RACK[1]], crack: [-8.47, 0.4, -5.0],
      cloth: [1.9, -0.04, -6.55],  /* below the drape, so settle() keeps the piece on the ground under it */ stairTop: polar(R0 + TIER * 6.2, -0.5, true),
    };
    for (const k of ["stair", "stairTop"]) { const [x, , z] = zp[k], y = stairY(x, z, Math.hypot(x, z)); if (y != null) zp[k][1] = y + 0.06; }  // on the step itself, not inside it
    const doorM = (() => { const t = (u, c) => { const x = texLoader.load(u); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.repeat.set(1, 1.85); x.anisotropy = 4; if (c) x.colorSpace = THREE.SRGBColorSpace; return x; };
      return new THREE.MeshStandardMaterial({ map: t(ROOM.lowMaps.planks[0], true), normalMap: t(ROOM.lowMaps.planks[1]), roughness: 0.85 }); })();
    const doors = DOORS.map(([x, id]) => { const pivot = new THREE.Group(); pivot.position.set(x - 0.65, 0, DOOR_Z);
      const lo = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.4, 0.1), doorM); lo.position.set(0.65, 1.2, 0); lo.castShadow = true; pivot.add(lo); scene.add(pivot);  // Low leaf: the same weathered upright planks as the High door (Poly Haven, CC0, 512 px copy), about nine boards across at true width (tester 2026-12-13: plank box grain smeared into streaks)
      return { id, pivot, lo, lib: "Prop_Door" + id, swing: 1.45, gap: [x, -7.7, 0.55] }; });
    { // the skene ceiling, both qualities: timber beams across the passage, resting 0.1 m into the front and back walls, carrying boards (auditor 2026-12-13;
      // Townsend 1986 p. 435 restores a flat roof over the central section; timber framing is general classical practice, not attested for this skene: greece-set-sources.md)
      const t = (u, c) => { const x = texLoader.load(u); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 4; if (c) x.colorSpace = THREE.SRGBColorSpace; return x; };
      const wm = new THREE.MeshStandardMaterial({ map: t(ROOM.lowMaps.planks[0], true), normalMap: t(ROOM.lowMaps.planks[1]), roughness: 0.85 });
      const Z0 = -7.7, Z1 = -9.5, TOP = 3.0, BT = 0.04, BW = 0.18, BH = 0.22, bs = [];
      // UVs: the texture's boards run along v (one tile about 1.3 m tall, nine boards across), so u across a part and v along its length keep the grain lengthwise at true scale
      const uvBox = (g, along) => { const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
        for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i));
          const l = along === "z" ? z : x, c = along === "z" ? (ax > 0.5 ? y : x) : (ay > 0.5 ? z : y); U.setXY(i, c / 1.3, l / 1.3); } return g; };
      for (let x = -6.3; x <= 6.31; x += 0.9) { const g = new THREE.BoxGeometry(BW, BH, Z0 - Z1); g.translate(x, TOP - BT - BH / 2, (Z0 + Z1) / 2); bs.push(uvBox(g, "z")); }
      const beams = new THREE.Mesh(mergeGeometries(bs), wm); beams.castShadow = beams.receiveShadow = true; scene.add(beams);
      const boards = new THREE.Mesh(uvBox((() => { const g = new THREE.BoxGeometry(13.8, BT, Z0 - Z1); g.translate(0, TOP - BT / 2, (Z0 + Z1) / 2); return g; })(), "x"), wm); boards.receiveShadow = true; scene.add(boards); }
    const folded = new THREE.Group(); folded.position.set(1.3, 0, -6.2); folded.rotation.y = 0.9; scene.add(folded);  // the cloth folded in three beside the spot
    for (let i = 0; i < 3; i++) {  // three soft folded layers: pillowed tops, edges rounding down, the top layer's corner drooping to the ground (user: "reads as a solid block")
      const w = 0.36 - i * 0.025, d = 0.27 - i * 0.02, g = new THREE.PlaneGeometry(w, d, 18, 14); g.rotateX(-Math.PI / 2); const P = g.attributes.position;
      for (let k = 0; k < P.count; k++) { const x = P.getX(k), z = P.getZ(k), ex = Math.min(1, (w / 2 - Math.abs(x)) / 0.03), ez = Math.min(1, (d / 2 - Math.abs(z)) / 0.03);
        let y = 0.012 * i + 0.014 * Math.sqrt(Math.max(0, ex)) * Math.sqrt(Math.max(0, ez)) + 0.002 * Math.sin(x * 60 + i) * ex * ez;  // rounded edges, slight wrinkles
        if (i === 2) { const c = Math.max(0, x / w + z / d - 0.55) * 2.2; y = y * (1 - Math.min(1, c)) + 0.004 * Math.min(1, c); P.setX(k, x + c * 0.03); P.setZ(k, z + c * 0.03); }  // a corner slipping off the stack
        P.setY(k, y); }
      g.computeVertexNormals(); g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3)); const l = new THREE.Mesh(g, clothMat); l.rotation.y = (i - 1) * 0.06; l.castShadow = l.receiveShadow = true; folded.add(l); }
    return {
      spots: { paraskenion: [[7.4, 0.06, -6.05], [6.23, 0.06, -6.26]],  // both in front of the wing, 1.2 m apart (the first lay inside it: tester 2026-12-17)
        stair: [zp.stair, [-4.45, 1.185, 8.14]],  // the second piece lies on a lower half-step (top 1.125), 1.3 m from the first; beside the first one, at its height, it started inside the next step and fell to the ground (tester 2026-12-15)
        parodosL: [[-7.6, 0, -4.2], [-8.22, 0, -4.06], [-7.56, 0, -4.7]],
        rack: [[-5.4, 0.06, -6.0], [-7.4, 0.06, -6.0]], statue: [[-7.5, 0.86, -3.3], [-6.4, 0.06, -2.6]] },  // two open pieces at each place sit 1 m+ apart and 1 m+ from the hidden piece beside them (main-session spread check 2026-12-07)  // the second piece clear of the statue base's corner (it overlapped by 19 x 11 cm)
      prim, zp, torches, doors, covers: [{ zone: "cloth", drape: clothMesh, folded }],
      floor: (x, z) => { const r = Math.hypot(x, z); return inRamp(x, z) ? rampY(x, z) : inEpi(x, z) ? epiY(x, z, r) : inPeri(x, z) && r >= PERI0 ? PY : inSeats(x, z) ? stairY(x, z, r) ?? tierY(r) : 0; },
      blocked: (x, z, open) => inRamp(x, z) ? false : inRamp(x, z, 1.2) || atRowEnd(x, z) || (Math.hypot(x, z) > R0 + TIER * (N - 0.5) && !inPeri(x, z) && !inEpi(x, z))  // the ramp is a walled corridor; the Peripatos runs between the lower and upper seats
        || (Math.abs(x) < 7.2 && z < -7.4 && z > -9.8 && !(Math.abs(x) < 6.35 && z < -7.85 && z > -8.95)  // the skene walls; the passage inside is open, kept 0.45 m off the inner faces so the lantern still lights a wall the player walks up to (tester 2026-12-13: black at 8 cm)
            && !(z >= -7.85 && DOORS.some(([dx, id]) => open?.has(id) && Math.abs(x - dx) < 0.5)))          // an open doorway
        || DOORS.some(([dx, id]) => open?.has(id) && Math.abs(x - (dx - 0.65)) < 0.12 && z < -7.5 && z > -8.95)  // the open leaf itself
        || Math.hypot(x, z) < 0.9                                     // the altar
        || (Math.abs(x) > 8.3 && z > -6.4 && z < -2.8 && !(inSeats(x, z) && Math.hypot(x, z) >= R0))  // parodos walls and the ground beyond; not the outer ends of rows 4-7, where no wall stands
        || z < -11 || (z < -7.4 && Math.abs(x) > 9)
        || (Math.abs(x) < 7.7 && z < -9.55 && z > -10.3) || (Math.abs(Math.abs(x) - 7.3) < 0.4 && z < -7.5 && z > -10.3)  // the skene's ashlar outer shell
        || (Math.abs(Math.abs(x) - 6.9) < 0.85 && Math.abs(z + 7.1) < 0.75)          // the two paraskenia
        || SOLIDS.some(([sx, sz, r]) => Math.hypot(x - sx, z - sz) < r),
      onSet(lib, objs, setRoot, D) {
        { const o = setRoot.getObjectByName("Orchestra"); if (o) { o.visible = false; setRoot.add(orchDisc()); } }
        // seats, stair steps and (until a checked source says otherwise) the altar, skene cornice and statue base: Piraeus limestone, not the set file's marble (Diazoma, greece-set-sources.md; auditor 2026-12-13), the same ashlar look as Low:
        // Poly Haven medieval_blocks_03 (CC0, Low copy), Low's tint, UVs projected at world scale (one tile per 1.5 m) so High and Low match
        { const t = (u, c) => { const x = texLoader.load(u); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 4; if (c) x.colorSpace = THREE.SRGBColorSpace; return x; };
          const lime = new THREE.MeshStandardMaterial({ map: t(ROOM.lowMaps.blocks[0], true), normalMap: t(ROOM.lowMaps.blocks[1]), color: 0xb9ae9b, roughness: 0.9 }), p = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
          setRoot.updateMatrixWorld(true);
          setRoot.traverse(o => { if (!o.isMesh || !/^(Seat|StairStep|Altar|SkeneCornice|StatueBase)/.test(o.name)) return; const g = o.geometry = o.geometry.clone(), P = g.attributes.position, N = g.attributes.normal; if (!N) return; nm.getNormalMatrix(o.matrixWorld); const uv = new Float32Array(P.count * 2);
            for (let k = 0; k < P.count; k++) { p.fromBufferAttribute(P, k).applyMatrix4(o.matrixWorld); n.fromBufferAttribute(N, k).applyMatrix3(nm); const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
              const [a, c] = ay >= ax && ay >= az ? [p.x, p.z] : ax >= az ? [p.z, p.y] : [p.x, p.y]; uv[k * 2] = a / 1.5; uv[k * 2 + 1] = c / 1.5; }
            g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); o.material = lime; }); }  // the set's marble orchestra gives way to the same packed earth as Low (tester 2026-12-13: High showed marble, Low paving)
        { const r = setRoot.getObjectByName("Paraskenion"), l = r?.clone(); if (l) { l.name = "Paraskenion_left"; l.position.x = -r.position.x; r.parent.add(l); } }  // the set file has only the right wing; the Lycurgan skene had two (greece-set-sources.md)
        setRoot.traverse(o => { if (/^Rack(Bar|Post)/.test(o.name)) o.position.z = RACK[1]; });
        { // the parodos walls and the paraskenion read as flat pale boards from the approach: give them the same ashlar as the skene shell, at world scale
          const tl = texLoader, t = (u, c) => { const x = tl.load(u); x.wrapS = x.wrapT = THREE.RepeatWrapping; if (c) x.colorSpace = THREE.SRGBColorSpace; return x; };
          const ash = new THREE.MeshStandardMaterial({ map: t(ROOM.lowMaps.blocks[0], true), normalMap: t(ROOM.lowMaps.blocks[1]), color: 0xb8ad9a, roughness: 0.92 });
          setRoot.traverse(o => { if (!o.isMesh || !/^(ParodosWall|Paraskenion)/.test(o.name)) return; o.updateWorldMatrix(true, false); const g = o.geometry = o.geometry.clone(), P = g.attributes.position, N = g.attributes.normal, v = new THREE.Vector3(), n = new THREE.Vector3(), uv = new Float32Array(P.count * 2), nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
            for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); n.fromBufferAttribute(N, i).applyMatrix3(nm); const ax = Math.abs(n.x), ay = Math.abs(n.y); uv[i * 2] = (ax > 0.6 ? v.z : v.x) / 1.6; uv[i * 2 + 1] = (ay > 0.6 ? v.z : v.y) / 1.6; }
            g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); o.material = ash; });
          const solid = []; setRoot.traverse(o => { if (o.isMesh && /^(ParodosWall|Paraskenion)/.test(o.name)) solid.push(o); });
          for (const o of solid) { const b = new THREE.Box3().setFromObject(o), sz = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), g = new RoundedBoxGeometry(sz.x, sz.y + 0.04, sz.z, 1, 0.02);  // solid, with real end faces, sunk 4 cm so the base meets the ground
            g.translate(c.x, sz.y / 2 - 0.02, c.z); const P = g.attributes.position, N = g.attributes.normal, uv = g.attributes.uv;
            for (let i = 0; i < P.count; i++) uv.setXY(i, (Math.abs(N.getX(i)) > 0.6 ? P.getZ(i) : P.getX(i)) / 1.6, (Math.abs(N.getY(i)) > 0.6 ? P.getZ(i) : P.getY(i)) / 1.6);
            const m = new THREE.Mesh(g, ash); m.castShadow = m.receiveShadow = true; m.name = o.name + "_solid"; o.visible = false; setRoot.parent.add(m); } }
        setRoot.traverse(o => { if (/^(Column|Capital|Architrave)/.test(o.name)) o.visible = false; });  // the set file still holds the later colonnade; see build()
        const LINEN = new THREE.Color(0x8a7a62);  // masks become the modelled ones (comic for the comedy writers), plus the amphora
        for (const o of objs) {
          const name = o.userData.shape === "mask" ? (/aristophanes|menander/.test(o.userData.frag) ? "Prop_MaskComic" : "Prop_MaskTragic") : null;
          if (!name || !lib[name]) continue;
          const c = lib[name].clone(); c.position.set(0, 0.27, 0); c.rotation.set(-0.35, 0, 0);
          const tint = D.props[o.userData.frag.split("#")[0]]?.color;
          c.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); if (tint != null) m.material.color.setHex(tint).lerp(LINEN, 0.75); m.material.roughness = 0.85; m.material.metalness = 0;  /* painted linen-and-plaster, not plastic: the card colour, muted */ m.userData.frag = o.userData.frag; } });
          const own = o.userData.own; c.position.add(own.position); o.userData.lo = [own]; o.userData.hi = c; o.add(c);  // swap only the mask; the scrap stays
        }
        // the mask rack in the wings: the set's shelf on two posts, plus a top rail with pegs, and spare undyed linen masks hanging from them by cords,
        // so it reads as a rack, never a bare cross (user 2026-12-06). Masks after the Pronomos Vase (Naples 81673), where actors hold their masks;
        // the rack itself is a staging choice, not a sourced claim.
        { const wood = setRoot.getObjectByName("RackBar")?.material, rk = new THREE.Group(); rk.position.set(RACK[0], 0, RACK[1]); setRoot.add(rk);
          const piece = (geo, x, y, z) => { const m = new THREE.Mesh(geo, wood); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; rk.add(m); return m; };
          piece(new THREE.BoxGeometry(1.26, 0.07, 0.09), 0, 1.36, 0);  // the top rail, resting on the posts
          const cordM = new THREE.MeshStandardMaterial({ color: 0x6a5a44, roughness: 1 });
          [["Prop_MaskTragic", -0.34], ["Prop_MaskComic", 0], ["Prop_MaskTragic", 0.34]].forEach(([n, x], i) => {
            const peg = piece(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 6), x, 1.3, 0.07); peg.rotation.x = Math.PI / 2;  // a wooden peg through the rail
            const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.08, 4), cordM); cord.position.set(x, 1.25, 0.12); rk.add(cord);
            const m = mkMask(["tragicM", "comic", "tragicF"][i]);
            m.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(m), sz = b.getSize(new THREE.Vector3()), k = 0.26 / Math.max(sz.y, 1e-3); m.scale.multiplyScalar(k);
            m.updateMatrixWorld(true); const b2 = new THREE.Box3().setFromObject(m); m.position.set(x - (b2.min.x + b2.max.x) / 2, 1.21 - b2.max.y, 0.13 - b2.min.z + (i - 1) * 0.004); m.rotation.y = (i - 1) * 0.06; rk.add(m); }); }
        if (lib.Prop_Amphora) { setRoot.add(placeProp(lib.Prop_Amphora.clone(), 8.2, 0, -3.5, 0.9)); }
      },
    };
  },
};
/* Sculpted Greek theatre masks, using the user's reference photo of Greek terracotta masks as a guide (proposals/v2/reference/greek-masks-user-reference.webp;
   user 2026-12-07: "use the Greek as references. They do not need to be exact copies of museum pieces."). A wide open funnel mouth cut through
   the mask, deep-set eyes with pierced pupils, brows and a furrowed forehead, a ridged nose, carved hair rolls and beard locks, in one clay
   colour like the originals. Faces +z, about 0.26 m tall. */
const MASK = {
  tragicM: { col: 0x7a6a54, beard: true, sorrow: true, mouthW: 0.46, mouthH: 0.46, smile: -0.1, nose: 1, onkos: true, locks: false },
  tragicF: { col: 0x867660, beard: false, sorrow: true, mouthW: 0.4, mouthH: 0.4, smile: -0.06, nose: 0.8, onkos: true, locks: true },
  comic:   { col: 0x7a4124, beard: true, sorrow: false, mouthW: 0.62, mouthH: 0.4, smile: 0.4, nose: 1.6, onkos: false, locks: false },
};
let clayTex;
function mkMask(kind) {
  const K = MASK[kind];
  if (!clayTex) { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"); let h = 3; const r = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296);
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, 128, 128);  // tinted by the material colour: fired clay with worn slip
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(${r() < .5 ? "90,80,70" : "255,255,255"},${.05 + r() * .1})`; g.beginPath(); g.ellipse(r() * 128, r() * 128, 3 + r() * 14, 2 + r() * 9, r() * 3, 0, 7); g.fill(); }
    for (let i = 0; i < 600; i++) { g.fillStyle = `rgba(60,50,40,${.15 + r() * .25})`; g.fillRect(r() * 128, r() * 128, 1, 1); }
    clayTex = new THREE.CanvasTexture(c); clayTex.colorSpace = THREE.SRGBColorSpace; clayTex.wrapS = clayTex.wrapT = THREE.RepeatWrapping; }
  const W = 0.085, H = 0.105, D = 0.05;  // face half-width, half-height (brow to chin), depth of the curve
  const mouthC = -0.5, eyeY = 0.16, eyeX = 0.36;
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const bump = (u, v, cu, cv, ru, rv) => { const d = ((u - cu) / ru) ** 2 + ((v - cv) / rv) ** 2; return d < 1 ? (1 - d) ** 2 : 0; };
  const mouthV = u => mouthC + K.smile * (u / K.mouthW) ** 2 - K.smile * 0.5;  // the mouth's centre line: up at the corners for comedy, down for tragedy
  const inMouth = (u, v) => ((u / K.mouthW) ** 2 + ((v - mouthV(u)) / (K.mouthH / 2)) ** 2) < 1;
  // outline: one continuous curve. The face oval, widened into a hair crown at the top (taller onkos for tragedy), long side locks for the
  // beardless tragic mask, and a beard tapering below the mouth for bearded masks
  const face = v => 1.02 * Math.sqrt(Math.max(0, 1 - ((v - 0.05) / 1.0) ** 2)) * 0.25 + 0.78 * Math.sqrt(Math.max(0, 1 - ((v + 0.1) / 1.05) ** 2));
  const T = K.onkos ? 0.85 : 0.6, w55 = face(0.55) + 0.32;  // a broad crown, wider than the face
  const halfW = v => { if (v > 0.55) { const t = (v - 0.55) / T; return t >= 1 ? 0 : w55 * Math.pow(1 - Math.pow(t, 2.2), 0.5); }  // a broad rounded mass of curls, no point on top
    let w = face(v) + 0.32 * sm(0.3, 0.55, v) + 0.12 * sm(-0.05, 0.2, v) * sm(0.55, 0.35, v);  // the curl mass widens down to locks at the temples
    if (K.locks) w += 0.2 * sm(0.45, 0.2, v) * (v > -1.05 ? 1 : Math.sqrt(Math.max(0, 1 - ((v + 1.05) / 0.2) ** 2)));
    if (K.beard && v < -0.6) { const t = (-0.6 - v) / 0.75; w = t >= 1 ? 0 : face(-0.6) * (1 - 0.75 * t) * Math.sqrt(1 - t ** 4); }
    return w; };
  const hairAmt = (u, v) => Math.max(sm(0.42, 0.62, v), sm(0.88, 1.0, Math.abs(u) / Math.max(0.01, face(v))) * sm(-0.05, 0.2, v), K.locks ? sm(0.9, 1.0, Math.abs(u) / Math.max(0.01, face(v))) * sm(0.5, 0.3, v) : 0,
    K.beard && !inMouth(u, v) ? sm(-0.6, -0.78, v) : 0);
  // irregular snail curls: jittered cells, each a round curl of its own size with a faint spiral groove
  const snail = (u, v) => { const S = 7, cu = u * S, cv = v * S, iu = Math.floor(cu), iv = Math.floor(cv); let best = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const gu = iu + a, gv = iv + b, h1 = Math.sin(gu * 127.1 + gv * 311.7) * 43758.5453, h2 = Math.sin(gu * 269.5 + gv * 183.3) * 43758.5453, f1 = h1 - Math.floor(h1), f2 = h2 - Math.floor(h2);
      const px = gu + 0.15 + 0.7 * f1, py = gv + 0.15 + 0.7 * f2, rad = 0.5 + 0.45 * ((f1 * 7.3) % 1), dx = cu - px, dy = cv - py, d = Math.hypot(dx, dy) / rad;
      if (d < 1) best = Math.max(best, (1 - d * d) * (0.85 + 0.15 * Math.sin(Math.atan2(dy, dx) * 2 + d * 10)) * (0.7 + 0.3 * f2)); }
    return best; };
  const relief = (u, v) => {
    const base = Math.sqrt(Math.max(0, 1 - 0.55 * u * u - 0.18 * v * v)) - 1;  // the curved face
    const a = hairAmt(u, v);
    const strands = v > 0.3 ? Math.abs(Math.sin(u * 26 + Math.sin(v * 9) * 1.5)) * Math.abs(Math.sin(v * 13 + u * 2)) : Math.abs(Math.sin(u * 30 + v * 4 + Math.sin(v * 7)));
    const curls = v > -0.1 ? snail(u, v) : Math.sqrt(Math.abs(Math.sin(u * 22 + Math.sin(v * 6) * 1.2)));  // thick curls on the crown, rope-like locks in the beard
    const hairZ = base + 0.34 + 0.3 * curls + 0.05 * strands - (v > 0.55 ? 0.6 * ((v - 0.55) / T) ** 2 : 0) - 0.25 * (u / Math.max(0.2, halfW(v))) ** 4 - (v < -0.6 ? 0.12 * ((-0.6 - v) / 0.75) ** 2 : 0);  // carved rolls and locks
    let z = base;
    // brows: tragic brows rise toward the centre (grief), comic brows arch high at the sides
    const browY = eyeY + 0.14 + (K.sorrow ? 0.12 * (1 - Math.min(1, Math.abs(u) / 0.6)) : 0.1 * Math.min(1, Math.abs(u) / 0.5));
    z += 0.34 * Math.exp(-(((v - browY) / 0.075) ** 2)) * sm(0.95, 0.2, Math.abs(u));
    if (v > browY + 0.05) z += 0.05 * Math.sin((v - browY) * 45) * sm(0.85, 0.3, Math.abs(u));  // forehead furrows
    z -= 0.5 * bump(Math.abs(u), v, eyeX, eyeY, 0.22, 0.17);  // deep-set eye sockets
    z += 0.07 * bump(Math.abs(u), v, eyeX, eyeY - 0.13, 0.2, 0.06);  // lower lids
    z += K.nose * 0.6 * Math.exp(-((u / (0.07 + 0.08 * sm(0.3, -0.25, v))) ** 2)) * sm(0.32, 0.1, v) * sm(-0.36, -0.2, v);  // the nose, widening to the tip
    z += K.nose * 0.24 * bump(Math.abs(u), v, 0.11, -0.25, 0.09, 0.07);  // nostril wings
    z += (K.sorrow ? 0.16 : 0.32) * bump(Math.abs(u), v, 0.5, -0.22, 0.28, 0.24);  // cheeks (comedy's are fat)
    z += 0.3 * Math.exp(-(((Math.sqrt((u / K.mouthW) ** 2 + ((v - mouthV(u)) / (K.mouthH / 2)) ** 2) - 1.2) / 0.24) ** 2));  // thick lips round the open mouth
    if (!K.sorrow) z -= 0.05 * bump(Math.abs(u), v, K.mouthW + 0.08, mouthV(K.mouthW) + 0.05, 0.08, 0.1);  // dimples at the grin's corners
    return z * (1 - a) + hairZ * a;
  };
  // the grid, dropping cells outside the outline or inside the mouth and pupils
  const NU = 72, NV = 110, U0 = -1.35, U1 = 1.35, V0 = -1.5, V1 = 1.35, pos = [], uv = [], idx = [];
  const keep = (u, v) => Math.abs(u) <= halfW(v) && !inMouth(u, v) && !(((Math.abs(u) - eyeX) / 0.085) ** 2 + ((v - eyeY) / 0.065) ** 2 < 1);
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const u = U0 + (U1 - U0) * i / NU, v = V0 + (V1 - V0) * j / NV;
    let [x, y] = [u, v];  // snap stair-stepped grid points onto the outline and the hole rims, so edges are smooth curves
    if (Math.abs(x) > halfW(y)) x = Math.sign(x) * halfW(y);
    { const e = Math.sqrt((x / K.mouthW) ** 2 + ((y - mouthV(x)) / (K.mouthH / 2)) ** 2); if (e < 1 && e > 0.55) { x /= e; y = mouthV(x) + (y - mouthV(u)) / e; } }
    { const ex = Math.abs(x) - eyeX, e = Math.sqrt((ex / 0.085) ** 2 + ((y - eyeY) / 0.065) ** 2); if (e < 1 && e > 0.4) { x = Math.sign(x) * (eyeX + ex / e); y = eyeY + (y - eyeY) / e; } }
    pos.push(x * W, y * H, (relief(x, y) + 1) * D); uv.push(u * 1.3, v * 1.3); }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1;
    if (keep(U0 + (U1 - U0) * (i + .5) / NU, V0 + (V1 - V0) * (j + .5) / NV)) idx.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const clay = new THREE.MeshStandardMaterial({ map: clayTex, color: K.col, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  const G = new THREE.Group(), shell = new THREE.Mesh(g, clay); shell.receiveShadow = true; G.add(shell);  // casts no shadow: the lantern's hard shadow read as extra black masks on the column
  // the mouth and eye holes go through a thick clay wall: a short dark funnel behind each, so they read as deep openings, not paint
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: 1, side: THREE.DoubleSide });
  const funnel = (cx, cy, rx, ry, depth, z0) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.7, 1, 20, 1, true), dark); m.rotation.x = Math.PI / 2; m.scale.set(rx, depth, ry); m.position.set(cx, cy, z0 - depth / 2); G.add(m); };
  funnel(0, mouthC * H, K.mouthW * W * 0.98, K.mouthH / 2 * H * 0.95, 0.03, (relief(0, mouthC) + 1) * D);
  for (const s of [-1, 1]) funnel(s * eyeX * W, eyeY * H, 0.085 * W, 0.065 * H, 0.015, (relief(s * eyeX, eyeY) + 1) * D);
  return G;
}
function lyingMask(kind) {  // a card's mask laid face-up on the ground beside its scrap, propped slightly on its hair
  const m = mkMask(kind), g = new THREE.Group(); m.rotation.x = -Math.PI / 2 + 0.3; g.add(m); g.updateMatrixWorld(true);
  m.position.y = -new THREE.Box3().setFromObject(m).min.y; return g;
}
export const init = ctx => run(ctx, ROOM);
export { mkMask };  // the Hub hangs the approved Greek masks beside the Greece door
