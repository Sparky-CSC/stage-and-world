// Ghost Light v2 engine: lantern, reveal, controls, post-processing, turntable, set loading. Shared by every v2 room.
// A room module ({room}-v2.scene.js) supplies only its set: see ROOM in greece-v2.scene.js for the shape.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { VignetteShader } from "three/addons/shaders/VignetteShader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

export { THREE };
{ const C = THREE.ShaderChunk, k = "tonemapping_pars_fragment", at = "color = ACESOutputMat * color;";  // near-black goes neutral: 8-bit rounding left lone red steps (1,0,0) on black, which count as red flashes when the view turns
  if (C[k].includes(at)) C[k] = C[k].replace(at, at + "\n\tcolor = max( color, vec3( 0.0 ) ); { float nbMax = max( color.r, max( color.g, color.b ) ); color = mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, smoothstep( 0.0012, 0.008, nbMax ) ); }"); }
// KTX2 (ETC1S) twins of the 512 px colour tiles and the sets stay block-compressed on the GPU (about a quarter of the memory of a JPEG);
// normal maps load as JPEG because no KTX2 encoding of them was smaller than the JPEG (user chose "smaller downloads").
// The original JPEG or glb is the fallback when a twin is missing or the browser cannot transcode it. Same API as TextureLoader.load.
export const KTX = false;  // KTX2 off (2026-12-08): tried and measured, every twin set downloaded more than the JPEG/WebP originals plus a 488 KB decoder; the user chose "smaller downloads". Set true to switch back on.
let ktx2 = null;  // created by ktxInit only when KTX is on, so nothing KTX-related is fetched while it is off
let ktxReady; const ktxGate = new Promise(r => { ktxReady = r; });
export function ktxInit(renderer) { if (!KTX) return; import("three/addons/loaders/KTX2Loader.js").then(({ KTX2Loader }) => {
  ktx2 = new KTX2Loader().setTranscoderPath("https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/basis/").detectSupport(renderer); ktxReady(); }); }  // every page with its own renderer (the rooms, the Hub) opens the gate once it has one
/* asset paths are relative to this file, not the page, so es/ pages (one folder down) load the same shared copies */
const ROOT = new URL("./", import.meta.url);
export const assetURL = u => /^(https?:|data:|blob:|\/)/.test(u) ? u : new URL(u, ROOT).href;
export const texLoader = { load(u) { u = assetURL(u); const t = new THREE.Texture(), fb = () => new THREE.ImageLoader().load(u, img => { t.image = img; t.needsUpdate = true; });
  if (!KTX || !/-col-\d+\.jpg$/.test(u)) { fb(); return t; }
  ktxGate.then(() => ktx2.load(u.replace(/\.jpg$/, ".ktx2"), c => {  // the twin is stored bottom-up (toktx --lower_left_maps_to_s0t0), matching the JPEG's flipY
    Object.assign(t, { isCompressedTexture: true, image: c.image, mipmaps: c.mipmaps, format: c.format, type: c.type, generateMipmaps: false, flipY: false, minFilter: c.minFilter, magFilter: c.magFilter }); t.needsUpdate = true; }, undefined, fb));
  return t; } };
export function mat(color, rough, metal = 0) { return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }); }
export function crack(scene, x, y, z) {  // Low-quality stand-in for a carved fissure: a jagged near-black opening on a wall facing +x
  // left edge zigzags; the right edge follows it in step, so the opening is wide at the bottom and pinches shut at the top
  const L = [[-.1,-.72],[-.02,-.58],[-.11,-.42],[-.01,-.26],[-.09,-.1],[0,.06],[-.07,.22],[.01,.38],[-.05,.52],[.02,.66],[-.01,.78],[.005,.85]], s = new THREE.Shape();
  L.forEach(([u, v], i) => i ? s.lineTo(u, v) : s.moveTo(u, v)); [...L].reverse().forEach(([u, v]) => s.lineTo(u + 0.005 + 0.17 * (0.85 - v) / 1.57, v));
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: 0x050403, side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.y = Math.PI / 2; scene.add(m); return m;
}
// seat a modelled prop with its base centred on (x, y, z). The compressor can store an offset in a prop node's own
// position, so position.set() alone can sink or lift it; this measures the real bounds instead.
export function placeProp(c, x, y, z, s = 1) {
  c.scale.multiplyScalar(s); c.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(c);
  c.position.x += x - (b.min.x + b.max.x) / 2; c.position.y += y - b.min.y; c.position.z += z - (b.min.z + b.max.z) / 2; return c;
}
export const flameTime = { value: 0 };  // shared clock for every flame; frozen when motion is reduced
const FLAME_VS = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const FLAME_FS = `uniform float uT; uniform float uGain; uniform float uSeed; varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main(){
  float y = vUv.y, t = uT * 1.6 + uSeed;
  float fb = n(vec2(vUv.x * 4.0, y * 5.0 - t * 2.2)) * 0.6 + n(vec2(vUv.x * 9.0, y * 11.0 - t * 3.5)) * 0.4;  // rising turbulence
  float x = (vUv.x - 0.5) + (fb - 0.5) * 0.35 * y;          // tongues sway more toward the tip
  float w = 0.42 * pow(1.0 - y, 0.85) * (0.75 + 0.5 * fb) * sqrt(smoothstep(0.0, 0.22, y));   // tapered body and rounded base, ragged edge
  float a = smoothstep(w, w * 0.35, abs(x)) * smoothstep(0.0, 0.08, y) * (1.0 - smoothstep(0.55, 1.0, y + fb * 0.25));
  vec3 c = mix(vec3(0.7, 0.1, 0.01), vec3(1.0, 0.36, 0.04), smoothstep(0.1, 0.55, a));  // deep red-orange edges and tips
  c = mix(c, vec3(1.0, 0.78, 0.35), smoothstep(0.75, 0.98, a) * (1.0 - y) * (1.0 - y));  // a small yellow core low down, so stacked tongues stay warm, not white  // hot white-yellow core low in the flame
  gl_FragColor = vec4(c * a * 0.32 * uGain, a);  // dim enough that three overlapping tongues plus bloom don't burn out to white
}`;
export function flameLight(scene, x, y, z, power = 14, size = 1) {  // real-looking flame: crossed noise-scrolled tongues, embers for a fire, warm point light
  const flame = new THREE.Group(); flame.position.set(x, y - 0.14 * size, z); scene.add(flame);
  for (const [w, h, dx, dz, seed] of [[0.42, 0.8, 0, 0, 0], [0.26, 0.55, 0.13, 0.05, 3.7], [0.24, 0.48, -0.12, -0.06, 7.1], [0.18, 0.36, 0.05, -0.12, 11.3], [0.16, 0.32, -0.04, 0.12, 15.9]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w * size, h * size), new THREE.ShaderMaterial({ uniforms: { uT: flameTime, uSeed: { value: seed + Math.random() * 10 }, uGain: { value: size < 0.3 ? 2.6 : 1 } },  // small lamp flames need more gain to read over lit stone
      vertexShader: FLAME_VS, fragmentShader: FLAME_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true }));  // additive: face order doesn't matter, one draw not two
    m.geometry.translate(0, h * size / 2, 0); m.position.set(dx * size, 0, dz * size); m.userData.billboard = true; flame.add(m); }
  if (size > 1.5) for (let k = 0; k < 9; k++) {  // glowing embers among the logs, not a pale disc
    const a = k * 2.4, r = 0.12 + (k % 3) * 0.09, cg = new THREE.DodecahedronGeometry(0.03 + (k % 3) * 0.012, 0), cp = cg.attributes.position;
    for (let q = 0; q < cp.count; q++) cp.setXYZ(q, cp.getX(q) * (1 + 0.35 * Math.sin(q * 7.1 + k)), cp.getY(q) * 0.5, cp.getZ(q) * (1 + 0.3 * Math.cos(q * 5.3 + k)));  // a broken, flattened lump of coal
    cg.computeVertexNormals(); const e = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: 0x120804, roughness: 0.9, emissive: 0xd8460e, emissiveIntensity: 0.9 + (k % 3) * 0.3 }));
    e.rotation.set(0.2 * (k % 2), k * 1.7, 0.15 * (k % 3));
    e.position.set(Math.cos(a) * r * size * 0.5, 0.012 - flame.position.y, Math.sin(a) * r * size * 0.5);  // y: resting on the ash bed
    e.userData.ember = 0.6 + k * 0.7; flame.add(e); }
  const L = new THREE.PointLight(0xff9447, power, 0, 2); L.position.set(x, y + 0.3 * size, z); scene.add(L);  // above the flame, so the ground under a fire isn't a hot disc
  return { L, flame, power, seed: Math.random() * 10 };
}

export function run({ D, S, save, collect, caption, tip = caption, lookTip = () => "" }, ROOM) {
  // part-name labels (user 2026-12-06): the first time a named part of the building comes into view, its name pops up; it fades after the next key or click.
  // A label held "after" a goal (the stage puzzle names theatron, orchestra, skene) waits until that goal is done, so it never gives the answer away.
  S.labels ||= [];
  const labelEl = Object.assign(document.createElement("div"), { id: "partLabel", className: "partlabel" }); labelEl.setAttribute("role", "status"); labelEl.setAttribute("aria-live", "polite"); labelEl.hidden = true; document.body.append(labelEl);
  let labelUntil = 0, labelArmed = false;
  const hideLabel = () => { if (labelEl.hidden) return; labelEl.classList.add("fade"); setTimeout(() => { labelEl.hidden = true; labelEl.classList.remove("fade"); }, S.set.reduce ? 0 : 600); };
  addEventListener("keydown", () => { if (labelArmed && performance.now() > labelUntil) { labelArmed = false; hideLabel(); } }, true);
  addEventListener("pointerdown", () => { if (labelArmed && performance.now() > labelUntil) { labelArmed = false; hideLabel(); } }, true);
  const clearTip = () => { const tipEl = document.getElementById("tip"); if (labelEl.hidden) labelEl.style.top = ""; if (labelEl.hidden || !tipEl || tipEl.hidden) return;  // an open tip keeps its place: the label moves below it and stays there until it fades
    const a = labelEl.getBoundingClientRect(), b = tipEl.getBoundingClientRect(); if (a.left < b.right + 8 && a.right > b.left - 8 && a.top < b.bottom + 8 && a.bottom > b.top - 8) labelEl.style.top = b.bottom + 12 + "px"; };
  const labelTick = now => { clearTip(); if (!ROOM.labels || !labelEl.hidden) { if (labelArmed && now > labelUntil + 9000) { labelArmed = false; hideLabel(); } return; }
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    for (const L of ROOM.labels) { if (S.labels.includes(L.name) || (L.after === "stage" && !S.stageDone)) continue;
      const dx = L.at[0] - player.x, dz = L.at[2] - player.z, d = Math.hypot(dx, dz);
      if (L.off?.(player.x, player.z)) continue; if (L.on ? L.on(player.x, player.z) : d < L.r && (d < 1.5 || (dx * fx + dz * fz) / d > 0.8)) { S.labels.push(L.name); save(); labelEl.textContent = (window.PART_NAMES || {})[L.name] || L.name; if (window.PART_LANG?.[L.name]) labelEl.lang = window.PART_LANG[L.name]; else labelEl.removeAttribute("lang"); labelEl.hidden = false; clearTip(); labelUntil = now + 1200; labelArmed = true; break; } } };
  const host = document.getElementById("stage");
  const renderer = new THREE.WebGLRenderer({ antialias: S.set.quality === "high", powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
  ktxInit(renderer);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const cv = renderer.domElement;
  cv.tabIndex = 0; cv.setAttribute("role", "application");
  cv.setAttribute("aria-label", `${ROOM.label}. Las flechas giran y caminan. R y F, o Page Up y Page Down (Re Pág y Av Pág), miran hacia arriba y hacia abajo; V o Home (Inicio) nivela la vista. C o Shift+C (Mayús+C) te arrodilla para ver debajo de las cosas. W A S D también te mueven. E examina lo que ilumina el farol, y abre o cierra la puerta o la tapa que tienes delante. El botón Lista de búsqueda da los mismos lugares en forma de lista.`);
  host.append(cv);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x040507);
  scene.fog = new THREE.FogExp2(0x040507, 0.045);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 80);
  const player = { pitch: -0.08, y: 1.6, ...ROOM.player };
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has("debug")) window.__glDebug = { player, scene, camera, nearest };  // QA on this PC only: lets tests place the player; never on the published site

  /* ---- light: low ambient, cool moon, the lantern; the room adds its own flames ---- */
  const hemi = new THREE.HemisphereLight(0x33405c, 0x140d08, 0.12); scene.add(hemi);
  const moon = new THREE.DirectionalLight(0x8aa2d6, 0.18); moon.position.set(-8, 14, 6); scene.add(moon);
  const lantern = new THREE.SpotLight(0xffd8a0, 70, 26, 0.42, 0.95, 1.6);  // soft pool edge: a hard edge swept across a dark column flashed over 3/s (Rome garden flash test 2026-12-17)
  lantern.shadow.mapSize.set(1024, 1024); lantern.shadow.bias = -0.0005;
  { const up = lantern.shadow.updateMatrices; lantern.shadow.updateMatrices = function (l) { const d = l.distance; l.distance = 10; up.call(this, l); l.distance = d; }; }  // shadows only within the beam's useful 10 m, so the shadow pass skips the far scene (the light still reaches 26 m)
  camera.add(lantern); lantern.position.set(0.25, -0.2, 0); lantern.target.position.set(0, 0, -1); camera.add(lantern.target);
  scene.add(camera);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48), mat(ROOM.groundColor ?? 0x2a2620, 1)); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  if (ROOM.groundMap) {  // ROOM.groundMap = [colour, normal] small CC0 tiles, one tile per 2 m (no bare flat-colour ground: user rule on untextured placeholders)
    const tl = texLoader, tile = (u, srgb) => { const t = tl.load(u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(40, 40); t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    ground.material = new THREE.MeshStandardMaterial({ map: tile(ROOM.groundMap[0], true), normalMap: ROOM.groundMap[1] && tile(ROOM.groundMap[1]), color: ROOM.groundTint ?? 0x8a7a66, roughness: 1 }); }

  /* ---- the room's set (primitives; High swaps them for the Blender set) ---- */
  curPage = ROOM.page ?? "papyrus";
  const R = ROOM.build(scene);
  // Low: no plain-colour stand-ins (user rule on untextured placeholders). ROOM.lowMaps = {key: [colour, normal]} (512 px CC0 copies),
  // ROOM.lowPick(color, mesh) -> key or null. UVs are re-projected at world scale (one tile per 1.5 m) so nothing stretches.
  if (ROOM.lowMaps) { const tl = texLoader, cache = {}, tex = (u, srgb) => cache[u] ??= (t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; })(tl.load(u)), mats = new Map();
    const list = []; R.prim.forEach(o => o.traverse(m => { if (m.isMesh && m.material?.isMeshStandardMaterial && !m.material.map) list.push(m); }));
    for (const m of list) { const k = ROOM.lowPick(m.material.color, m); if (!k || !ROOM.lowMaps[k]) continue;
      let nm = mats.get(m.material); if (!nm) { nm = m.material.clone(); nm.map = tex(ROOM.lowMaps[k][0], true); nm.normalMap = tex(ROOM.lowMaps[k][1]); nm.color.multiplyScalar(1.8); mats.set(m.material, nm); } m.material = nm;
      const g = m.geometry = m.geometry.clone(), p = g.attributes.position, n = g.attributes.normal, s = m.scale; if (!n) continue; const uv = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) { const x = p.getX(i) * s.x, y = p.getY(i) * s.y, z = p.getZ(i) * s.z, ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
        const [u, v] = ax >= ay && ax >= az ? [z, y] : ay >= az ? [x, z] : [x, y]; uv[i * 2] = u / 1.5; uv[i * 2 + 1] = v / 1.5; }
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); } }
  // Low runs on Chromebooks: merge the static stand-ins that share a material into one mesh each (one draw call instead of dozens).
  // Only plain top-level scenery meshes: nothing a door, cover or the scene animates or names, nothing transparent.
  { const keep = new Set(); (R.doors || []).forEach(d => d.lo && d.lo.traverse(o => keep.add(o))); (R.covers || []).forEach(c => Object.values(c).forEach(v => v?.isObject3D && v.traverse(o => keep.add(o))));
    const groups = new Map(), sig = g => Object.keys(g.attributes).sort().join() + (g.index ? "i" : "n");
    for (const o of R.prim) { if (!o.isMesh || o.children.length || keep.has(o) || o.name || Object.keys(o.userData).length || o.material.transparent || Array.isArray(o.material) || o.parent !== scene) continue;
      const k = o.material.uuid + "|" + sig(o.geometry) + "|" + o.castShadow; (groups.get(k) ?? groups.set(k, []).get(k)).push(o); }
    for (const list of groups.values()) { if (list.length < 2) continue;
      const geo = mergeGeometries(list.map(o => { o.updateMatrix(); return o.geometry.clone().applyMatrix4(o.matrix); })); if (!geo) continue;
      const m = new THREE.Mesh(geo, list[0].material); m.castShadow = list[0].castShadow; m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m);
      list.forEach(o => { scene.remove(o); R.prim.splice(R.prim.indexOf(o), 1); }); R.prim.push(m); } }
  joinGroups(scene);
  // R: {prim, zp, torches, floor(x,z), blocked(x,z,openDoors), onSet(lib, objs, setRoot), doors?, covers?}
  /* ---- doors: R.doors = [{id, pivot (Group at the hinge), lo (its Low leaf), lib ("Prop_Door*" in the set), swing (open angle), gap: [x, z, halfWidth]}] ----
     lids use the same list: {id, pivot, swing, axis: "x", lid: "the chest", zone} (no gap); pieces in that zone can't be seen or examined while it is shut */
  const doors = R.doors ?? [], openDoors = new Set(Object.keys(S.doors ?? {}).filter(k => S.doors[k]));
  doors.forEach(d => { d.pivot.rotation[d.axis ?? "y"] = openDoors.has(d.id) ? d.swing : 0; d.pivot.traverse(o => { if (o.isMesh) o.userData.door = d.id; }); });
  // a rise of more than 0.45 m in one stride (a wall top, a high ledge) is a wall, not a step; going down is always allowed
  const blocked = (x, z) => R.blocked(x, z, openDoors, kneeling) || R.floor(x, z) - R.floor(player.x, player.z) > 0.46;  // a 0.45 m seat row plus rounding (1.35 - 0.9 is a hair over 0.45, which blocked row 3)
  function toggleDoor(d) {
    const open = openDoors.has(d.id), [gx, gz, hw] = d.gap ?? [];
    if (open && d.gap && Math.abs(player.x - gx) < hw + 0.25 && Math.abs(player.z - gz) < 0.6) return caption("Primero sal del umbral y luego cierra la puerta.");
    open ? openDoors.delete(d.id) : openDoors.add(d.id); S.doors = Object.fromEntries([...openDoors].map(k => [k, true])); save();
    caption(d.lid ? (open ? `[La tapa se cierra de golpe] Cierras ${d.lid}.` : `[La tapa cruje] Abres ${d.lid}.`) : open ? "[Golpe sordo] La puerta se cierra." : "[La puerta cruje] La puerta se abre.");
    sync();
  }
  const doorRay = new THREE.Raycaster();
  function doorAt(v, body) {  // the door under the crosshair or pointer, within reach; body: a container's own sides count too (asked for only when no piece is targeted, so pieces come first)
    if (!doors.length) return null; doorRay.setFromCamera(v, camera); doorRay.far = 2.6; doorRay.camera = camera;
    const hit = doorRay.intersectObjects(doors.map(d => d.pivot), true)[0]; if (hit) return doors.find(d => d.id === hit.object.userData.door);
    if (body) for (const d of doors) { if (!d.lid || d.pivot.parent === scene) continue;  // a 15 cm margin: from a step away the crosshair passes just over a low box
      const b = new THREE.Box3().setFromObject(d.pivot.parent).expandByScalar(0.15), p = doorRay.ray.intersectBox(b, new THREE.Vector3()); if (p && p.distanceTo(camera.position) < doorRay.far) return d; }
    return null;
  }
  /* ---- covers: R.covers = [{zone, drape, folded}]: once the piece in that place is found, the drape lifts and the folded cloth lies beside the spot ---- */
  const covers = (R.covers ?? []).map(c => ({ ...c, frag: D.frags.find(f => f.zone === c.zone)?.id, t: -1 }));
  covers.forEach(c => { c.folded.visible = false; c.home = c.drape.position.clone(); });
  if (window.__glDebug) Object.assign(window.__glDebug, { covers, doors, openDoors });  // QA only

  /* ---- a beam of moonlight with dust in it (additive cone, soft gradient) ---- */
  const [bx, bz] = ROOM.beam;
  const beam = new THREE.Mesh(new THREE.ConeGeometry(1.8, 14, 32, 1, true), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true,
    // feathered: the cone's silhouette fades to zero (no rim) and the shaft fades out close to the camera, so it reads as light, never as a wedge
    vertexShader: "varying float vY, vD; varying vec3 vN, vV; void main(){ vY = uv.y; vec4 mv = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vD = -mv.z; gl_Position = projectionMatrix * mv; }",
    fragmentShader: "const float BG = " + (ROOM.beamGain ?? 1).toFixed(3) + "; varying float vY, vD; varying vec3 vN, vV; void main(){ float f = pow(abs(dot(vN, vV)), 3.) * smoothstep(2., 9., vD); gl_FragColor = vec4(vec3(.55,.65,.9) * .022 * BG * f * (1. - vY) * (1. - vY), 1.); }" }));
  beam.position.set(bx, 7, bz); scene.add(beam);
  const dustN = S.set.quality === "high" ? 700 : 220, dp = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) { dp[i * 3] = bx + (Math.random() - .5) * 3.2; dp[i * 3 + 1] = Math.random() * 7; dp[i * 3 + 2] = bz + (Math.random() - .5) * 3.2; }
  const dustG = new THREE.BufferGeometry(); dustG.setAttribute("position", new THREE.BufferAttribute(dp, 3));
  const mote = document.createElement("canvas"); mote.width = mote.height = 32;  // soft round mote, not a hard square
  { const g = mote.getContext("2d"), r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.4, "rgba(255,255,255,.35)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 32, 32); }
  const dustM = new THREE.PointsMaterial({ color: 0xcfd8ff, size: 0.02, map: new THREE.CanvasTexture(mote), transparent: true, opacity: .5, depthWrite: false, blending: THREE.AdditiveBlending });
  dustM.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace("#include <fog_vertex>", "#include <fog_vertex>\n  gl_PointSize *= smoothstep(1.0, 2.0, -mvPosition.z);"); };  // motes vanish within ~1.5 m of the camera
  const dust = new THREE.Points(dustG, dustM);
  scene.add(dust);

  /* ---- the evidence: one object per fragment, placed by zone ---- */
  const counts = {}, objs = [], byFrag = {};
  for (const f of D.frags) {
    const zp = R.zp[f.zone]; if (!zp) throw new Error("no position for place " + f.zone);
    // R.spots[zone][k] = [x,y,z] on the real surface; without one, ring the zone point instead of a straight line
    const k = counts[f.zone] = (counts[f.zone] ?? -1) + 1, sp = R.spots?.[f.zone]?.[k], a = k * 2.4;
    const [x, y, z] = sp ?? (k ? [zp[0] + Math.cos(a) * 0.5, zp[1], zp[2] + Math.sin(a) * 0.5] : zp);
    const own = ROOM.shapes?.[f.card] ?? D.props[f.card]?.shape;
    // every piece is a torn scrap of a page (ROOM.page; ROOM.pageFor[card] overrides, e.g. notebook paper for cultures with no writing)
    const shape = f.n === 1 && own ? own : "scrap", pg = ROOM.pageFor?.[f.card] ?? ROOM.page, m = typeof pg === "function" ? pg(f.id) : makeScrap(pg, f.id);  // a room may build its own kind of scrap (Rome: palm leaf)
    if (shape !== "scrap") { const o = typeof shape === "function" ? shape(THREE) : makeProp(shape, D.props[f.card]?.color); o.position.set(-0.5, 0, 0.15); o.userData.cardProp = true; m.add(o); }  // settle() moves it clear of walls and onto the surface under it
    m.position.set(x, y, z); m.rotation.y = (k * 1.7) % 6.28;
    m.traverse(o => { if (o.isMesh) { o.castShadow = !o.userData.noCast; o.userData.frag = f.id; } });
    m.children.forEach(c => { if (!c.userData.cardProp) c.traverse(o => o.castShadow = false); }); m.children.forEach(c => { if (c.userData.cardProp) mergeProp(c); });  // a flat scrap's own contact shadow is enough: skip it in the shadow pass (card objects keep theirs)
    m.userData = { frag: f.id, zone: f.zone, hidden: !!f.hidden, revealed: false, shape, own: shape === "scrap" ? null : m.children.at(-1) };  // own: the card's object beside the scrap
    if (f.hidden) m.scale.multiplyScalar(0.8);
    scene.add(m); objs.push(m); byFrag[f.id] = m;
  }
  // every scrap's soft contact shadow in one instanced draw; the pieces keep their own (hidden) planes for the turntable
  const blobs = objs.map(m => [m, m.children.find(c => c.userData.noCast)]).filter(([, s]) => s), blobMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), blobs[0][1].material, blobs.length);
  blobMesh.renderOrder = -1; blobMesh.frustumCulled = false; blobMesh.raycast = () => {}; scene.add(blobMesh); blobs.forEach(([, s]) => s.visible = false);
  function placeBlobs() { const M = new THREE.Matrix4(), K = new THREE.Matrix4(); let n = 0;
    for (const [m, s] of blobs) { if (!m.visible) continue; m.updateMatrixWorld(true); const g = s.geometry.parameters; blobMesh.setMatrixAt(n++, M.multiplyMatrices(s.matrixWorld, K.makeScale(g.width, g.height, 1))); }
    blobMesh.count = n; blobMesh.instanceMatrix.needsUpdate = true; }
  const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex(), color: 0xffe2a8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glint.scale.set(0.7, 0.7, 1); glint.visible = false; scene.add(glint);

  /* ---- High: the room's Blender set (CC0 Poly Haven textures, meshopt + WebP); Low never downloads it ---- */
  let setRoot = null, setLoading = false;
  const glReady = () => { if (!window.__glReady) { window.__glReady = true; dispatchEvent(new Event("gl-ready")); } };  // the page enables Begin on this
  function loadSet() {
    if (setLoading || !ROOM.set) return; setLoading = true;
    const v = window.ASSET_V?.[ROOM.set] ? "?v=" + window.ASSET_V[ROOM.set] : "", gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const load = (u, ok, prog, err) => !KTX ? gl.load(u, ok, prog, err) : ktxGate.then(() => gl.setKTX2Loader(ktx2).load(u.replace(/\.glb(\?|$)/, ".ktx2.glb$1"), ok, prog, () => gl.load(u, ok, prog, err)));  // the KTX2 twin first, the original set as fallback
    load(assetURL(ROOM.set) + v, g => {  // content-hash version from the build
      const lib = {};
      g.scene.traverse(o => { if (o.isMesh) { o.receiveShadow = true; o.geometry.computeBoundingSphere(); o.castShadow = o.geometry.boundingSphere.radius * Math.max(...o.getWorldScale(new THREE.Vector3()).toArray()) > 0.06 && !/^(Ground|Path|Floor|Orchestra)/i.test(o.name); } });  // ground, floors, path slabs and pebbles cast no visible shadow: skip them in the shadow pass
      // library props are top-level Prop_* nodes only; a nested Prop_* name (the exporter can name a child after its mesh) would tear a part out of its prop
      g.scene.children.forEach(o => { if (o.name.startsWith("Prop_")) { lib[o.name] = o; o.traverse(k => { if (k !== o && k.name.startsWith("Prop_")) console.error("set: nested Prop_ node", k.name, "under", o.name); }); } });
      Object.values(lib).forEach(o => o.removeFromParent());
      setRoot = g.scene; scene.add(setRoot);
      R.onSet?.(lib, objs, setRoot, D);
      // merge the set's static meshes by material within 6 m cells: far fewer draw calls, and each cell still culls on its own
      { const cells = new Map(), v = new THREE.Vector3(); setRoot.updateMatrixWorld(true);
        const T = t => t ? (t.source?.uuid ?? t.uuid) + t.repeat.toArray() + t.offset.toArray() + t.rotation + t.wrapS : "-";  // materials that look identical (same textures and values) share one merge
        const matSig = m => [m.type, T(m.map), T(m.normalMap), T(m.roughnessMap), T(m.aoMap), T(m.emissiveMap), T(m.bumpMap), m.color?.getHex(), m.emissive?.getHex(), m.roughness, m.metalness, m.vertexColors, m.side, m.alphaTest, m.normalScale?.toArray(), m.bumpScale, m.emissiveIntensity, m.envMapIntensity].join("~");
        setRoot.traverse(o => { if (!o.isMesh || !o.visible || o.isSkinnedMesh || o.children.length || Array.isArray(o.material) || o.material.transparent || o.userData.door || o.userData.frag || Object.keys(o.userData).some(k => k !== "name")) return;
          for (let p = o.parent; p && p !== setRoot; p = p.parent) if (!p.visible) return;
          o.getWorldPosition(v); const g = o.geometry, k = [matSig(o.material), Math.floor(v.x / 6), Math.floor(v.z / 6), o.castShadow, Object.keys(g.attributes).sort().join(), !!g.index].join("|");
          (cells.get(k) ?? cells.set(k, []).get(k)).push(o); });
        for (const list of cells.values()) { if (list.length < 2) continue;
          const geo = mergeGeometries(list.map(o => { const c = o.geometry.clone(); for (const n in c.attributes) { const at = c.attributes[n]; if (!at.isInterleavedBufferAttribute && at.array instanceof Float32Array) continue; const sz = at.itemSize, arr = new Float32Array(at.count * sz), get = ["getX", "getY", "getZ", "getW"];
            for (let i = 0; i < at.count; i++) for (let j = 0; j < sz; j++) arr[i * sz + j] = at[get[j]](i); c.setAttribute(n, new THREE.BufferAttribute(arr, sz)); } /* meshopt data is interleaved and quantized; merging and transforming need plain floats */ return c.applyMatrix4(o.matrixWorld); })); if (!geo) continue;
          const m = new THREE.Mesh(geo, list[0].material); m.castShadow = list[0].castShadow; m.receiveShadow = true; m.matrixAutoUpdate = false; m.matrix.copy(setRoot.matrixWorld).invert(); m.matrixWorldNeedsUpdate = true; setRoot.add(m);
          list.forEach(o => { o.removeFromParent(); o.geometry.dispose(); }); } }  // free the merged sources' GPU buffers
      for (const d of doors) if (lib[d.lib]) { const c = lib[d.lib].clone(); c.position.sub(d.pivot.position); c.traverse(o => { if (o.isMesh) o.userData.door = d.id; }); d.hi = c; d.pivot.add(c); }
      joinGroups(setRoot); quality(); Promise.resolve(renderer.compileAsync?.(scene, camera)).catch(() => {}).then(() => { growTrees(Infinity); renderer.render(scene, camera); glReady(); });  // the lamp probe's triangle trees for the set too, so none are built mid-play  // build the set's shaders and upload its textures now, behind "Preparing the theatre…", not after Begin
    }, undefined, err => { console.warn("set failed, keeping primitives", err); glReady(); });
  }

  // every piece rests on whatever is under its spot (ground, drum top, shelf, log) in the geometry now showing, so nothing floats;
  // the ray starts just above the place's height, so a piece placed under something lands on the ground beneath it
  const downRay = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0), shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  // settling raycasts every piece against the full scenery: slow on a weak CPU (a 3-4 s freeze when auto-Low switches), so each geometry state is settled once and then replayed
  const SETTLED = new Map();
  function settle() {
    const key = (setRoot?.visible ? "set" : "prim") + "|" + [...openDoors].sort().join(), c = SETTLED.get(key);
    if (c) { for (const [m, y, p, px, py, pz, ry, vis] of c) { m.position.y = y; if (p) { p.position.set(px, py, pz); p.rotation.y = ry; p.visible = vis; } } scene.updateMatrixWorld(true); return; }
    settleNow();
    SETTLED.set(key, objs.map(m => { const p = m.children.find(k => k.userData.cardProp); return [m, m.position.y, p, p?.position.x, p?.position.y, p?.position.z, p?.rotation.y, p?.visible]; }));
  }
  function settleNow() {
    scene.updateMatrixWorld(true); const own = new Set(); objs.forEach(m => m.traverse(o => own.add(o)));
    const boxOf = new Map(), V3 = new THREE.Vector3();
    const all = []; scene.traverse(o => { if (o.isMesh && shown(o)) all.push(o); });  // other pieces' objects and covers count for overlap
    const floors = []; scene.traverse(o => { if (o.isMesh && !own.has(o) && shown(o)) floors.push(o); });  // meshes only: sprites (dust, glints) are never a floor
    for (const m of objs) {
      const y0 = m.userData.y0 ??= m.position.y;
      let top = null; downRay.far = 3; downRay.camera = camera;  // rest on the highest point under the scrap's footprint, so no edge sinks into a stone
      for (const [dx, dz] of [[0, 0], [0.13, 0], [-0.13, 0], [0, 0.1], [0, -0.1], [0.09, 0.07], [-0.09, 0.07], [0.09, -0.07], [-0.09, -0.07]]) { const up = m.userData.hidden ? 0.05 : 0.15;  // open pieces start higher, so a zone height set a little low lands on the stone's top, not inside it; hidden ones stay low to keep under the thing hiding them
        downRay.set(new THREE.Vector3(m.position.x + dx, y0 + up, m.position.z + dz), DOWN);
        const hit = downRay.intersectObjects(floors, false)[0]; if (hit && (top === null || hit.point.y > top)) top = hit.point.y; }
      m.position.y = top ?? 0;
      // the card's object beside the scrap: pick the first spot (nearest the default side) with open space to it, then stand it on the surface there (user: "stuck in the stone")
      const p = m.children.find(c => c.userData.cardProp); if (!p) continue;
      p.position.y = 0; m.updateMatrixWorld(true); const pb = new THREE.Box3().setFromObject(p), pr = Math.max(pb.max.x - pb.min.x, pb.max.z - pb.min.z) / 2;
      const base = Math.atan2(0.15, -0.5) - m.rotation.y;  // world angle of the default offset (local (-0.5, 0.15))
      const from = new THREE.Vector3(m.position.x, m.position.y + 0.025, m.position.z);  // low enough to meet a clay lamp on the floor
      let best = null;
      { const at = ROOM.propAt?.[m.userData.frag]; if (at) { downRay.set(new THREE.Vector3(at[0], m.position.y + 0.6, at[1]), DOWN); downRay.far = 2; const fh = downRay.intersectObjects(floors, false)[0]; best = [at[0], at[1], fh ? fh.point.y : 0]; p.rotation.y = at[2] - m.rotation.y; } }  // a fixed spot set by the room, the same on High and Low (auditor 2026-12-13)
      const near = all.filter(o => !m.getObjectById(o.id)).filter(o => { const b = boxOf.get(o) ?? boxOf.set(o, new THREE.Box3().setFromObject(o)).get(o), s = b.getSize(V3); return s.x < 2.5 && s.z < 2.5 && b.distanceToPoint(m.position) < 1.6; });
      for (const d of best ? [] : [0.5, 0.4, 0.32, 0.65, 0.8, 1.0, 1.25]) { for (let i = 0; i < 12 && !best; i++) { const a = base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 6, dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
          let ok = true; for (const off of [-pr * 0.8, 0, pr * 0.8]) for (const hy of [0, 0.06, 0.18]) { const side = new THREE.Vector3(-dir.z * off, hy, dir.x * off); const h = new THREE.Raycaster(from.clone().add(side), dir, 0, d + pr + 0.03).intersectObjects(floors, false)[0]; if (h) { ok = false; break; } }
          const cx = m.position.x + dir.x * d, cz = m.position.z + dir.z * d;
          if (ok && objs.some(o => o !== m && Math.hypot(o.position.x - cx, o.position.z - cz) < pr + 0.15)) ok = false;  // never stand it on another piece
          // the surface under its footprint (centre and four edge points) must be level, so no foot sinks into stone or hangs over an edge
          let lo = Infinity, hi = -Infinity; downRay.far = 2;
          if (ok) for (const [ox, oz] of [[0, 0], [pr * 0.7, 0], [-pr * 0.7, 0], [0, pr * 0.7], [0, -pr * 0.7]]) { downRay.set(new THREE.Vector3(cx + ox, m.position.y + 0.6, cz + oz), DOWN); const fh = downRay.intersectObjects(floors, false)[0]; const y = fh ? fh.point.y : -9; lo = Math.min(lo, y); hi = Math.max(hi, y); }
          if (ok && hi - lo < 0.04) {  // last test: its box, standing there, overlaps no other small object (a stone, a vessel, a lamp)
            p.position.copy(m.worldToLocal(new THREE.Vector3(cx, m.position.y, cz))); p.position.y = 0; m.updateMatrixWorld(true);
            const q = new THREE.Box3().setFromObject(p); q.translate(new THREE.Vector3(0, hi - q.min.y, 0)); q.expandByScalar(-0.008);
            for (const o of near) { const ob = boxOf.get(o); if (ob.max.y > hi + 0.012 && ob.intersectsBox(q)) { ok = false; break; } }
            if (ok) best = [cx, cz, hi]; } } if (best) break; }
      if (!best) { p.visible = false; continue; }  // no room for it here: the scrap alone carries the card
      p.visible = true; p.position.copy(m.worldToLocal(new THREE.Vector3(best[0], m.position.y, best[1]))); p.position.y = 0;
      m.updateMatrixWorld(true); { const b = new THREE.Box3().setFromObject(p); p.position.y += best[2] - b.min.y; }
    }
  }
  /* ---- post-processing (High only) ---- */
  let composer = null;
  function quality() {
    const hi = S.set.quality === "high";
    renderer.setPixelRatio(hi ? Math.min(devicePixelRatio, 1.75) : 1);
    renderer.shadowMap.enabled = hi; lantern.castShadow = hi;
    scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
    if (hi) loadSet(); if (!hi || !ROOM.set) requestAnimationFrame(glReady);  // Low never downloads the set
    const useSet = !!(hi && setRoot); R.prim.forEach(o => o.visible = !useSet); if (setRoot) setRoot.visible = useSet;
    doors.forEach(d => { if (d.hi) { d.hi.visible = useSet; d.lo.visible = !useSet; } });
    objs.forEach(o => { if (o.userData.hi) { o.userData.hi.visible = useSet; o.userData.lo.forEach(c => c.visible = !useSet); } });
    settle(); placeBlobs();
    if (hi && !composer) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.6, 0.82));
      const vig = new ShaderPass(VignetteShader); vig.uniforms.offset.value = 0.95; vig.uniforms.darkness.value = 1.0;  // darkness 1 fades to black, above 1 goes grey
      composer.addPass(vig);
      composer.addPass(new OutputPass());
    }
    resize();
  }
  function resize() {
    const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    composer && composer.setSize(w, h);
  }
  addEventListener("resize", resize);

  /* ---- controls: drag or arrows to look, WASD to move, click or E to examine ---- */
  const keys = new Set(); let drag = null, moved = 0;
  cv.addEventListener("keydown", e => {
    if (!window.__glReady && e.key !== "Tab") { e.preventDefault(); return; }  // no play while the theatre is still being prepared
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "q", "pageup", "pagedown"].includes(k)) { keys.add(k); e.preventDefault(); }
    const single = keysOn();  // R F C V follow the single-key shortcuts setting (WCAG 2.1.4); Page Up/Down, Home and Shift+C always work
    if (single && (k === "r" || k === "f")) { keys.add(k); e.preventDefault(); }
    if (k === "home" || (single && k === "v")) { e.preventDefault(); player.pitch = -0.08; }
    if ((single || e.shiftKey) && k === "c" && !e.repeat) { e.preventDefault(); kneel(!kneeling); }
    if (k === "e" || k === "enter") { e.preventDefault(); examine(center()); }
  });
  cv.addEventListener("keyup", e => keys.delete(e.key.toLowerCase()));
  const keysOn = () => { try { return JSON.parse(localStorage.getItem("stageWorldTimeline.v1.prefs") || "{}").keys !== false; } catch (_) { return true; } };
  // kneel: eye at 0.7 m to see under benches and ledges; a room can let only kneeling players into a low place, so standing up is checked first. kneel() is the only way in or out of kneeling (cards, pause, quality and mode leave it alone; a reload starts at the entrance)
  let kneeling = false; const kneelTag = document.createElement("div");
  kneelTag.setAttribute("aria-hidden", "true"); kneelTag.textContent = "De rodillas (C para levantarte)"; kneelTag.hidden = true;
  kneelTag.style.cssText = "position:fixed;right:18px;top:96px;z-index:5;background:#000000cc;border:1px solid #f2b45a;border-radius:6px;padding:4px 10px;font-size:15px";
  document.body.append(kneelTag);
  function kneel(on) { if (!on && R.blocked(player.x, player.z, openDoors, false) && !R.blocked(player.x, player.z, openDoors, true)) return caption("El techo es demasiado bajo para ponerte de pie. Sal primero.");
    kneeling = on; kneelTag.hidden = !on; caption(on ? "De rodillas. Ahora puedes ver debajo de las cosas. Pulsa C para levantarte." : "De pie."); }
  const ARROWS = ["arrowup", "arrowdown", "arrowleft", "arrowright"];
  addEventListener("keydown", e => {
    const k = e.key.toLowerCase(); if (!ARROWS.includes(k) || e.target === cv || paused) return;
    if (document.querySelector("dialog[open]") || e.target.matches("input,select,textarea,[role=region]") ||  /* a focused scrolling panel keeps its arrow keys */ !document.body.classList.contains("mode-3d")) return;
    keys.add(k); e.preventDefault();
  });
  addEventListener("keyup", e => keys.delete(e.key.toLowerCase()));
  cv.addEventListener("blur", () => keys.clear());
  cv.addEventListener("pointerdown", e => { if (!window.__glReady) return; drag = { x: e.clientX, y: e.clientY }; moved = 0; cv.setPointerCapture(e.pointerId); cv.focus(); });
  cv.addEventListener("pointermove", e => {
    pointer.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); usePointer = true;
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; moved += Math.abs(dx) + Math.abs(dy);
    player.yaw -= dx * 0.004; player.pitch = clamp(player.pitch - dy * 0.004, -1.1, 0.9); drag = { x: e.clientX, y: e.clientY };
  });
  cv.addEventListener("pointerup", () => { if (drag && moved < 6) examine(at(pointer), pointer.clone()); drag = null; });

  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2(); let usePointer = false;
  // centre ray first; else the nearest revealed piece within 3.2 m ahead (so floor pieces work without looking down)
  const center = () => at(new THREE.Vector2(0, 0)) || nearAhead();
  function nearAhead() {
    let best = null, bd = 3.2;
    for (const o of objs) if (o.visible && o.userData.revealed) { const d = o.position.distanceTo(camera.position); if (d < bd && ahead(o) && seen(o)) { bd = d; best = o; } }
    return best && best.userData.frag;
  }
  function at(v) {
    ray.setFromCamera(v, camera); ray.far = 7;
    const hit = ray.intersectObjects(objs.filter(o => o.visible && o.userData.revealed), true)[0];
    return hit && clear(hit.point, hit.distance) && hit.object.userData.frag;
  }
  // auditor 2026-12-13: a piece is taken only along a clear line of sight; the first solid (opaque) surface nearer than it blocks the take
  const sP = new THREE.Vector3(), sD = new THREE.Vector3(), sRay = new THREE.Raycaster(), pieceSet = new Set(objs);
  covers.forEach(c => c.drape.traverse(o => pieceSet.add(o)));  // a piece hidden under a cloth is taken through the cloth, which then lifts
  const isPiece = o => { for (; o; o = o.parent) if (pieceSet.has(o)) return true; return false; };
  // the middle of the scrap must be in clear view: a corner glimpsed past a door jamb is not enough (tester 2026-12-13)
  const sBox = new THREE.Box3(), seen = o => { const b = o.userData.sightBox ??= sBox.setFromObject(o.children.find(c => c.userData.scrapTop) || o).clone();
    sP.set((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2); return clear(sP, sP.distanceTo(camera.position)); };
  function clear(p, d) {
    sRay.set(camera.position, sD.subVectors(p, camera.position).normalize()); sRay.far = d - 0.12; sRay.camera = camera;  // sprites (flames) need the camera to raycast
    for (const h of sRay.intersectObjects(scene.children, true)) { const m = [].concat(h.object.material)[0];
      if (!h.object.isMesh || !h.object.visible || h.object.isInstancedMesh || m.transparent || m.isShaderMaterial || isPiece(h.object)) continue; return false; }
    return true;
  }
  function examine(fid, v = new THREE.Vector2(0, 0)) {
    let d = doorAt(v, !fid);
    if (!d && fid && !at(v)) { const L = doorAt(v, true); if (L?.lid && openDoors.has(L.id) && !objs.some(o => o.visible && o.userData.zone === L.zone)) d = L; }  // an open, emptied lid in the crosshair closes, even with a revealed piece nearby (intro: "opens or closes a door or lid you face")
    if (d && !at(v)) return toggleDoor(d);  // a door or lid in the crosshair beats a piece that is only nearby
    if (!fid) return caption("Todavía no hay nada ahí. Pasa el farol por la oscuridad.");
    keys.clear(); collect(fid, cv);
  }

  /* ---- reveal: the lantern cone finds things; hidden ones only up close ---- */
  var fwd = new THREE.Vector3(), tmp = new THREE.Vector3(), cosCone = Math.cos(0.42 * 0.95);
  // the cone is tested on the horizontal bearing only, so pieces on the floor or a high shelf reveal at the default pitch
  function ahead(o) {
    camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
    tmp.copy(o.position).sub(camera.position); tmp.y = 0; const h = tmp.length();
    return h < 0.6 || tmp.divideScalar(h).dot(fwd) > cosCone;
  }
  function reveal() {
    for (const o of objs) {
      if (o.userData.revealed || !o.visible) continue;
      const d = o.position.distanceTo(camera.position);
      if (d < (o.userData.hidden ? 3.2 : 11) && ahead(o)) {
        o.userData.revealed = true;
        if (o.userData.hidden) {
                    o.traverse(k => { if (k.isMesh && k.material.emissive && !k.userData.noLift) { k.material = k.material.clone(); k.material.emissive.copy(k.material.color); k.material.emissiveIntensity = 0.06; } });  // the faintest lift, so a found piece reads without glowing white so a small piece reads on a dark floor once found
          const place = D.zones[D.frags.find(f => f.id === o.userData.frag)?.zone] || "";
          caption(`[Campanilla suave] El farol ilumina algo escondido: ${place}. ${lookTip(place)}`.replace(" .", "."));
          if (!S.tipLook && player.pitch > -0.2) { S.tipLook = true; save(); tip("Consejo: algunos trozos se esconden debajo, detrás o dentro de las cosas. Pulsa F para mirar hacia abajo (R mira hacia arriba, V nivela la vista) o C para arrodillarte, y luego pulsa E para examinar."); }
        }
      }
    }
  }

  /* ---- examine close-up: a small turntable renderer ---- */
  let tt = null;
  function turntable(fid) {
    const c = document.getElementById("turntable");
    if (!tt) {
      const r = new THREE.WebGLRenderer({ canvas: c, antialias: true }); r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
      const sc = new THREE.Scene(); sc.background = new THREE.Color(0x0b0c10);
      sc.add(new THREE.HemisphereLight(0x6070a0, 0x201510, 0.6));
      const k = new THREE.SpotLight(0xffd8a0, 30, 10, 0.6, 0.5, 1.5); k.position.set(1.5, 2.5, 2); sc.add(k);
      const cam = new THREE.PerspectiveCamera(35, 1.3, 0.05, 20); cam.position.set(0, 0.55, 1.9); cam.lookAt(0, 0.15, 0);
      tt = { r, sc, cam, obj: null, raf: 0 };
    }
    if (tt.obj) tt.sc.remove(tt.obj);
    tt.obj = byFrag[fid].clone(); tt.obj.traverse(o => { if (o.userData.noCast) o.visible = true; }); tt.obj.position.set(0, 0, 0); tt.obj.scale.setScalar(byFrag[fid].userData.hidden ? 2 : 1.6); tt.sc.add(tt.obj);
    tt.r.setSize(c.clientWidth || 260, c.clientHeight || 200, false);
    cancelAnimationFrame(tt.raf);
    const dlg = document.getElementById("d-examine");
    const spin = () => { if (!dlg.open) return; if (!S.set.reduce) tt.obj.rotation.y += 0.01; tt.r.render(tt.sc, tt.cam); tt.raf = requestAnimationFrame(spin); };
    spin();
  }

  /* ---- hints: a glint toward the next piece ---- */
  let hinted = null;
  function hint(fid) { hinted = byFrag[fid]; hinted.userData.revealed = true; }

  /* ---- loop ---- */
  let paused = false, last = performance.now(), t = 0, playT = 0, nextCheck = 0, autoDone = false; const ft = [];
  // lantern dims as the player nears what it lights (about 3% at 0.45 m, full at 4 m+) so close walls don't wash out
  let lampBase = 70, lampK = 1, lampD = 4, lampN = 0, snug = 0, lampYaw = null, lampPitch = 0, yawWas = 0, spin = 0; const lampDir = new THREE.Vector3(), lampEye = new THREE.PerspectiveCamera(); const LAMP_OFF = [[0, 0], [.18, 0], [-.18, 0], [0, .18], [0, -.18], [0, .45], [.45, 0], [-.45, 0]];  // wide rays up and sideways catch a low roof or close wall at the beam's edge (mound passage capstone)
  function sync() {
    for (const o of objs) o.visible = !S.found.includes(o.userData.frag) && !doors.some(d => d.lid && d.zone === o.userData.zone && !openDoors.has(d.id));  // a shut lid hides what's inside
    for (const c of covers) if (c.t < 0 && S.found.includes(c.frag)) { c.t = S.set.reduce || !started ? 1 : 0; if (started) setTimeout(() => caption("[La tela cruje] Levantas la tela y la doblas a un lado." + " " + document.getElementById("captions").textContent)); }  // after the oil caption that follows at once, which used to overwrite this one
    placeBlobs();
    const lift = S.perfWon ? 1 : 0;  // house lights up after the ovation
    hemi.intensity = 0.12 + lift * 0.5; moon.intensity = 0.18 + lift * 0.4;
    lampBase = 70 * (0.35 + 0.65 * S.oil / 100);
    dust.visible = !S.set.reduce;
  }
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))  /* rAF time can trail performance.now() just after an unpause */; last = now; t += dt;
    if (paused || document.hidden) { frame.prev = undefined; return; }
    // auto-fallback: if High runs under ~25 fps after warm-up, drop to Low once
    // auto-fallback (auditor 2026-12-13): only while playing, skip 3 s of warm-up, then if High's median frame time over the last ~5 s of real play time is above 30 ms (under ~33 fps; this PC runs 60), drop to Low once
    if (started && !autoDone && S.set.quality === "high" && !document.querySelector("dialog[open]")) { /* not while the intro or another dialog is up */ const raw = now - (frame.prev ?? now); playT += Math.min(raw, 1000) / 1000; if (playT > 3 && raw > 0) { ft.push([playT, raw]); while (ft.length && ft[0][0] < playT - 5) ft.shift(); if (playT >= nextCheck && ft.length >= 8 && ft[ft.length - 1][0] - ft[0][0] > 4) { nextCheck = playT + 1; const m = ft.map(f => f[1]).sort((x, y) => x - y)[ft.length >> 1]; if (m > 30) { autoDone = true; S.set.quality = "low"; save(); quality(); const q = document.getElementById("sQual"); if (q) q.value = "low"; caption("La calidad pasó a Baja para que la sala funcione con fluidez en este dispositivo. Puedes cambiarla en Configuración."); } } } }
    frame.prev = now; if (window.__glDebug) window.__glDebug.auto = { playT, ft, autoDone, q: S.set.quality };  // QA only
    const sp = (keys.has("q") || kneeling ? 1 : 2.4) * dt, turn = 1.8 * dt;
    if (keys.has("arrowleft")) player.yaw += turn; if (keys.has("arrowright")) player.yaw -= turn;
    if (keys.has("pageup") || keys.has("r")) player.pitch = clamp(player.pitch + turn * .6, -1.1, .9); if (keys.has("pagedown") || keys.has("f")) player.pitch = clamp(player.pitch - turn * .6, -1.1, .9);
    let mx = 0, mz = 0; const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
    if (keys.has("w") || keys.has("arrowup")) { mx -= sy; mz -= cy; } if (keys.has("s") || keys.has("arrowdown")) { mx += sy; mz += cy; }
    if (keys.has("a")) { mx -= cy; mz += sy; } if (keys.has("d")) { mx += cy; mz -= sy; }
    if (mx || mz) { const n = Math.hypot(mx, mz), x = player.x + mx / n * sp, z = player.z + mz / n * sp; if (!blocked(x, z)) { player.x = x; player.z = z; } else if (mx && !blocked(x, player.z)) player.x = x; else if (mz && !blocked(player.x, z)) player.z = z; }  // slide along an obstacle instead of stopping dead, as in the Hub
    player.y += (R.floor(player.x, player.z) + (kneeling ? 0.7 : 1.6) - player.y) * Math.min(1, dt * 8);
    const bob = S.set.reduce || !(mx || mz) ? 0 : Math.sin(t * 9) * 0.025;
    camera.position.set(player.x, player.y + bob, player.z);
    camera.rotation.set(0, 0, 0); camera.rotateY(player.yaw); camera.rotateX(player.pitch);
    camera.updateMatrixWorld();
    // the held lantern follows the view with a short lag (~0.4 s), as a hand would, so quick back-and-forth turns don't sweep its pool on and off a column several times a second (flash test 2026-12-18)
    if (lampYaw === null) { lampYaw = yawWas = player.yaw; lampPitch = player.pitch; }
    if (dt > 0) spin += (Math.min(1, Math.abs(player.yaw - yawWas) / dt / 1.6) - spin) * Math.min(1, dt * 1.5); yawWas = player.yaw;  // 0 at rest, 1 after about a second of fast turning: the light burns lower then, since lit columns sliding across the screen flash too (flash test 2026-12-18)
    { const k = Math.min(1, dt * 2.5); lampYaw += (player.yaw - lampYaw) * k; lampPitch += (player.pitch - lampPitch) * k;
      const cp = Math.cos(lampPitch); lampDir.set(-Math.sin(lampYaw) * cp, Math.sin(lampPitch), -Math.cos(lampYaw) * cp).add(camera.position); lantern.target.position.copy(camera.worldToLocal(lampDir)); }
    if ((t * 4 | 0) !== ((t - dt) * 4 | 0)) { labelTick(performance.now()); growTrees(1); }  // a few checks a second is plenty
    if (++lampN % 3 === 0) { lampEye.position.copy(camera.position); lampEye.rotation.set(0, 0, 0); lampEye.rotateY(lampYaw); lampEye.rotateX(lampPitch); lampEye.updateMatrixWorld();  // measured where the lagging light points, not where the view points: view rays catching passing columns halved the light again and again (flash trace 2026-12-18)
      const d = nearest(scene, lampEye, LAMP_OFF, 4);  // nearest surface across the rays, so a crack or gap in the middle doesn't fool it
      lampK = clamp(Math.pow(d / 4, 1.6), 0.02, 1) * (0.6 + 0.4 * clamp(d / 0.8, 0, 1)); lampD = d; }  // extra dimming inside 0.8 m, so turning at a column can't flash it (flash test 2026-12-17)  // matches the beam's 1.6 decay so a near wall (down to about 0.35 m) is lit like one at 4 m, never burnt white (main 2026-12-08)
    // no extra cut when looking down: lampK already matches the beam to the real distance, so a second dimmer left the ground near black (user 2026-12-13: "it is everywhere except when i scan this area")
    // R.inside(x, z): a low passage. The lantern is held in the middle instead of against the wall, and its light spreads to the stones all round (the narrow, dimmed beam left them black)
    snug += ((kneeling && R.inside?.(player.x, player.z) ? 1 : 0) - snug) * Math.min(1, dt * 2); if (snug < 0.001) snug = 0;
    lantern.position.set(0.25 * (1 - snug), -0.2 + 0.25 * snug, 0.15 * snug); lantern.angle = 0.42 + 0.68 * snug; lantern.shadow.bias = -0.0005 - 0.014 * snug; lantern.shadow.normalBias = 0.004 * snug;  // the wide beam needs more bias, or the stones get fine shadow stripes
    const aim = lampBase * lampK * (1 - 0.6 * spin) * Math.min(1, (0.48 / Math.max(0.3, Math.sin(-player.pitch))) ** 1.3) * (S.set.quality !== "high" && ROOM.lowLampGain ? 1 + (ROOM.lowLampGain - 1) * clamp((0.5 - Math.sin(-player.pitch)) / 0.5, 0, 1) * clamp((lampD - 1.5) / 1.5, 0, 1) : 1);  // Low has no bloom: a per-room lift for the far view (full when level, none from about -0.52 pitch down, where Low already matches), and none for a surface nearer than 1.5 m, so a near wall never burns (auditor 2026-12-13)  // ground seen from above faces the beam square on and reads brighter than ground ahead; this evens it out (measured 97 ahead vs 169 straight down before)
    { const want = aim + (Math.max(aim, (S.set.quality === "high" ? 2.3 : 5) * lampBase / 70 * (1 - 0.6 * spin)) - aim) * snug; lantern.intensity = want < lantern.intensity ? want : lantern.intensity + (want - lantern.intensity) * Math.min(1, dt * 0.8); }  // brightening over ~1.2 s: turning at a column dimmed and re-lit it several times a second (flash test 2026-12-18)  // dims at once, brightens gently: easing down let a close stone flash white for a moment (tester 2026-12-13)
    for (const T of R.torches) { const f = S.set.reduce ? 1 : 0.88 + 0.12 * Math.sin(t * 2.3 + T.seed) * Math.sin(t * 1.1 + T.seed * 2); T.L.intensity = T.power * f; T.flame.children.forEach(k => { if (k.userData.billboard) k.rotation.y = Math.atan2(camera.position.x - T.flame.position.x, camera.position.z - T.flame.position.z) + k.position.x * 3; else if (k.userData.ember) k.material.emissiveIntensity = 0.7 + f * 0.9 * Math.abs(Math.sin(t * 1.3 + k.userData.ember)); }); }
    if (!S.set.reduce) flameTime.value = t;  // reduce-motion: a still flame
    if (!S.set.reduce) { const a = dustG.attributes.position; for (let i = 0; i < dustN; i++) { let y = a.array[i * 3 + 1] - dt * 0.08; if (y < 0) y = 7; a.array[i * 3 + 1] = y; } a.needsUpdate = true; }
    for (const d of doors) { const a = openDoors.has(d.id) ? d.swing : 0; const ax = d.axis ?? "y"; d.pivot.rotation[ax] = S.set.reduce ? a : d.pivot.rotation[ax] + (a - d.pivot.rotation[ax]) * Math.min(1, dt * 5); }
    for (const c of covers) if (c.t >= 0 && c.t < 1.01) {  // lift, drift to the side, then the folded cloth replaces the drape
      c.t = Math.min(1.02, c.t + dt / 0.8); const k = Math.min(1, c.t);
      c.drape.position.set(c.home.x + (c.folded.position.x - c.home.x) * k, c.home.y + Math.sin(k * Math.PI) * 0.35, c.home.z + (c.folded.position.z - c.home.z) * k);
      c.drape.scale.setScalar(1 - 0.55 * k); if (c.t >= 1) { c.drape.visible = false; c.folded.visible = true; }
    }
    reveal();
    const target = (usePointer && !drag ? at(pointer) : null) || center();
    const g = target ? byFrag[target] : (hinted && hinted.visible ? hinted : null);
    glint.visible = !!g && !target; if (g) {  /* the reticle shows a targeted piece now; the glint only marks a hinted one */ glint.position.copy(g.position).y += target ? 0.3 : 0.35; glint.material.opacity = target ? 0.45 : 0.6; glint.scale.setScalar(target ? 0.3 : 0.7); }  // in the crosshair: a small faint halo above, so it doesn't wash out the piece when looking down
    const dr = doors.length ? doorAt(new THREE.Vector2(0, 0), !center()) : null, drOn = dr && !at(new THREE.Vector2(0, 0));
    document.getElementById("crosshair").classList.toggle("on", !!(target || drOn)); document.getElementById("peek").textContent = drOn ? `${openDoors.has(dr.id) ? "Cerrar" : "Abrir"} ${dr.lid ?? "la puerta"} (E)` : target ? "Examinar (E o clic)" : "";
    composer && S.set.quality === "high" ? composer.render() : renderer.render(scene, camera);
  }
  const growTrees = n => scene.traverse(o => { if (n > 0 && o.isMesh && !o.isInstancedMesh && !triTrees.has(o.geometry)) { triTree(o.geometry); n--; } });  // for nearest(): all now; models that load later, one per check, so there's no hitch
  growTrees(Infinity);
  let started = false; quality(); sync(); started = true; requestAnimationFrame(frame); cv.focus();
  const lids = () => doors.filter(d => d.lid).map(d => ({ id: d.id, name: d.lid, zone: d.zone, open: openDoors.has(d.id) }));  // for text mode
  return { lids, toggleLid: id => { const d = doors.find(k => k.id === id && k.lid); if (d) toggleDoor(d); }, sync, pause: p => { paused = p; if (!p) last = frame.prev = performance.now(); }, quality, turntable, hint };
}

/* ---- helpers ---- */
/* Distance to the nearest mesh surface along each [x, y, -1] camera ray, up to far. Same answer as Raycaster.intersectObjects(scene.children, true), but each
   geometry keeps a box tree, so a ray tests a few dozen triangles instead of the whole hillside (that took 18-26 ms of a Greece frame, 2026-12-09). */
const triTrees = new WeakMap();
function triTree(g) {
  const p = g.attributes.position, had = triTrees.get(g); if (had && had.p === p && had.v === p.version) return had;
  const ix = g.index, n = Math.floor((ix ? ix.count : p.count) / 3), V = new Float32Array(n * 9);
  for (let i = 0; i < n * 3; i++) { const k = ix ? ix.getX(i) : i; V[i * 3] = p.getX(k); V[i * 3 + 1] = p.getY(k); V[i * 3 + 2] = p.getZ(k); }
  const M = new Float32Array(n * 3); for (let i = 0; i < n * 9; i++) M[(i / 9 | 0) * 3 + i % 3] += V[i];  // triangle middles (times three), to split on
  const build = ids => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const t of ids) for (let i = 0; i < 9; i++) { const v = V[t * 9 + i], a = i % 3; if (v < b[a]) b[a] = v; if (v > b[a + 3]) b[a + 3] = v; }
    if (ids.length <= 12) return { b, ids };
    const size = [0, 1, 2].map(a => b[a + 3] - b[a]), a = size.indexOf(Math.max(...size));
    ids.sort((x, y) => M[x * 3 + a] - M[y * 3 + a]); const h = ids.length >> 1; return { b, kids: [build(ids.slice(0, h)), build(ids.slice(h))] }; };
  const T = { p, v: p.version, V, root: build(Array.from({ length: n }, (_, i) => i)) }; triTrees.set(g, T); return T;
}
const nInv = new THREE.Matrix4(), nBall = new THREE.Sphere(), nRay = new THREE.Ray(), nA = new THREE.Vector3(), nB = new THREE.Vector3(), nC = new THREE.Vector3(), nP = new THREE.Vector3();
function nearest(scene, camera, offs, far) {
  const dirs = offs.map(([x, y]) => new THREE.Vector3(x, y, -1).normalize().transformDirection(camera.matrixWorld)); let best = far;
  scene.traverse(o => {
    if (!o.isMesh || !o.visible || o.isInstancedMesh) return;  // the only instanced mesh is the soft contact shadows
    const m0 = Array.isArray(o.material) ? o.material[0] : o.material; if (m0.transparent || m0.isShaderMaterial) return;  // smoke, flames and glows don't stop the beam (tester 2026-12-13: standing in the fire's smoke column blacked out the lantern)
    const g = o.geometry, side = m0.side; if (!g.boundingSphere) g.computeBoundingSphere();
    nBall.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); if (nBall.distanceToPoint(camera.position) > best) return;
    const T = triTree(g); nInv.copy(o.matrixWorld).invert();
    for (const dir of dirs) {
      const O = nRay.origin.copy(camera.position).applyMatrix4(nInv), D = nRay.direction.copy(dir).add(camera.position).applyMatrix4(nInv).sub(O);  // direction left unscaled, so t is metres in the world
      const oo = [O.x, O.y, O.z], dd = [D.x, D.y, D.z];
      const walk = q => { let t0 = 0, t1 = best; for (let a = 0; a < 3; a++) { if (Math.abs(dd[a]) < 1e-12) { if (oo[a] < q.b[a] || oo[a] > q.b[a + 3]) return; continue; }
          let u = (q.b[a] - oo[a]) / dd[a], w = (q.b[a + 3] - oo[a]) / dd[a]; if (u > w) [u, w] = [w, u]; if (u > t0) t0 = u; if (w < t1) t1 = w; if (t0 > t1 + 1e-5) return; }
        if (q.kids) { walk(q.kids[0]); walk(q.kids[1]); return; }
        for (const t of q.ids) { nA.fromArray(T.V, t * 9); nB.fromArray(T.V, t * 9 + 3); nC.fromArray(T.V, t * 9 + 6);
          const hit = side === THREE.BackSide ? nRay.intersectTriangle(nC, nB, nA, true, nP) : nRay.intersectTriangle(nA, nB, nC, side === THREE.FrontSide, nP);
          if (hit) best = Math.min(best, nP.sub(O).dot(D) / D.lengthSq()); } };
      walk(T.root);
    }
  });
  return best;
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
let woodTx;
function woodTextures() {  // bark along the sides (lengthwise), charred and cracked toward the fire end; end grain with growth rings
  if (woodTx) return woodTx; let h = 5; const r = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296), cv = (w, hh) => { const c = document.createElement("canvas"); c.width = w; c.height = hh; return [c, c.getContext("2d")]; };
  const [b, x] = cv(128, 256); x.fillStyle = "#33221a"; x.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 90; i++) { const px = r() * 128; x.fillStyle = r() < .5 ? "rgba(28,18,10,.55)" : "rgba(90,62,40,.3)"; x.fillRect(px, r() * 256, 1 + r() * 3, 20 + r() * 90); }  // deep lengthwise bark furrows
  const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, "rgba(8,6,5,.95)"); g.addColorStop(0.35, "rgba(12,8,6,.8)"); g.addColorStop(0.6, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 256);  // charred black at the fire end (v = 1, the top)
  const [e, y] = cv(128, 256); y.fillStyle = "#000"; y.fillRect(0, 0, 128, 256); y.strokeStyle = "#ff6a1a"; y.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) { let px = r() * 128, py = r() * 80; y.beginPath(); y.moveTo(px, py); for (let k = 0; k < 4; k++) { px += (r() - .5) * 14; py += 4 + r() * 8; y.lineTo(px, py); } y.stroke(); }  // glowing cracks in the char
  const [c, z] = cv(128, 128); z.fillStyle = "#b08a5c"; z.fillRect(0, 0, 128, 128);
  for (let k = 3; k < 62; k += 3 + r() * 2.5) { z.strokeStyle = `rgba(120,82,48,${.35 + r() * .3})`; z.lineWidth = 1 + r(); z.beginPath(); z.ellipse(64 + r() * 2, 64 + r() * 2, k, k * (0.92 + r() * .08), r(), 0, 7); z.stroke(); }  // growth rings
  z.strokeStyle = "rgba(60,38,22,.5)"; z.lineWidth = 1; for (let i = 0; i < 3; i++) { const a = r() * 6.28; z.beginPath(); z.moveTo(64, 64); z.lineTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58); z.stroke(); }  // radial checks
  z.strokeStyle = "#3a2618"; z.lineWidth = 7; z.beginPath(); z.arc(64, 64, 60, 0, 7); z.stroke();  // the bark ring round the cut
  const T = cn => { const t = new THREE.CanvasTexture(cn); t.colorSpace = THREE.SRGBColorSpace; return t; };
  return woodTx = { bark: T(b), glow: T(e), end: T(c) };
}
export function oilLamp(kind = "roman") {  // a real clay oil lamp; returns { g, wick } with the wick tip in the lamp's local space, so the flame burns at the nozzle
  const clay = new THREE.MeshStandardMaterial({ color: kind === "diya" ? 0x9a5a34 : kind === "greek" ? 0x7a4a2c : 0xa8683e, roughness: 0.85 }), g = new THREE.Group();
  const lathe = (pts, m = clay) => { const o = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 20), m); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  if (kind === "diya") {  // a small saucer with an upright rim and a pinched spout (terracotta lamps from Sarnath, MAA Cambridge 1930.1330)
    lathe([[0, 0], [0.022, 0], [0.042, 0.006], [0.058, 0.016], [0.064, 0.024], [0.06, 0.026], [0.052, 0.016], [0.03, 0.009], [0, 0.007]]);  // a shallow rounded saucer, wide rim
    const sp = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.04, 8, 1, true), clay); sp.rotation.z = -Math.PI / 2; sp.scale.set(1, 1, 0.45); sp.position.set(0.07, 0.021, 0); g.add(sp);  // the pinched lip
    const oil = new THREE.Mesh(new THREE.CircleGeometry(0.043, 16), new THREE.MeshStandardMaterial({ color: 0x2a1a08, roughness: 0.2 })); oil.rotation.x = -Math.PI / 2; oil.position.y = 0.014; oil.scale.setScalar(1.2); g.add(oil);
    return { g, wick: new THREE.Vector3(0.084, 0.03, 0) };
  }
  // Greek (wheel-made, open shoulder, long nozzle, side handle for hanging on a peg: Met 47.129) or Roman (mould-made closed body, filling hole: lamps on bronze candelabra, Met 08.258.15)
  lathe(kind === "greek" ? [[0, 0], [0.04, 0], [0.05, 0.015], [0.045, 0.03], [0.02, 0.034], [0.012, 0.03]] : [[0, 0], [0.035, 0], [0.05, 0.012], [0.052, 0.024], [0.03, 0.034], [0.012, 0.032], [0.008, 0.026]]);
  const nz = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.018, kind === "greek" ? 0.075 : 0.05, 10), clay); nz.rotation.z = Math.PI / 2; nz.scale.set(1, 1, 0.75); nz.position.set(kind === "greek" ? 0.075 : 0.065, 0.016, 0); g.add(nz);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.006, 8), new THREE.MeshStandardMaterial({ color: 0x1a0e06 })); hole.rotation.x = -Math.PI / 2; const L = kind === "greek" ? 0.112 : 0.09; hole.position.set(L, 0.0295, 0); g.add(hole);  // wick hole
  const h = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.004, 6, 12), clay); h.position.set(-0.055, 0.025, 0); if (kind === "greek") h.rotation.y = Math.PI / 2; g.add(h);  // handle loop
  return { g, wick: new THREE.Vector3(L, 0.032, 0) };
}
export function lampFlame(scene, lamp, power = 3) {  // light a placed lamp at its wick (call after positioning lamp.g in the scene)
  lamp.g.updateWorldMatrix(true, false); const w = lamp.wick.clone().applyMatrix4(lamp.g.matrixWorld);
  const F = flameLight(scene, w.x, w.y + 0.03, w.z, power, 0.2); F.L.position.y += 0.3; return F;  // the light sits 30 cm above the wick, so the clay body is lit, not blown out
}
export function firewood(len = 1, r = 0.08) {  // a split log: bark sides, ring-cut ends, charred and glowing at its top (+y) end
  const W = woodTextures(), geo = new THREE.CylinderGeometry(r * 0.85, r, len, 16, 6), sd = Math.random() * 9;
  const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { let X = p.getX(i), Z = p.getZ(i); const Y = p.getY(i), a = Math.atan2(Z, X), k = 1 + 0.08 * Math.sin(a * 3 + Y * 9 + sd) + 0.04 * Math.sin(a * 7 + sd);
    X *= k; Z *= k; if (Z > -0.15 * r) Z = -0.15 * r + (Z + 0.15 * r) * 0.08 + 0.006 * Math.sin(X * 300 + Y * 40);  // split: a rough, nearly flat face on one side, bark on the round back
    p.setX(i, X + Math.sin((Y / len + 0.5) * Math.PI) * 0.025 * len); p.setZ(i, Z); }  // a slight bend along the length
  geo.computeVertexNormals();
  const side = new THREE.MeshStandardMaterial({ map: W.bark, emissiveMap: W.glow, emissive: 0xffffff, emissiveIntensity: 0.7, roughness: 0.95 });
  W.bark.wrapS = THREE.RepeatWrapping; const end = new THREE.MeshStandardMaterial({ map: W.end, roughness: 0.9 }), burnt = new THREE.MeshStandardMaterial({ color: 0x0c0806, emissive: 0xff5a14, emissiveIntensity: 0.25, roughness: 1 });
  const m = new THREE.Mesh(geo, [side, burnt, end]); m.castShadow = m.receiveShadow = true; return m;  // groups: 0 side, 1 top cap (in the fire: charred), 2 bottom cap (cut end grain shows)
}
/* ---- shared period materials: canvas textures, seeded so every load looks the same ---- */
const seeded = s => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
export function canvasTex(w, h, draw, rep) { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (rep) t.repeat.set(rep[0], rep[1]); return t; }
export function grainMat(base = "#6a4a2e", rep, seed = 11) {  // long grain: streaks run along the texture's u, so a box's long axis must be its x
  const r = seeded(seed); return new THREE.MeshStandardMaterial({ roughness: 0.85, map: canvasTex(256, 64, (x, w, h) => { x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 80; i++) { const y = r() * h, a = r() * 1.6; x.strokeStyle = r() < .55 ? "rgba(30,18,8,.32)" : "rgba(180,140,96,.16)"; x.lineWidth = .4 + r() * 1.4; x.beginPath(); x.moveTo(0, y); for (let X = 0; X <= w; X += 16) x.lineTo(X, y + Math.sin(X * .025 + i) * a); x.stroke(); }
    for (let k = 0; k < 3; k++) { x.fillStyle = "rgba(40,24,10,.45)"; x.beginPath(); x.ellipse(r() * w, 6 + r() * (h - 12), 5 + r() * 7, 1.2 + r() * 1.2, 0, 0, 7); x.fill(); } }, rep) }); }
export function endGrainMat(base = "#8c6c4a") {  // cut ends: pale wood with growth rings and a drying check
  return new THREE.MeshStandardMaterial({ roughness: 0.9, map: canvasTex(64, 64, (x, w) => { x.fillStyle = base; x.fillRect(0, 0, w, w); x.strokeStyle = "rgba(60,40,20,.35)";
    for (let r = 3; r < 46; r += 3 + (r % 5)) { x.lineWidth = .6; x.beginPath(); x.arc(20, 24, r, 0, 7); x.stroke(); } x.strokeStyle = "rgba(30,18,8,.5)"; x.beginPath(); x.moveTo(20, 24); x.lineTo(56, 10); x.stroke(); }) }); }
// a multi-material mesh draws once per geometry group; join neighbouring groups that use the same material (boardMats boxes: 6 draws -> 2)
export function joinGroups(root) { root.traverse(o => { if (!o.isMesh || !Array.isArray(o.material) || o.userData.joined) return; const g = o.geometry, out = [];
  for (const gr of [...g.groups].sort((a, b) => a.start - b.start)) { const last = out.at(-1); if (last && o.material[last.materialIndex] === o.material[gr.materialIndex] && last.start + last.count === gr.start) last.count += gr.count; else out.push({ ...gr }); }
  if (out.length < g.groups.length) { const ng = g.clone(); ng.clearGroups(); out.forEach(x => ng.addGroup(x.start, x.count, x.materialIndex)); o.geometry = ng; } o.userData.joined = true; }); }
const pix = new WeakMap(), pixKey = t => { if (!t) return "-"; if (!pix.has(t.source)) pix.set(t.source, t.image?.toDataURL ? t.image.toDataURL() : t.source.uuid); return pix.get(t.source); };  // two canvases with the same pixels count as one texture
const MAPS = ["map", "normalMap", "bumpMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap", "alphaMap"];
export function mergeProp(root) {  // a card object never moves in parts: one mesh per look (same pixels, same settings), so a cart of 40 boards costs a few draw calls; texture repeat is baked into the uvs
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), sets = new Map(), done = []; let before = 0;
  root.traverse(o => { if (!o.isMesh || o === root || !o.visible || o.isSkinnedMesh || o.isInstancedMesh || o.children.length || o.matrixWorld.determinant() * root.matrixWorld.determinant() < 0) return;
    const multi = Array.isArray(o.material), ms = multi ? o.material : [o.material]; if (ms.some(m => m.type !== "MeshStandardMaterial" || m.transparent)) return;
    const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, a = src.attributes, M = inv.clone().multiply(o.matrixWorld);
    for (const gr of multi ? o.geometry.groups : [{ start: 0, count: a.position.count, materialIndex: 0 }]) {
      const m = ms[gr.materialIndex], geo = new THREE.BufferGeometry(), n = Math.min(gr.count, a.position.count - gr.start); before++;
      for (const k of ["position", "normal", "uv", ...(m.vertexColors ? ["color"] : [])]) { const s = a[k]?.itemSize ?? 2, arr = new Float32Array(n * s);
        if (a[k]) for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) arr[i * s + j] = a[k].getComponent(gr.start + i, j); geo.setAttribute(k, new THREE.BufferAttribute(arr, s)); }
      const maps = MAPS.map(k => m[k]), t = maps.find(Boolean), xf = x => [x.repeat.x, x.repeat.y, x.offset.x, x.offset.y].join();
      const bake = !!t && maps.every(x => !x || (x.rotation === 0 && x.wrapS === THREE.RepeatWrapping && x.wrapT === THREE.RepeatWrapping && xf(x) === xf(t)));
      if (bake) { const u = geo.attributes.uv; for (let i = 0; i < n; i++) u.setXY(i, u.getX(i) * t.repeat.x + t.offset.x, u.getY(i) * t.repeat.y + t.offset.y); }
      geo.applyMatrix4(M);
      const key = [maps.map(x => pixKey(x) + (x ? (bake ? "" : xf(x) + x.rotation + x.wrapS + x.wrapT) + x.colorSpace : "")).join("|"), m.color.getHex(), m.emissive.getHex(), m.emissiveIntensity, m.roughness, m.metalness, m.side, m.alphaTest,
        m.vertexColors, m.flatShading, m.bumpScale, m.normalScale.toArray(), m.envMapIntensity, o.castShadow, o.receiveShadow, multi].join("~");
      (sets.get(key) ?? sets.set(key, { m, bake, o, multi, list: [] }).get(key)).list.push(geo); }
    done.push(o); });
  if (sets.size >= before) return;  // nothing to gain
  done.forEach(o => o.removeFromParent());
  for (const { m, bake, o, multi, list } of sets.values()) { const nm = m.clone();
    if (bake) { const cp = new Map(); for (const k of MAPS) if (m[k]) { if (!cp.has(m[k])) { const c = m[k].clone(); c.repeat.set(1, 1); c.offset.set(0, 0); cp.set(m[k], c); } nm[k] = cp.get(m[k]); } }
    const r = new THREE.Mesh(mergeGeometries(list), nm); r.castShadow = o.castShadow; r.receiveShadow = o.receiveShadow; r.userData.frag = o.userData.frag; if (multi) r.userData.noLift = true;  // multi-material parts never took the found-piece lift; keep it so
    root.add(r); }
}
export function boardMats(base, rep, seed) { const g = grainMat(base, rep, seed), e = endGrainMat(); return [e, e, g, g, g, g]; }  // BoxGeometry face order +x -x +y -y +z -z: grain along x, rings on the ends
export function bronzeMat(seed = 5, bands, base = "#5c4e33") {  // excavated bronze: dull brown with green and earthy patina, never polished gold
  const r = seeded(seed); return new THREE.MeshStandardMaterial({ metalness: 0.3, roughness: 0.8, map: canvasTex(128, 128, (x, w, h) => { x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) { x.fillStyle = ["rgba(72,104,84,.3)", "rgba(100,128,98,.26)", "rgba(50,38,24,.4)", "rgba(130,104,66,.2)"][i % 4]; x.beginPath(); x.arc(r() * w, r() * h, 0.6 + r() * 3.2, 0, 7); x.fill(); }
    if (bands) bands(x, w, h, r); }) }); }
export function dingModel(k = 1) {  // shared by the card object and the Ancient room's ritual vessel; k scales it
  const g = new THREE.Group(), band = (x, w) => { x.fillStyle = "rgba(28,22,14,.75)"; x.fillRect(0, 18, w, 2); x.fillRect(0, 44, w, 2);
      for (let X = 4; X < w; X += 16) { x.strokeStyle = "rgba(24,18,10,.8)"; x.lineWidth = 2; x.beginPath(); x.arc(X + 4, 31, 5, 0, 5.4); x.stroke(); x.beginPath(); x.arc(X + 4, 31, 2, 0, 6); x.stroke(); } },
    out = bronzeMat(13, band), ins = bronzeMat(17, null, "#2e271a"); out.map.repeat.set(4, 1); ins.side = THREE.BackSide;
  const prof = [[0.01, 0], [0.12, 0.02], [0.17, 0.09], [0.18, 0.2], [0.188, 0.212]].map(([x, y]) => new THREE.Vector2(x * k, y * k));
  const bowl = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), out); bowl.position.y = 0.17 * k; g.add(bowl);
  const inner = new THREE.Mesh(new THREE.LatheGeometry(prof.map(v => new THREE.Vector2(v.x * 0.93, v.y + 0.006 * k)), 28), ins); inner.position.y = 0.17 * k; g.add(inner);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.184 * k, 0.006 * k, 5, 36), out); lip.position.y = 0.383 * k; lip.rotation.x = Math.PI / 2; g.add(lip);  // thickened lip
  for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283, l = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * k, 0.017 * k, 0.2 * k, 10), out); l.position.set(Math.cos(a) * 0.105 * k, 0.1 * k, Math.sin(a) * 0.105 * k); g.add(l); }
  for (const s of [-1, 1]) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.045 * k, 0.01 * k, 4, 12, Math.PI), out); h.position.set(s * 0.15 * k, 0.385 * k, 0); h.rotation.y = Math.PI / 2; g.add(h); }  // squared loop handles
  g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); return g; }

export function makeProp(shape, color) {
  const g = new THREE.Group(), clay = mat(0xb8653a, 0.75), bronze = mat(0xb08a4a, 0.35, 0.9), gold = mat(0xc9a44c, 0.3, 1);
  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
  const tex = (w, h, draw) => { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d")); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const lathe = (pts, seg = 16) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  const wood = mat(0x6a4a2e, 0.8);
  switch (shape) {
    case "mask": {  // a full-face theatre mask: shaped brow, nose ridge, open eyes and mouth, hair; Greece High swaps in modelled masks
      const face = mat(color ?? 0xe8e0d0, 0.6); face.side = THREE.DoubleSide;
      const m = add(new THREE.SphereGeometry(0.2, 20, 14, 0, Math.PI), face, 0, 0.24, 0); m.scale.set(0.9, 1.3, 0.55);
      const hair = add(new THREE.SphereGeometry(0.205, 16, 8, 0, Math.PI, 0, Math.PI * 0.42), mat(0x3a2a1c, 0.9), 0, 0.25, -0.005); hair.scale.set(0.95, 1.35, 0.6);
      add(new THREE.ConeGeometry(0.025, 0.09, 6), face, 0, 0.25, 0.115, 0.25);  // nose
      for (const x of [-0.065, 0.065]) add(new THREE.CircleGeometry(0.028, 10), mat(0x050505, 1), x, 0.3, 0.1);
      const mo = add(new THREE.CircleGeometry(0.04, 12), mat(0x050505, 1), 0, 0.16, 0.098); mo.scale.set(1.2, 0.6, 1); break; }
    case "cart": case "claycart": {  // a two-wheeled cart; claycart is a terracotta toy with solid wheels (Indus)
      if (shape === "cart") {  /* a light two-wheeled cart of the 6th century BCE (cf. the Met's Cypriot cart models, 74.51.1796): plank bed with rails, pole, axle, four-spoke wheels */
        const B = boardMats("#6e4e30", [1, 1], 21), Bd = boardMats("#5e4228", [1, 1], 23), end = endGrainMat(), r = 0.15;
        for (let k = 0; k < 5; k++) add(new THREE.BoxGeometry(0.52, 0.018, 0.058), k % 2 ? Bd : B, 0, 0.215, -0.124 + k * 0.062);  // bed planks with visible joins
        for (const z of [-0.155, 0.155]) { add(new THREE.BoxGeometry(0.54, 0.03, 0.025), B, 0, 0.2, z); add(new THREE.BoxGeometry(0.54, 0.05, 0.014), Bd, 0, 0.255, z); for (const x of [-0.22, 0, 0.22]) add(new THREE.BoxGeometry(0.05, 0.014, 0.014), B, x, 0.235, z, 0, 0, Math.PI / 2); }
        add(new THREE.BoxGeometry(0.62, 0.03, 0.03), B, 0.5, 0.17, 0, 0, 0, -0.18);  // the pole runs forward and dips toward the ground
        add(new THREE.CylinderGeometry(0.014, 0.014, 0.4, 8), [grainMat("#5a3e24", [1, 1], 25), end, end], 0, r, 0, Math.PI / 2);  // axle
        for (const z of [-0.19, 0.19]) { const W = new THREE.Group(); W.position.set(0, r, z); g.add(W);
          W.add(new THREE.Mesh(new THREE.TorusGeometry(r - 0.012, 0.014, 6, 28), grainMat("#5e4228", [8, 1], 27)));  // felloe, grain running round the rim
          const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.07, 12), [grainMat("#5a3e24", [1, 1], 29), end, end]); hub.rotation.x = Math.PI / 2; W.add(hub);
          for (let k = 0; k < 4; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(r - 0.03, 0.016, 0.016), boardMats("#6a4a2c", [1, 1], 31 + k)); sp.rotation.z = k * Math.PI / 2; sp.position.set(Math.cos(k * Math.PI / 2) * (r - 0.03) / 2, Math.sin(k * Math.PI / 2) * (r - 0.03) / 2, 0); W.add(sp); } }
        g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); break; }
      add(new THREE.BoxGeometry(0.5, 0.06, 0.32), clay, 0, 0.2, 0); for (const z of [-0.15, 0.15]) add(new THREE.BoxGeometry(0.5, 0.1, 0.02), clay, 0, 0.27, z);
      add(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 6), clay, 0, 0.14, 0, Math.PI / 2);  // axle
      add(new THREE.BoxGeometry(0.4, 0.025, 0.025), clay, 0.42, 0.18, 0);  // shaft
      for (const z of [-0.23, 0.23]) add(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 16), clay, 0, 0.14, z, Math.PI / 2);
      break; }
    case "wreath": {  // a victor's ivy wreath: pointed, lobed ivy leaves along a thin twig ring, each at its own tilt and size
      const r = seeded(41), ls = new THREE.Shape(); ls.moveTo(0, 0); ls.bezierCurveTo(0.018, 0.004, 0.026, 0.018, 0.02, 0.03); ls.lineTo(0.008, 0.028); ls.lineTo(0, 0.048); ls.lineTo(-0.008, 0.028); ls.lineTo(-0.02, 0.03); ls.bezierCurveTo(-0.026, 0.018, -0.018, 0.004, 0, 0);
      const leafM = new THREE.MeshStandardMaterial({ roughness: 0.75, side: THREE.DoubleSide, map: canvasTex(64, 64, (x, w) => { x.fillStyle = "#4b6432"; x.fillRect(0, 0, w, w); x.strokeStyle = "rgba(190,200,150,.45)"; x.lineWidth = 1.2; x.beginPath(); x.moveTo(32, 64); x.lineTo(32, 4); x.moveTo(32, 30); x.lineTo(10, 22); x.moveTo(32, 30); x.lineTo(54, 22); x.stroke(); }, [20, 20]) });
      const lg = new THREE.ShapeGeometry(ls, 4); { const p = lg.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, -Math.abs(p.getX(k)) * 0.4); lg.computeVertexNormals(); }  // cupped along the midrib
      add(new THREE.TorusGeometry(0.15, 0.004, 5, 40), grainMat("#5a4228", [6, 1], 43), 0, 0.012, 0, Math.PI / 2);
      for (let k = 0; k < 30; k++) { const a = k / 30 * Math.PI * 2, side = k % 2 ? 1 : -1, l = new THREE.Mesh(lg, leafM); l.rotation.order = "YXZ";
        l.position.set(Math.cos(a) * 0.15, 0.016 + r() * 0.006, Math.sin(a) * 0.15); l.rotation.set(-Math.PI / 2 + 0.25 + r() * 0.3, -a + side * (0.5 + r() * 0.3), 0); l.scale.setScalar(0.8 + r() * 0.45); g.add(l); }
      break; }
    case "ring": {  // a gold signet ring with a set stone
      add(new THREE.TorusGeometry(0.03, 0.006, 8, 20), gold, 0, 0.03, 0); add(new THREE.CylinderGeometry(0.014, 0.016, 0.01, 8), gold, 0, 0.062, 0); add(new THREE.SphereGeometry(0.011, 8, 6), mat(0x7a1626, 0.2), 0, 0.068, 0); break; }
    case "helmet": {  /* a bronze helmet of Corinthian type, after the Met's 20.51.2 (ca. 650–600 BCE): one hammered sheet, domed crown, nose guard,
         almond eye openings, long cheek pieces with a narrow gap at the mouth; a horsehair crest on a low holder; dull excavated bronze */
      const BR = bronzeMat(9), R = 0.115; BR.side = THREE.DoubleSide;
      add(new THREE.LatheGeometry([[0.001, 0.27], [0.05, 0.262], [0.09, 0.235], [0.112, 0.19], [0.118, 0.14], [0.116, 0.1], [0.11, 0.05], [0.112, 0.012], [0.122, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 28, Math.PI * 0.36, Math.PI * 1.28), BR);  // crown and back, flaring a little at the neck
      add(new THREE.SphereGeometry(R + 0.002, 28, 10, -Math.PI * 0.36 + Math.PI / 2, Math.PI * 0.72, 0, Math.PI * 0.5), BR, 0, 0.15, 0).scale.set(1, 1.05, 1);  // front of the crown above the brow
      const sh = new THREE.Shape(), W = 0.13; sh.moveTo(-W, 0.15); sh.lineTo(-W, 0.06); sh.quadraticCurveTo(-W + 0.01, 0.005, -0.05, 0); sh.lineTo(-0.014, 0.012); sh.lineTo(-0.008, 0.075); sh.lineTo(0.008, 0.075); sh.lineTo(0.014, 0.012); sh.lineTo(0.05, 0); sh.quadraticCurveTo(W - 0.01, 0.005, W, 0.06); sh.lineTo(W, 0.15); sh.lineTo(-W, 0.15);
      for (const sx of [-1, 1]) { const e = new THREE.Path(); e.moveTo(sx * 0.016, 0.098); e.quadraticCurveTo(sx * 0.04, 0.128, sx * 0.072, 0.118); e.quadraticCurveTo(sx * 0.05, 0.094, sx * 0.016, 0.098); sh.holes.push(e); }  // almond eye openings either side of the nose guard
      const fg = new THREE.ExtrudeGeometry(sh, { depth: 0.003, bevelEnabled: false, curveSegments: 10 }); { const p = fg.attributes.position; for (let k = 0; k < p.count; k++) { const x = p.getX(k), rr = R + p.getZ(k) - 0.0015, a = x / R; p.setXYZ(k, Math.sin(a) * rr, p.getY(k), Math.cos(a) * rr); } fg.computeVertexNormals(); }  // bend the face sheet round the head
      add(fg, BR);
      add(new THREE.BoxGeometry(0.012, 0.03, 0.2), BR, 0, 0.275, -0.01, 0.1);  // low crest holder
      const cs = new THREE.Shape(); cs.moveTo(-0.11, 0); cs.quadraticCurveTo(-0.13, 0.08, -0.02, 0.1); cs.quadraticCurveTo(0.1, 0.1, 0.12, 0.0); cs.lineTo(-0.11, 0);
      const hair = new THREE.MeshStandardMaterial({ roughness: 1, alphaTest: 0.4, side: THREE.DoubleSide, map: canvasTex(64, 64, (x, w) => { x.clearRect(0, 0, w, w); for (let i = 0; i < 520; i++) { const X = Math.random() * w; x.strokeStyle = i % 3 ? "#4a2418" : "#6b3a24"; x.lineWidth = .6; x.beginPath(); x.moveTo(X, w); x.lineTo(X + (Math.random() - .5) * 4, Math.random() * 10); x.stroke(); } }) });  // fibrous horsehair with a ragged top edge
      for (const dx of [-0.006, 0, 0.006]) { const cg = new THREE.ShapeGeometry(cs, 12), uv = cg.attributes.uv, ps = cg.attributes.position; for (let k = 0; k < uv.count; k++) uv.setXY(k, (ps.getX(k) + 0.13) / 0.25, ps.getY(k) / 0.1); add(cg, hair, dx, 0.29, 0, 0, Math.PI / 2, 0); }
      g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); break; }
    case "scroll": { const r = rolledSheet(0.42, 0.045, curPage); r.position.y = 0.045; r.rotation.y = Math.PI / 2; g.add(r); break; }
    case "tablet": {  // a clay tablet with rounded edges and rows of impressed marks
      const t = add(new THREE.BoxGeometry(0.2, 0.035, 0.15, 2, 1, 2), mat(color ?? 0x9b8a72, 0.9), 0, 0.02, 0);
      const p = t.geometry.attributes.position; for (let k = 0; k < p.count; k++) p.setY(k, p.getY(k) * (Math.abs(p.getX(k)) > 0.09 || Math.abs(p.getZ(k)) > 0.07 ? 0.6 : 1));
      t.material.map = tex(64, 48, x => { x.fillStyle = "#9b8a72"; x.fillRect(0, 0, 64, 48); x.fillStyle = "#6a5a44"; for (let y = 6; y < 44; y += 6) for (let i = 4; i < 60; i += 5) if ((i * y) % 7) x.fillRect(i, y, 2, 2); });
      t.material.color.set(0xffffff); break; }
    case "leaf": case "pothi": {  /* a palm-leaf manuscript (pothi): a thick stack of long narrow leaves between wooden cover boards, a cord from the
         string hole wound round the bundle; cf. the Met's Sri Lankan manuscript covers 2010.475.8a, b */
      const L = 0.4, Wd = 0.055, H = 0.032, leafEdge = new THREE.MeshStandardMaterial({ roughness: 0.95, map: canvasTex(128, 64, (x, w, h) => { x.fillStyle = "#b89c64"; x.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 2) { x.fillStyle = y % 4 ? "rgba(90,66,34,.45)" : "rgba(220,200,150,.35)"; x.fillRect(0, y, w, 1); } for (let i = 0; i < 30; i++) { x.fillStyle = "rgba(70,50,24,.3)"; x.fillRect(Math.random() * w, Math.random() * h, 6 + Math.random() * 20, 1); } }) });
      const leafTop = new THREE.MeshStandardMaterial({ roughness: 0.9, map: canvasTex(128, 32, (x, w, h) => { x.fillStyle = "#c4aa72"; x.fillRect(0, 0, w, h); x.strokeStyle = "rgba(120,96,56,.35)"; for (let y = 2; y < h; y += 3) { x.beginPath(); x.moveTo(0, y); x.lineTo(w, y); x.stroke(); } }) });
      const st = add(new THREE.BoxGeometry(L, H, Wd, 8, 4, 2), [leafEdge, leafEdge, leafTop, leafTop, leafEdge, leafEdge], 0, 0.012 + H / 2, 0);
      { const p = st.geometry.attributes.position; for (let k = 0; k < p.count; k++) { const x = p.getX(k); p.setZ(k, p.getZ(k) + Math.sin(x * 30 + p.getY(k) * 400) * 0.0012); p.setX(k, x + Math.sin(p.getY(k) * 900) * 0.002); } st.geometry.computeVertexNormals(); }  // leaves not quite squared up
      const B = boardMats("#5a3a22", [1, 1], 51); for (const y of [0.006, 0.018 + H]) add(new THREE.BoxGeometry(L + 0.02, 0.012, Wd + 0.008), B, 0, y, 0);
      const holeM = mat(0x140c06, 1); for (const x of [-0.1, 0.1]) add(new THREE.CircleGeometry(0.0045, 10), holeM, x, 0.0242 + H + 0.0001, 0, -Math.PI / 2);
      const cord = mat(0x7a2e1e, 0.95), yT = 0.025 + H, pts = [];  // the cord is wound twice round the bundle, its loose end on the ground
      for (let k = 0; k <= 64; k++) { const a = k / 32 * Math.PI * 2; pts.push(new THREE.Vector3(-0.1 + k * 0.0006, yT / 2 + Math.cos(a) * (yT / 2 + 0.003), Math.sin(a) * (Wd / 2 + 0.007))); }
      pts.push(new THREE.Vector3(-0.07, 0.004, 0.05), new THREE.Vector3(-0.02, 0.003, 0.09), new THREE.Vector3(0.05, 0.003, 0.1));
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.0022, 5), cord);
      g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); break; }
    case "token": {  // a small stamped lead token (theatre ticket or seal): a dull grey disc with a struck mark
      const t = add(new THREE.CylinderGeometry(0.035, 0.037, 0.008, 16), mat(0x7d7f80, 0.55, 0.6), 0, 0.004, 0);
      t.material = [t.material, new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.5, map: tex(32, 32, x => { x.fillStyle = "#7d7f80"; x.fillRect(0, 0, 32, 32); x.strokeStyle = "#4a4c4d"; x.lineWidth = 2; x.beginPath(); x.arc(16, 16, 12, 0, 7); x.stroke(); x.fillStyle = "#4a4c4d"; x.fillRect(11, 9, 3, 14); x.fillRect(11, 9, 10, 3); x.fillRect(18, 9, 3, 14); }) }), t.material]; break; }
    case "bulla": {  // a lead seal hanging from a cord
      add(new THREE.SphereGeometry(0.035, 12, 8), mat(0x7d7f80, 0.55, 0.6), 0, 0.02, 0).scale.set(1, 0.4, 1); add(new THREE.TorusGeometry(0.05, 0.003, 4, 16, Math.PI), mat(0x8a6a3a, 0.9), 0.06, 0.005, 0, Math.PI / 2); break; }
    case "rope": {  // a coiled hemp rope
      const pts = []; for (let k = 0; k <= 80; k++) { const a = k / 80 * Math.PI * 2 * 4, r = 0.06 + k / 80 * 0.1; pts.push(new THREE.Vector3(Math.cos(a) * r, 0.012 + (k % 20 === 0 ? 0.004 : 0), Math.sin(a) * r)); }
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.011, 6), mat(0x9a8058, 0.95)); break; }
    case "temple": {  // a fallen fragment of a fluted marble column drum
      const d = add(new THREE.CylinderGeometry(0.16, 0.16, 0.22, 20), mat(0xe4ddd0, 0.6), 0, 0.16, 0, Math.PI / 2);
      const p = d.geometry.attributes.position; for (let k = 0; k < p.count; k++) { const a = Math.atan2(p.getZ(k), p.getX(k)), r = 1 - 0.06 * Math.max(0, Math.cos(a * 10)); p.setX(k, p.getX(k) * r); p.setZ(k, p.getZ(k) * r); } d.geometry.computeVertexNormals(); break; }
    case "staff": {  // a carved wooden staff lying on the ground: tapering, slightly crooked, two carved grooves below a rounded knob
      const G = grainMat("#62442a", [5, 1], 61), E = endGrainMat(), sg = new THREE.CylinderGeometry(0.017, 0.024, 1.3, 10, 24);
      { const p = sg.attributes.position; for (let k = 0; k < p.count; k++) { const y = p.getY(k), ring = (Math.abs(y - 0.5) < 0.012 || Math.abs(y - 0.44) < 0.012) ? 0.8 : 1; p.setX(k, p.getX(k) * ring + Math.sin(y * 3.1) * 0.012); p.setZ(k, p.getZ(k) * ring + Math.sin(y * 5.3 + 1) * 0.006); } sg.computeVertexNormals(); }
      add(sg, [G, E, E], 0, 0.024, 0, 0, 0, Math.PI / 2);
      add(new THREE.SphereGeometry(0.038, 14, 10), G, -0.665, 0.036, 0).scale.set(1.2, 1, 1);
      g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); break; }
    case "framedrum": {  /* a frame drum like those held by the Met's Cypriot tambourine players (74.51.1676, ca. 600–480 BCE): a bent-wood hoop with depth,
         hide stretched over one face and laced across the back; it lies tilted against the ground so the lacing shows */
      const T = new THREE.Group(); T.rotation.x = Math.PI + 0.5; T.position.y = 0.206 * Math.sin(0.5) + 0.035 * Math.cos(0.5);  /* lying face down, tipped up on one edge: the laced back shows and the hide shows at the raised rim */ g.add(T);
      T.add(new THREE.Mesh(new THREE.LatheGeometry([[0.19, -0.035], [0.204, -0.035], [0.206, 0], [0.204, 0.035], [0.19, 0.035], [0.188, 0], [0.19, -0.035]].map(([x, y]) => new THREE.Vector2(x, y)), 40), grainMat("#4e3420", [10, 1], 71)));  // grain runs round the bent hoop
      const hide = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide, emissive: 0x2a1a0a, emissiveIntensity: 0.15, map: canvasTex(128, 128, (x, w) => { const gr = x.createRadialGradient(64, 64, 20, 64, 64, 64); gr.addColorStop(0, "#c7a97a"); gr.addColorStop(.85, "#ad8c5e"); gr.addColorStop(1, "#7a5a36"); x.fillStyle = gr; x.fillRect(0, 0, w, w);
        for (let i = 0; i < 160; i++) { x.fillStyle = i % 2 ? "rgba(110,80,44,.18)" : "rgba(230,210,170,.14)"; x.beginPath(); x.ellipse(Math.random() * w, Math.random() * w, 2 + Math.random() * 9, 1 + Math.random() * 3, Math.random() * 3, 0, 7); x.fill(); }
        x.strokeStyle = "rgba(90,62,30,.25)"; for (let i = 0; i < 40; i++) { x.beginPath(); const X = Math.random() * w, Y = Math.random() * w; x.moveTo(X, Y); x.lineTo(X + 10 - Math.random() * 20, Y + 4 - Math.random() * 8); x.stroke(); } }) });  // mottled hide, creases, darker where it wraps the rim; a touch of warm glow for translucency
      const face = new THREE.CircleGeometry(0.205, 40); { const p = face.attributes.position; for (let k = 0; k < p.count; k++) { const d = Math.hypot(p.getX(k), p.getY(k)) / 0.205; p.setZ(k, (1 - d * d) * 0.004); } face.computeVertexNormals(); }
      const f = new THREE.Mesh(face, hide); f.rotation.x = -Math.PI / 2; f.position.y = 0.036; T.add(f);
      const lace = mat(0x4a3018, 0.95), N = 10;
      for (let k = 0; k < N; k++) { const a = k / N * 6.283, b = (k + N / 2 - 1) / N * 6.283, c = new THREE.CatmullRomCurve3([new THREE.Vector3(Math.cos(a) * 0.196, -0.03, Math.sin(a) * 0.196), new THREE.Vector3(Math.cos(a) * 0.05, -0.022, Math.sin(a) * 0.05), new THREE.Vector3(Math.cos(b) * 0.05, -0.022, Math.sin(b) * 0.05), new THREE.Vector3(Math.cos(b) * 0.196, -0.03, Math.sin(b) * 0.196)]);
        T.add(new THREE.Mesh(new THREE.TubeGeometry(c, 16, 0.0022, 4), lace)); }  // thongs laced across the open back form the hand-grip
      const grip = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.005, 5, 18), lace); grip.rotation.x = Math.PI / 2; grip.position.y = -0.022; T.add(grip);
      g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); break; }
    case "woodmask": {  // a plain carved wooden face mask with pigment bands (generic, copying no living people's design)
      const f = add(new THREE.SphereGeometry(0.16, 18, 12, 0, Math.PI), new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide,
        map: tex(32, 64, x => { x.fillStyle = "#6a4a30"; x.fillRect(0, 0, 32, 64); x.fillStyle = "#9a4a2a"; x.fillRect(0, 22, 32, 4); x.fillStyle = "#d8cfb8"; x.fillRect(0, 44, 32, 3); }) }), 0, 0.2, 0); f.scale.set(0.8, 1.4, 0.5);
      for (const x of [-0.05, 0.05]) add(new THREE.CircleGeometry(0.022, 8), mat(0x050505, 1), x, 0.25, 0.075); add(new THREE.BoxGeometry(0.06, 0.012, 0.01), mat(0x050505, 1), 0, 0.12, 0.075); break; }
    case "pschent": {  /* the double crown, shaped from depictions such as the Met's Amenhotep II kneeling statuette (13.182.6): the red crown is one form, a close cap
         that sweeps up from a low brow into the tall, narrow, flat-sided back; a thin coil springs forward; the tall white crown with its knob rises inside */
      const worn = (base, spot, tone) => { const t = canvasTex(128, 128, (x, w) => { x.fillStyle = base; x.fillRect(0, 0, w, w);
          for (let k = 0; k < 500; k++) { x.fillStyle = k % 4 ? spot : "rgba(20,12,8,.5)"; x.globalAlpha = .1 + Math.random() * .25; x.beginPath(); x.ellipse(Math.random() * w, Math.random() * w, 1 + Math.random() * 5, .6 + Math.random() * 2, Math.random() * 3, 0, 7); x.fill(); }
          x.globalAlpha = .35; x.strokeStyle = "#2a1a10"; for (let k = 0; k < 14; k++) { x.beginPath(); const X = Math.random() * w, Y = Math.random() * w; x.moveTo(X, Y); x.lineTo(X + 20 - Math.random() * 40, Y + 6 - Math.random() * 12); x.stroke(); } x.globalAlpha = 1; }, [3, 3]);
        const m = new THREE.MeshStandardMaterial({ roughness: 0.95, map: t, bumpMap: t, bumpScale: 0.6, side: THREE.DoubleSide }); m.color.setHex(tone); return m; };  // rubbed paint, scuffs and scratches
      const red = worn("#6a2c1e", "#94563e", 0xb8a898), white = worn("#a89f8c", "#c4bba6", 0x9c9484);
      // white crown (hedjet): a smooth continuous taper (many profile points) into a neck and rounded knob, seated inside the red crown
      const wp = new THREE.SplineCurve([[0.074, 0.04], [0.083, 0.1], [0.085, 0.15], [0.077, 0.23], [0.06, 0.31], [0.045, 0.37], [0.038, 0.41], [0.032, 0.435], [0.018, 0.452], [0.0005, 0.457]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(48).map(v => [v.x, v.y]);  /* convex: widest a third of the way up, curving in to a rounded bulb with no thin neck */
      add(lathe(wp, 40), white, 0, 0, 0);
      // red crown (deshret): one surface; height sweeps from the brow (front) up into the back, and above the cap the back narrows into a flat-sided upright
      const U = 64, V = 24, pos = [], uv = [], idx = [], sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
      const ring = (rr, zb, off) => { for (let i = 0; i <= U; i++) { const th = i / U * Math.PI * 2, d = Math.abs(th - Math.PI), back = 1 - sm(0.72, 1.0, d), h = 0.11 + 0.05 * (1 - Math.cos(th)) / 2 + 0.105 * back;  /* low brow, sides rising steadily, a broad flat back panel about two-thirds the cap width reaching halfway up the white crown */  /* flat-topped upright */
        for (let j = 0; j <= V; j++) { const y = j / V * h, k = sm(0.15, 0.2, y), r = rr - 0.003 * (y / 0.12);
          pos.push(Math.sin(th) * r, y, Math.cos(th) * r * (1 - k) - zb * k); uv.push(i / U + off, y / 0.3); } } };
      ring(0.099, 0.085, 0); ring(0.091, 0.06, 0.5);  // outer face and inner face: the inner face sits 3 cm forward in the upright, so the back is a solid block, not a sheet
      const N = (U + 1) * (V + 1);
      for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) { const a0 = i * (V + 1) + j, b0 = a0 + V + 1; idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1, N + a0, N + a0 + 1, N + b0, N + b0, N + a0 + 1, N + b0 + 1); }
      for (let i = 0; i < U; i++) { const o0 = i * (V + 1) + V, o1 = o0 + V + 1; idx.push(o0, o1, N + o0, o1, N + o1, N + o0); }  // the top rim joins outer and inner faces
      const cg = new THREE.BufferGeometry(); cg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); cg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); cg.setIndex(idx); cg.computeVertexNormals();
      add(cg, red);
      // the coil: a thin wire rising from the front of the cap, leaning forward and curling at its tip
      const pts = []; for (let i = 0; i <= 30; i++) { const t = i / 30; pts.push(t < 0.55 ? new THREE.Vector3(0, 0.1 + t * 0.24, 0.094 + t * 0.07) : (() => { const a = (t - 0.55) / 0.45 * Math.PI * 1.6; return new THREE.Vector3(0, 0.232 + 0.025 * Math.sin(a), 0.1325 + 0.025 * (1 - Math.cos(a))); })()); }
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.0045, 6), red);
      /* the modelled crown (proposals/v2/pschent.blend -> assets/ancient/pschent.glb) replaces the stand-in above once it loads */
      new GLTFLoader().load(new URL("./assets/ancient/pschent.glb", import.meta.url).href, gl => {
        const fib = (base, a, b, rough, bump, rep) => { const t = canvasTex(256, 256, (x, w) => { x.fillStyle = base; x.fillRect(0, 0, w, w);
            for (let y = 0; y < w; y += 2) { x.fillStyle = y % 4 ? a : b; x.globalAlpha = .12; x.fillRect(0, y, w, 1); } x.globalAlpha = 1;
            for (let k = 0; k < 140; k++) { x.fillStyle = k % 3 ? a : b; x.globalAlpha = .1 + Math.random() * .2; x.beginPath(); x.ellipse(Math.random() * w, Math.random() * w, 2 + Math.random() * 12, 1 + Math.random() * 5, Math.random() * 3, 0, 7); x.fill(); } x.globalAlpha = 1; }, rep);
          return new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: bump, roughness: rough, side: THREE.DoubleSide }); };
        const redM = fib("#5e281c", "#2e120a", "#9a5a42", 0.92, 0.9, [3, 3]), whiteM = fib("#9a927f", "#7c7464", "#b4ac98", 0.75, 0.15, [2, 2]); whiteM.color.setHex(0xb0a898);
        const goldM = new THREE.MeshStandardMaterial({ color: 0xd7a948, metalness: 0.85, roughness: 0.38, map: canvasTex(128, 128, (x, w, h) => { x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); const r = seeded(7); for (let k = 0; k < 260; k++) { x.fillStyle = `rgba(70,46,14,${0.08 + 0.18 * r()})`; x.beginPath(); x.arc(r() * w, r() * h, 0.6 + r() * 2.6, 0, 7); x.fill(); } }, [1, 1]) });  // gilded, darker wear in the recesses
        const eyeM = new THREE.MeshStandardMaterial({ color: 0x140c06, roughness: 0.3 });
        const coilM = redM.clone(); coilM.color.setHex(0xd08a74); coilM.emissive.setHex(0x2a0c06); // a thin wire in lantern light reads black otherwise  // red: painted linen over leather, rubbed pale at the wear; white: smoother painted finish
        const frag = g.parent?.userData.frag; g.children.forEach(c => c.visible = false);
        gl.scene.traverse(o => { if (o.isMesh) { const mn = o.material.name; o.material = /white/i.test(mn) ? whiteM : /coil/i.test(mn) ? coilM : /gold/i.test(mn) ? goldM : /eye/i.test(mn) ? eyeM : redM; o.castShadow = o.receiveShadow = true; o.userData.frag = frag; } });
        g.add(gl.scene); }, undefined, e => console.warn("pschent model failed, keeping the stand-in", e));
      g.scale.setScalar(1.3); g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); break; }
    case "carvedfragment": {  /* a broken block of fine limestone with columns of incised signs, as on Old Kingdom pyramid chamber walls (blank sign-like marks, no invented text) */
      const r = seeded(81), sh = new THREE.Shape(); sh.moveTo(-0.15, -0.11); sh.lineTo(0.06, -0.11); sh.lineTo(0.1, -0.08); sh.lineTo(0.14, -0.1); sh.lineTo(0.16, -0.02); sh.lineTo(0.12, 0.03); sh.lineTo(0.15, 0.09); sh.lineTo(0.05, 0.11); sh.lineTo(-0.15, 0.11); sh.lineTo(-0.15, -0.11);  // two sawn edges, the rest broken
      const signs = canvasTex(128, 96, (x, w, h) => { x.fillStyle = "#ada28a"; x.fillRect(0, 0, w, h); for (let i = 0; i < 120; i++) { x.fillStyle = `rgba(${i % 2 ? "150,138,112" : "232,224,204"},.25)`; x.fillRect(r() * w, r() * h, 2 + r() * 8, 1 + r() * 5); }
        x.fillStyle = "#6e6450"; for (let c = 8; c < 120; c += 12) { x.fillRect(c, 3, 1, 90); for (let y = 7; y < 90;) { const ww = 3 + r() * 5, hh = 2 + r() * 6; x.globalAlpha = .55 + r() * .4; x.fillRect(c + 2 + r() * 2, y, ww, r() < .3 ? 1.5 : hh); if (r() < .4) x.fillRect(c + 3, y, 1, hh); y += hh + 2 + r() * 3; } } x.globalAlpha = 1; });
      signs.repeat.set(1 / 0.32, 1 / 0.22); signs.offset.set(0.47, 0.5);
      const top = new THREE.MeshStandardMaterial({ roughness: 0.9, map: signs, bumpMap: signs, bumpScale: -1.2 }), side = new THREE.MeshStandardMaterial({ roughness: 0.95, map: canvasTex(64, 64, (x, w) => { x.fillStyle = "#a3987f"; x.fillRect(0, 0, w, w); for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(${i % 2 ? "120,110,88" : "220,212,190"},.25)`; x.fillRect(r() * w, r() * w, 1 + r() * 4, 1 + r() * 3); } }, [6, 2]) });
      const bg = new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1 }); bg.rotateX(-Math.PI / 2);
      add(bg, [side, side], 0, 0.004, 0).material = [top, side]; g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); break; }
    case "shabaka": {  /* the Shabaka Stone (British Museum EA498, c. 710 BCE): a dark conglomerate slab about 137 x 95 x 20.5 cm, here at about 0.4 scale. Two
         horizontal registers and many vertical columns of incised signs (blank sign-like marks, no invented text), worn away at the centre where it was
         later reused as a nether millstone: a square socket with grooves radiating from it; chipped, worn edges */
      const r = seeded(91), W = 0.55, D = 0.38, T = 0.085, sh = new THREE.Shape(), j = () => (r() - .5) * 0.012;
      sh.moveTo(-W / 2 + j(), -D / 2); sh.lineTo(W / 2 - 0.03, -D / 2 + j()); sh.lineTo(W / 2 + j(), -D / 2 + 0.025); sh.lineTo(W / 2 + j(), D / 2 - 0.05); sh.lineTo(W / 2 - 0.06, D / 2 + j()); sh.lineTo(-W / 2 + 0.02, D / 2); sh.lineTo(-W / 2 + j(), D / 2 - 0.02); sh.lineTo(-W / 2 + j(), -D / 2);
      const q = 0.026, hole = new THREE.Path(); hole.moveTo(-q, -q); hole.lineTo(-q, q); hole.lineTo(q, q); hole.lineTo(q, -q); hole.lineTo(-q, -q); sh.holes.push(hole);  // the square socket goes right through
      const face = canvasTex(256, 176, (x, w, h) => { x.fillStyle = "#2b2b2a"; x.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) { x.fillStyle = ["#4a4844", "#1a1a19", "#5e5850", "#3a3632"][i % 4]; x.beginPath(); x.ellipse(r() * w, r() * h, 0.6 + r() * 2.6, 0.5 + r() * 2, r() * 3, 0, 7); x.fill(); }  // pebbly conglomerate
        x.fillStyle = "rgba(14,14,13,.85)"; x.fillRect(8, 8, w - 16, 1.5); x.fillRect(8, 30, w - 16, 1.5); x.fillRect(8, 52, w - 16, 1.5);
        const mark = (X, Y) => { const ww = 1.5 + r() * 3, hh = 1.5 + r() * 4; x.fillRect(X, Y, ww, r() < .3 ? 1 : hh); if (r() < .4) x.fillRect(X + ww / 2, Y, 0.8, hh); return hh; };
        x.fillStyle = "rgba(10,10,9,.8)"; for (const y0 of [14, 36]) for (let X = 12; X < w - 12;) { mark(X, y0 + r() * 4); X += 4 + r() * 4; }
        for (let c = 10; c < w - 8; c += 4.1) { x.fillRect(c, 56, 0.6, h - 62); for (let Y = 60; Y < h - 8;) Y += mark(c + 1, Y) + 1.5 + r() * 2; }
        const cx = w / 2, cy = h / 2 + 10; x.fillStyle = "#3d3b38"; x.beginPath(); x.ellipse(cx, cy, 70, 58, 0, 0, 7); x.fill();  // ground smooth where the millstone turned
        x.strokeStyle = "rgba(6,6,6,.95)"; x.lineWidth = 2.4; for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283; x.beginPath(); x.moveTo(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12); x.lineTo(cx + Math.cos(a) * (84 + r() * 30), cy + Math.sin(a) * (70 + r() * 20)); x.stroke(); } });
      face.repeat.set(1 / W, 1 / D); face.offset.set(0.5, 0.5);
      const top = new THREE.MeshStandardMaterial({ roughness: 0.62, map: face, bumpMap: face, bumpScale: 2 }), edge = new THREE.MeshStandardMaterial({ roughness: 0.75, map: canvasTex(64, 32, (x, w, h) => { x.fillStyle = "#2a2927"; x.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { x.fillStyle = ["#4a4844", "#151514", "#5a544c"][i % 3]; x.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); } }, [14, 14]) });
      const bg = new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 4 }); bg.rotateX(-Math.PI / 2);
      { const p = bg.attributes.position; for (let k = 0; k < p.count; k++) if (p.getY(k) > T - 0.002) p.setY(k, p.getY(k) - 0.004 * Math.exp(-(p.getX(k) ** 2 + (p.getZ(k) + 0.01) ** 2) / 0.012)); bg.computeVertexNormals(); }  // the centre is dished by grinding
      add(bg, top, 0, 0.006, 0).material = [top, edge]; g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); break; }
    case "stela": {  // a small round-topped stela leaning back
      const sh = new THREE.Shape(), w = 0.11; sh.moveTo(-w, 0); sh.lineTo(w, 0); sh.lineTo(w, 0.24); sh.absarc(0, 0.24, w, 0, Math.PI, false); sh.lineTo(-w, 0);
      const st = add(new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false }), new THREE.MeshStandardMaterial({ roughness: 0.95, color: 0xb4a890, map: (t => (t.repeat.set(4, 3), t.offset.set(0.45, 0), t))(tex(64, 64, x => { x.fillStyle = "#a6997e"; x.fillRect(0, 0, 64, 64);  // worn limestone: mottled, pitted, a carved border and rows of signs (blank, no invented text)
        for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(${i % 2 ? "120,108,86" : "230,222,200"},.18)`; x.fillRect(Math.random() * 64, Math.random() * 64, 2 + Math.random() * 6, 1 + Math.random() * 4); }
        x.fillStyle = "#6e6450"; x.fillRect(4, 4, 56, 1); let q = 7; const rr = () => ((q = (q * 1664525 + 1013904223) >>> 0) / 4294967296);
        for (let y = 12; y < 58; y += 9) for (let i = 7; i < 56;) { const w = 2 + rr() * 5, h = 3 + rr() * 4; x.globalAlpha = 0.35 + rr() * 0.5; x.fillRect(i, y + rr() * 2, w, rr() < 0.4 ? 1.5 : h); if (rr() < 0.5) x.fillRect(i + w / 2, y, 1, h); i += w + 2 + rr() * 3; } x.globalAlpha = 1; })) }), 0, 0, 0, -0.15); st.material.map.wrapS = st.material.map.wrapT = THREE.RepeatWrapping; break; }
    case "ding": {  /* a Shang ritual tripod cauldron (ding), after the Met's 49.135.10 (12th–11th century BCE): deep round bowl, three columnar legs, two upright
         loop handles on the rim, a cast relief band under the rim; dull excavated bronze with green and brown patina, darker inside */
      g.add(dingModel(0.5)); break; }
    default: { const sd = add(new THREE.DodecahedronGeometry(0.13, 0), clay, 0, 0.03, 0); sd.scale.set(1.2, 0.25, 0.9); }  // a clay shard
  }
  return g;
}
let curPage = "papyrus";  // set per room in run(); scrolls use the room's writing material
const fibreTex = {};
function fibres(page) {  // papyrus: crossed plant strips; parchment: mottled skin; paper: faint laid lines
  if (fibreTex[page]) return fibreTex[page]; const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d");
  x.fillStyle = page === "papyrus" ? "#cdb27a" : page === "parchment" ? "#dcc9a0" : "#e8e0cc"; x.fillRect(0, 0, 128, 128);
  let h = 3; const rnd = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296);
  if (page === "papyrus") for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? "120,90,45" : "235,215,160"},${0.15 + rnd() * 0.25})`; rnd() < 0.5 ? x.fillRect(0, rnd() * 128, 128, 1 + rnd() * 2) : x.fillRect(rnd() * 128, 0, 1 + rnd() * 2, 128); }
  else if (page === "parchment") for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(150,115,70,${0.05 + rnd() * 0.1})`; x.beginPath(); x.arc(rnd() * 128, rnd() * 128, 4 + rnd() * 14, 0, 7); x.fill(); }
  else for (let y = 0; y < 128; y += 4) { x.fillStyle = "rgba(160,150,120,.12)"; x.fillRect(0, y, 128, 1); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return fibreTex[page] = t;
}
// a rolled sheet, not a cylinder: an extruded spiral strip (each end shows the spiral, no caps) with a short length unrolled flat
export function rolledSheet(len = 0.24, r = 0.028, page = curPage) {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ map: fibres(page), roughness: 0.95, side: THREE.DoubleSide });
  const sh = new THREE.Shape(), turns = 3, n = 48, t = 0.0025, a0 = -Math.PI / 2, rr = i => r * (0.3 + 0.7 * i / n);
  for (let i = 0; i <= n; i++) { const a = a0 + i / n * turns * 6.283; i ? sh.lineTo(Math.cos(a) * rr(i), Math.sin(a) * rr(i)) : sh.moveTo(Math.cos(a) * rr(i), Math.sin(a) * rr(i)); }
  for (let i = n; i >= 0; i--) { const a = a0 + i / n * turns * 6.283; sh.lineTo(Math.cos(a) * (rr(i) + t), Math.sin(a) * (rr(i) + t)); }
  const geo = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false, curveSegments: 1 }); geo.translate(0, 0, -len / 2);
  const uv = geo.attributes.uv, p = geo.attributes.position; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) * 6, Math.atan2(p.getY(i), p.getX(i)) * r * 6);
  const roll = new THREE.Mesh(geo, m); g.add(roll);
  // the outer edge ends at the bottom (a0), so the loose length lies flat on the ground beside the roll
  const tongue = new THREE.Mesh(new THREE.PlaneGeometry(len * 0.98, r * 2.2), m); tongue.rotation.x = -Math.PI / 2; tongue.rotation.z = Math.PI / 2;
  tongue.position.set(r * 1.1, -r + 0.002, 0); g.add(tongue);
  g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); return g;
}
const PAGE = { papyrus: 0xd8c08a, parchment: 0xe4d3ac, paper: 0xeee5cf, notebook: 0xffffff };
let lined;  // modern ruled notebook paper (Decision B): blue lines, a red margin, one shared texture
function linedTex() {
  if (lined) return lined; const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d");
  x.fillStyle = "#f4f1e8"; x.fillRect(0, 0, 64, 64); x.fillStyle = "#7d9cc8"; x.fillRect(0, 30, 64, 3); x.fillStyle = "#c86b6b"; x.fillRect(14, 0, 2, 64);
  lined = new THREE.CanvasTexture(c); lined.wrapS = lined.wrapT = THREE.RepeatWrapping; lined.colorSpace = THREE.SRGBColorSpace; return lined;
}
const INK = { papyrus: ["#1c140c", "#7a2a18"], parchment: ["#3a2614", "#6b2a1a"], paper: ["#181410", "#181410"], notebook: ["#5a6470", "#5a6470"] };
const BASE = { papyrus: [206, 182, 128], parchment: [222, 204, 164], paper: [226, 214, 184], notebook: [236, 232, 220] };
function scrapTex(page, rnd) {  // colour + alpha in one canvas: aged material, faint script, fibrous feathered torn edge (no outline)
  const N = 128, c = document.createElement("canvas"); c.width = c.height = N; const x = c.getContext("2d"), [r, g, b] = BASE[page] ?? BASE.paper;
  x.fillStyle = `rgb(${r},${g},${b})`; x.fillRect(0, 0, N, N);
  if (page === "papyrus") for (let i = 0; i < 70; i++) { x.fillStyle = `rgba(${rnd() < .5 ? "120,90,45" : "235,215,160"},${.12 + rnd() * .15})`; const v = rnd() < .5; v ? x.fillRect(rnd() * N, 0, 1 + rnd() * 2, N) : x.fillRect(0, rnd() * N, N, 1 + rnd() * 2); }  // crossed fibre strips
  else if (page === "parchment") for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(150,110,60,${.05 + rnd() * .08})`; x.beginPath(); x.arc(rnd() * N, rnd() * N, 4 + rnd() * 14, 0, 7); x.fill(); }  // skin mottling
  else if (page === "paper") for (let y = 0; y < N; y += 3) { x.fillStyle = "rgba(120,100,70,.07)"; x.fillRect(0, y, N, 1); }  // laid lines
  else { for (let y = 10; y < N; y += 14) { x.fillStyle = "rgba(110,140,190,.55)"; x.fillRect(0, y, N, 1.2); } x.fillStyle = "rgba(190,100,100,.5)"; x.fillRect(22, 0, 1.2, N); }  // ruled notebook
  const [ink, red] = INK[page] ?? INK.paper; x.lineWidth = 1.1; x.lineCap = "round";
  for (let y = 16, k = 0; y < N - 12; y += page === "notebook" ? 14 : 11, k++) {  // faint writing in rows: glyph-like strokes, not legible text
    x.strokeStyle = (k === 0 && page === "papyrus" ? red : ink) + (page === "notebook" ? "88" : "77"); x.beginPath();
    for (let px = 16 + rnd() * 6; px < N - 14 - rnd() * 20; px += 3 + rnd() * 4) { const h = 2 + rnd() * 4; x.moveTo(px, y - (page === "notebook" ? 3 : 0)); x.lineTo(px + 1 + rnd() * 2, y - h); }
    x.stroke(); }
  const grd = x.createRadialGradient(N / 2, N / 2, N * .2, N / 2, N / 2, N * .7); grd.addColorStop(0, "rgba(0,0,0,0)"); grd.addColorStop(1, "rgba(80,55,25,.35)"); x.fillStyle = grd; x.fillRect(0, 0, N, N);  // age darkening toward the edges
  // torn outline: a lumpy polygon, then fibres poking out, then mask everything outside it
  // a few torn corners at uneven angles and radii (longer than wide, tilted), joined by ragged edges: never a disc (user: "irregular torn edges")
  const K = 5 + Math.floor(rnd() * 4), asp = .5 + rnd() * .25, tilt = rnd() * 3.14, ang = []; for (let i = 0; i < K; i++) ang.push((i + .15 + rnd() * .7) / K * 6.283);
  const cor = ang.map((t, i) => { const rr = N * (.3 + rnd() * .17) * (i === 0 ? .7 : 1), u = Math.cos(t) * rr, v = Math.sin(t) * rr * asp; return [u * Math.cos(tilt) - v * Math.sin(tilt), u * Math.sin(tilt) + v * Math.cos(tilt)]; });
  const pts = []; for (let i = 0; i < K; i++) { const [ax, ay] = cor[i], [bx, by] = cor[(i + 1) % K], nx = -(by - ay), ny = bx - ax, L = Math.hypot(nx, ny) || 1;
    for (let j = 0; j < 7; j++) { const f = j / 7, o = (rnd() - .5) * N * .05 + (j === 3 ? (rnd() - .6) * N * .06 : 0); pts.push([N / 2 + ax + (bx - ax) * f + nx / L * o, N / 2 + ay + (by - ay) * f + ny / L * o]); } }
  const m = document.createElement("canvas"); m.width = m.height = N; const y = m.getContext("2d"); y.fillStyle = "#fff"; y.beginPath(); pts.forEach(([a, b], i) => i ? y.lineTo(a, b) : y.moveTo(a, b)); y.fill();
  y.strokeStyle = "rgba(255,255,255,.55)"; y.lineWidth = .7; for (let i = 0; i < 160; i++) { const [a, b] = pts[i % pts.length], t = Math.atan2(b - N / 2, a - N / 2) + (rnd() - .5) * .9, L = 1.5 + rnd() * 4; y.beginPath(); y.moveTo(a, b); y.lineTo(a + Math.cos(t) * L, b + Math.sin(t) * L); y.stroke(); }  // feathered fibres
  x.globalCompositeOperation = "destination-in"; x.drawImage(m, 0, 0);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; return tex;
}
let shadowTx, scrapShadowMat;
function contactShadow() { if (shadowTx) return shadowTx; const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, "rgba(0,0,0,.75)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return shadowTx = new THREE.CanvasTexture(c); }
export function makeScrap(page, id) {  // a torn scrap of real-looking material: curled, creased, a little thick, shaded by the scene, settled on the ground; seeded so no two match
  let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; const rnd = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296);
  const w = 0.26 + rnd() * 0.06, d = 0.2 + rnd() * 0.05, map = scrapTex(page, rnd), crease = (rnd() - .5) * w * .6, cu = rnd() < .5 ? 1 : -1;
  const sheet = lift => { const geo = new THREE.PlaneGeometry(w, d, 14, 10); geo.rotateX(-Math.PI / 2); const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const X = p.getX(i), Z = p.getZ(i), c = Math.max(0, cu * X / w + Z / d - .35);
      p.setY(i, lift + c * c * 0.09 + Math.max(0, .006 - Math.abs(X - crease) * .08) + Math.sin(X * 40 + Z * 25) * .0015); }  // one corner curls, a raised crease, slight cockling
    geo.computeVertexNormals(); return geo; };
  const g = new THREE.Group(), r0 = rnd() * 6.28;
  /* top and darker underside merged into one mesh (one draw call): vertex colours carry the two tones, the underside gives the curl a visible thickness */
  const tone = (geo, hex) => { const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); geo.setAttribute("color", new THREE.BufferAttribute(a, 3)); return geo; };
  const paper = mergeGeometries([tone(sheet(0.006), 0xa89c84), tone(sheet(0.0035), 0x8a7a62)]); paper.rotateY(r0);
  const top = new THREE.Mesh(paper, new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.35, roughness: 0.95, side: THREE.DoubleSide }));  /* top tone a little below white, so the lantern and bloom don't burn it to a glowing blob */
  scrapShadowMat ??= new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, depthWrite: false, opacity: .7 });
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.35, d * 1.35), scrapShadowMat); sh.userData.noCast = true;
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.002; sh.renderOrder = -1;  // soft contact shadow: settles it into the dirt and keeps 3:1 against pale stone
  top.castShadow = top.receiveShadow = true; g.add(top, sh); top.userData.scrapTop = true; return g;
}
function glintTex() {
  const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d");
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(.25, "rgba(255,220,160,.5)"); g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
