/**
 * 영차 우주방위대 3D 엔진 (three.js)
 *  · 우주지도(map) → 종목 행성(planet) → 통신실(base) 세 장면을 하나의 렌더러로 그립니다.
 *  · 글자는 읽기 쉽게 HTML 라벨로 띄우고, 엔진은 위치만 계산합니다.
 *  · 주가가 행성 모양을 바꾸지 않습니다.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Hero, crowdLook, type HeroLook } from './hero';

export type View = 'map' | 'planet' | 'base' | 'hero';
export type PlanetSpot = 'rope' | 'base' | 'reason' | 'elevator' | 'satellite' | 'flag' | 'garden' | 'snack' | 'rocket';
export type StationSpot = 'telescope' | 'signal' | 'comet' | 'post' | 'school' | 'stars';
export type Spot = PlanetSpot | StationSpot;

export interface PlanetSpec {
  id: string;
  market: 'KR' | 'US';
  tone: string;
  seed: number;
  floors: number;
  founder: string | null;
  /** 샘플 대원을 세울지. 새로 만든 행성에는 가짜 사람을 두지 않습니다. */
  crowd: boolean;
}

interface Callbacks {
  onPlanet: (id: string) => void;
  onSpot: (spot: Spot) => void;
  onProgress: (ratio: number) => void;
  onRescued: () => void;
}

const TONES: Record<string, [string, string]> = {
  green: ['#a9cb7c', '#86ad5e'],
  blue: ['#93b8e6', '#6f97cc'],
  amber: ['#f3cd7d', '#dcae58'],
  rose: ['#f0a8a0', '#d98580'],
  violet: ['#c2b0e2', '#a08dc8'],
};
const ORANGE = '#ee7443';
const HERO_SCALE = 1.28;
/** 모서리가 둥근 상자 */
const box = (w: number, h: number, d: number) => new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.32);
const R = 9;
const TOWER = 9.4;
const UP = new THREE.Vector3(0, 1, 0);


const deg = (d: number) => (d * Math.PI) / 180;
/** theta: 꼭대기에서 내려온 각도, phi: 정면 기준 좌우 각도 */
const dir = (theta: number, phi: number) =>
  new THREE.Vector3(Math.sin(deg(theta)) * Math.sin(deg(phi)), Math.cos(deg(theta)), Math.sin(deg(theta)) * Math.cos(deg(phi)));

/** 장소 위치: [서는 자리 θ, φ, 건물 θ, φ, 이름표 높이] — 한 바퀴를 돌며 볼거리가 이어지게 둡니다. */
export const PLACES: Record<Spot, [number, number, number, number, number]> = {
  rope: [16, -58, 27, -58, 2.0],
  base: [31, 47, 30, 66, 3.0],
  reason: [43, 24, 47, 30, 1.5],
  elevator: [13, 30, 0, 0, 0],
  flag: [39, -15, 42, -20, 2],
  satellite: [24, -20, 0, 0, 0],
  snack: [35, 122, 32, 135, 2.6],
  garden: [40, 176, 40, 188, 1.5],
  rocket: [36, -118, 32, -130, 3.4],
  telescope: [24, 8, 0, 0, 5.2],
  signal: [38, -16, 34, -31, 3.0],
  comet: [38, 18, 34, 33, 2.4],
  post: [38, 92, 34, 106, 2.9],
  school: [38, 162, 34, 176, 2.9],
  stars: [38, -122, 34, -108, 3.3],
};
const STATION: StationSpot[] = ['telescope', 'signal', 'comet', 'post', 'school', 'stars'];
const PLANET: PlanetSpot[] = ['rope', 'base', 'reason', 'elevator', 'satellite', 'snack', 'garden', 'rocket'];

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function bumps(seed: number) {
  const r = rng(seed);
  const list = Array.from({ length: 26 }, () => ({
    d: new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize(),
    w: 0.12 + r() * 0.22,
    h: (r() - 0.62) * 0.9,
  }));
  return (d: THREE.Vector3) => {
    let v = 0;
    for (const b of list) {
      const a = d.distanceTo(b.d) / b.w;
      if (a < 1) v += b.h * (1 - a * a) ** 2;
    }
    return v;
  };
}
const lambert = (color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.68, metalness: 0, ...extra });

function planetMesh(tone: string, seed: number, radius: number, detail: number, amp: number) {
  const g = new THREE.SphereGeometry(1, detail * 3, detail * 2);
  const h = bumps(seed);
  const [a, b] = (TONES[tone] ?? TONES.blue).map((c) => new THREE.Color(c));
  const pos = g.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const n = h(v);
    c.copy(a).lerp(b, clamp(0.35 - n * 1.6, 0, 1));
    colors.set([c.r, c.g, c.b], i * 3);
    v.multiplyScalar(radius * (1 + n * amp));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  // 구의 이음매가 줄로 보이지 않게 양 끝 법선을 맞춥니다.
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const cols = detail * 3 + 1;
  for (let i = 0; i < pos.count; i += cols) {
    const e = i + cols - 1;
    v.set(nor.getX(i) + nor.getX(e), nor.getY(i) + nor.getY(e), nor.getZ(i) + nor.getZ(e)).normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
    nor.setXYZ(e, v.x, v.y, v.z);
  }
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
}

/** 몽글몽글한 구름 한 덩이 */
function puff(seed: number, size: number, color = '#ffffff') {
  const r = rng(seed);
  const g = new THREE.Group();
  const m = lambert(color, { roughness: 1 });
  const ball = new THREE.SphereGeometry(1, 20, 14);
  const n = 4 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const b = new THREE.Mesh(ball, m);
    const x = (i / (n - 1)) * 2 - 1;
    b.position.set(x * size, (1 - x * x) * size * 0.32 + r() * size * 0.1, (r() - 0.5) * size * 0.4);
    b.scale.setScalar(size * (0.42 + (1 - x * x) * 0.3 + r() * 0.08));
    g.add(b);
  }
  return g;
}

function textTexture(lines: { text: string; size: number; color: string; weight?: number }[], w: number, h: number, bg: string) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  x.fillStyle = bg;
  x.fillRect(0, 0, w, h);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const total = lines.reduce((s, l) => s + l.size * 1.25, 0);
  let y = (h - total) / 2;
  for (const l of lines) {
    let size = l.size;
    const font = () => `400 ${size}px Jua, "Pretendard Variable", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif`;
    x.font = font();
    while (x.measureText(l.text).width > w * 0.88 && size > 10) {
      size -= 2;
      x.font = font();
    }
    x.fillStyle = l.color;
    x.fillText(l.text, w / 2, y + (l.size * 1.25) / 2);
    y += l.size * 1.25;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function disposeTree(root: THREE.Object3D, keep: THREE.Object3D[] = []) {
  if (keep.includes(root) || root.userData.hero) return;
  root.children.forEach((c) => disposeTree(c, keep));
  const m = root as THREE.Mesh;
  if (m.geometry) m.geometry.dispose();
  const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
  mats.forEach((k) => {
    (k as THREE.MeshStandardMaterial).map?.dispose();
    k.dispose();
  });
}

interface Tween { t: number; d: number; fn: (k: number) => void; done?: () => void }
interface Walker { hero: Hero; at: THREE.Vector3; goal: THREE.Vector3 | null; face: THREE.Vector3; wait: number; pace: number; herd: number; onArrive?: () => void }

export class SpaceEngine {
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
  private scenes: Record<'map' | 'planet' | 'base', THREE.Scene>;
  private view: View = 'map';
  private raf = 0;
  private last = 0;
  private tweens: Tween[] = [];
  private labels = new Map<string, { el: HTMLElement; pos: () => THREE.Vector3 | null; normal?: THREE.Vector3 }>();
  private station = false;
  private quality = 0;
  private lockQuality = new URLSearchParams(location.search).get('q') === 'high';
  private frames = 0;
  private frameSum = 0;
  private spin = 0;
  private comets = new THREE.Group();
  private starSign = new THREE.Group();
  private scope = new THREE.Group();
  private garden = new THREE.Group();
  private guides: Hero[] = [];
  private party: { at: THREE.Vector3; left: number } | null = null;
  private labelEls = new Map<string, HTMLElement>();
  private look: HeroLook;
  private lampColor: string | null = null;
  private w = 1;
  private h = 1;
  private reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private ro: ResizeObserver;

  // 지도
  private specs: PlanetSpec[] = [];
  private mapPlanets = new Map<string, THREE.Object3D>();
  private mapGroup = new THREE.Group();
  private ship = new THREE.Group();
  private mapHero: Hero;
  private hq = new THREE.Group();
  private mapCrowd: Hero[] = [];
  private scrollY = 0;
  private scrollV = 0;
  private mapBottom = 0;

  // 행성
  private spec: PlanetSpec | null = null;
  private world = new THREE.Group();
  private height: (d: THREE.Vector3) => number = () => 0;
  private player: Walker;
  private crowd: Walker[] = [];
  private pullers: Walker[] = [];
  private capsule = new THREE.Group();
  private ropeV: THREE.Mesh | null = null;
  private mate: Hero | null = null;
  private myLight: THREE.Mesh | null = null;
  private pods = new THREE.Group();
  private tower = new THREE.Group();
  private dome = new THREE.Group();
  private flag = new THREE.Group();
  private satellite = new THREE.Group();
  private clouds: THREE.Object3D[] = [];
  private herdGoal = [dir(34, 8), dir(40, -10)];
  private herdWait = 0;
  private sun = new THREE.DirectionalLight('#fff1dd', 2.6);
  private fill = new THREE.HemisphereLight('#ffffff', '#b7b3da', 2.2);
  private lampLight = new THREE.PointLight('#ffcf94', 0, 16, 1.6);
  private camAt = [0, R + 1.5, 23.5, 3.4];
  private yaw = 0;
  private yawTo = 0;
  private pulling = false;
  private progress = 0;
  private finishing = false;
  private pickables: { obj: THREE.Object3D; spot: Spot }[] = [];

  // 통신실
  private baseHeroes: Hero[] = [];
  private basePlayer: Hero | null = null;
  private baseStuff = new THREE.Group();

  constructor(private canvas: HTMLCanvasElement, look: HeroLook, private cb: Callbacks) {
    this.look = look;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scenes = { map: new THREE.Scene(), planet: new THREE.Scene(), base: new THREE.Scene() };
    this.mapHero = new Hero(look);
    this.player = { hero: new Hero(look), at: dir(27, 6), goal: null, face: new THREE.Vector3(0, 0, 1), wait: 0, pace: 3.4, herd: 0 };
    this.buildMap();
    this.buildPlanetStage();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.bindInput();
    this.resize();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  // ── 공통 ──────────────────────────────────────────────────────────────
  registerLabel(key: string, el: HTMLElement | null) {
    if (el) this.labelEls.set(key, el);
    else this.labelEls.delete(key);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.unbind();
    Object.values(this.scenes).forEach((s) => disposeTree(s));
    this.renderer.dispose();
  }

  private resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.quality ? 1.25 : w < 700 ? 1.75 : 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.layoutMap();
  }

  private tween(d: number, fn: (k: number) => void, done?: () => void) {
    this.tweens.push({ t: 0, d: this.reduce ? 0.01 : d, fn, done });
  }

  private stars(count: number, seed: number) {
    const r = rng(seed);
    const p = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize().multiplyScalar(110 + r() * 60);
      p.set([v.x, v.y, v.z], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ color: '#c3c8d2', size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.75 }));
  }

  setHero(look: HeroLook) {
    this.look = look;
    this.mapHero.dress(look);
    this.player.hero.dress(look);
    this.basePlayer?.dress(look);
    this.setMood(this.lampColor);
  }

  setMood(color: string | null) {
    this.lampColor = color;
    this.mapHero.setLamp(color);
    this.player.hero.setLamp(color);
    this.basePlayer?.setLamp(color);
  }

  // ── 우주지도 ──────────────────────────────────────────────────────────
  private buildMap() {
    const s = this.scenes.map;
    s.background = new THREE.Color('#3b5088');
    s.add(this.stars(900, 7));
    const key = new THREE.DirectionalLight('#fff0de', 2.5);
    key.position.set(-6, 9, 10);
    s.add(key, new THREE.HemisphereLight('#ffffff', '#a9a6d2', 2.3), this.mapGroup);
    for (let i = 0; i < 9; i++) {
      const p = puff(40 + i, 0.75 + (i % 3) * 0.35, '#5a70a0');
      p.position.set((i % 2 ? 1 : -1) * (2.2 + (i % 4) * 2.3), 5 - i * 2.6, -5 - (i % 3) * 1.5);
      s.add(p);
    }

    // 방위대 본부: 넓은 착륙판과 관제탑
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.25, 0.24, 40), lambert('#fbfaf7'));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.035, 8, 48), lambert(ORANGE));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.13;
    const keel = new THREE.Mesh(new THREE.SphereGeometry(1.2, 32, 18, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), lambert('#9fb6de'));
    keel.scale.y = 0.62;
    keel.position.y = -0.1;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.15, 16), lambert('#cfdcf2'));
    mast.position.set(-0.95, 0.65, -0.35);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), lambert('#41557f', { roughness: 0.3 }));
    top.position.set(-0.95, 1.2, -0.35);
    const topRing = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.34, 0.12, 24), lambert('#fbfaf7'));
    topRing.position.set(-0.95, 1.17, -0.35);
    this.hq.add(deck, ring, keel, mast, top, topRing);
    this.mapHero.root.position.set(0.1, 0.12, 0.55);
    this.mapHero.root.scale.setScalar(0.72);
    this.hq.add(this.mapHero.root);
    for (let i = 0; i < 6; i++) {
      const h = new Hero(crowdLook(i));
      const a = 0.9 + i * 0.62;
      h.root.position.set(Math.cos(a) * -1.12 + 0.1, 0.12, -Math.sin(a) * 0.75 + 0.25);
      h.root.scale.setScalar(0.5);
      h.pose = i % 3 === 0 ? 'wave' : i % 3 === 1 ? 'cheer' : 'idle';
      this.hq.add(h.root);
      this.mapCrowd.push(h);
    }
    s.add(this.hq);

    // 개인 우주선
    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.34, 8, 18), lambert('#fbfaf7', { roughness: 0.4 }));
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.26, 18), lambert(ORANGE));
    nose.position.y = 0.42;
    const win = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), lambert('#41557f', { roughness: 0.25 }));
    win.position.set(0, 0.1, 0.14);
    this.ship.add(hull, nose, win);
    for (let i = 0; i < 3; i++) {
      const fin = new THREE.Mesh(box(0.03, 0.2, 0.17), lambert('#6f86b8'));
      const a = (i / 3) * Math.PI * 2;
      fin.position.set(Math.sin(a) * 0.2, -0.24, Math.cos(a) * 0.2);
      fin.rotation.y = a;
      this.ship.add(fin);
    }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.4, 12), new THREE.MeshBasicMaterial({ color: '#f0b070' }));
    flame.name = 'flame';
    flame.rotation.x = Math.PI;
    flame.position.y = -0.55;
    flame.visible = false;
    this.ship.add(flame);
    s.add(this.ship);
  }

  setPlanets(specs: PlanetSpec[]) {
    this.specs = specs;
    const ids = new Set(specs.map((p) => p.id));
    for (const [id, obj] of this.mapPlanets) {
      if (!ids.has(id)) {
        this.mapGroup.remove(obj);
        disposeTree(obj);
        this.mapPlanets.delete(id);
      }
    }
    for (const p of specs) {
      if (this.mapPlanets.has(p.id)) continue;
      const g = new THREE.Group();
      const size = 0.82 + rng(p.seed + 3)() * 0.24;
      const ball = planetMesh(p.tone, p.seed, size, 9, 0.16);
      ball.name = 'ball';
      g.add(ball);
      // 행성마다 달린 궤도 엘리베이터
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.62, 8), lambert('#fbfaf7'));
      mast.position.y = size + 0.26;
      const cap = new THREE.Mesh(box(0.18, 0.07, 0.12), lambert(ORANGE));
      cap.position.y = size + 0.58;
      g.add(mast, cap);
      if (p.seed % 3 === 0) {
        const halo = new THREE.Mesh(new THREE.TorusGeometry(size * 1.5, 0.028, 6, 60), lambert('#a9afba'));
        halo.rotation.x = 1.25;
        halo.rotation.y = 0.25;
        g.add(halo);
      }
      const cloud = puff(p.seed + 5, 0.34);
      cloud.position.set(size * 0.72, size * 0.35, size * 0.72);
      const cloud2 = puff(p.seed + 8, 0.26);
      cloud2.position.set(-size * 0.8, -size * 0.35, size * 0.6);
      g.add(cloud, cloud2);
      g.userData = { id: p.id, size };
      this.mapGroup.add(g);
      this.mapPlanets.set(p.id, g);
    }
    this.layoutMap();
  }

  private layoutMap() {
    const wide = this.w / this.h > 1.15;
    const halfW = Math.tan(deg(22.5)) * 15 * (this.w / this.h);
    const cols = wide ? 2 : 1;
    const gap = wide ? Math.min(3.9, halfW / 2.5) : 0;
    const inner = wide ? Math.max(2, halfW * 0.24) : Math.min(1.85, halfW * 0.52);
    const rowH = 3.55;
    let maxRow = 0;
    for (const market of ['KR', 'US'] as const) {
      this.specs.filter((p) => p.market === market).forEach((p, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        maxRow = Math.max(maxRow, row);
        const sign = market === 'KR' ? -1 : 1;
        const obj = this.mapPlanets.get(p.id);
        obj?.position.set(sign * (inner + col * gap), -row * rowH - (wide ? col * 0.5 : market === 'US' ? 0.5 : 0), 0);
      });
    }
    this.hq.position.set(0, wide ? 3.6 : 3.5, 0);
    this.ship.position.set(this.hq.position.x + 1, this.hq.position.y + 0.75, 0.2);
    this.ship.rotation.set(0, 0, 0);
    this.mapBottom = Math.min(0, -maxRow * rowH + 2.2);
    if (this.view === 'map') this.placeLabels();
  }

  private placeLabels() {
    this.labels.clear();
    const on = (key: string, pos: () => THREE.Vector3 | null, normal?: THREE.Vector3) => {
      const el = this.labelEls.get(key);
      if (el) this.labels.set(key, { el, pos, normal });
    };
    if (this.view === 'map') {
      this.mapPlanets.forEach((obj, id) =>
        on(`p:${id}`, () => obj.position.clone().add(new THREE.Vector3(0, -(obj.userData.size as number) - 0.12, 0))),
      );
    } else if (this.view === 'planet' && !this.pulling) {
      for (const k of this.station ? STATION : PLANET) {
        const [, , t, f, up] = PLACES[k];
        if (k === 'elevator') on('s:elevator', () => new THREE.Vector3(0, R + TOWER * 0.42, 0).add(this.side(1.5)));
        else if (k === 'satellite') on('s:satellite', () => this.satellite.position.clone().add(new THREE.Vector3(0, -1.15, 0)));
        else on(`s:${k}`, () => this.surface(dir(t, f), up), t ? dir(t, f) : undefined);
      }
    }
    if (this.view === 'planet') on('s:me', () => this.player.hero.root.position.clone().multiplyScalar(1 + 2.35 / R));
    this.labelEls.forEach((el, key) => {
      if (!this.labels.has(key)) el.style.visibility = 'hidden';
    });
  }

  /** React가 라벨을 다시 그린 뒤 불러 줍니다. */
  /** 점검용: 한 화면에 그리는 양 */
  stats() {
    const { calls, triangles } = this.renderer.info.render;
    return { calls, triangles, geometries: this.renderer.info.memory.geometries, quality: this.quality, yaw: this.yaw };
  }

  refreshLabels() {
    this.placeLabels();
  }

  showMap() {
    this.view = 'map';
    this.pulling = false;
    this.layoutMap();
    this.placeLabels();
  }

  showHero() {
    this.view = 'hero';
    this.placeLabels();
  }

  /** 우주선으로 행성까지 날아간 뒤 done */
  flyTo(id: string, done: () => void) {
    const obj = this.mapPlanets.get(id);
    if (!obj) return done();
    const from = this.ship.position.clone();
    const to = obj.position.clone().add(new THREE.Vector3(0, 0.9, 1.3));
    const mid = from.clone().lerp(to, 0.5).add(new THREE.Vector3(0, 0.6, 2.4));
    const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
    const flame = this.ship.getObjectByName('flame')!;
    flame.visible = true;
    const y0 = this.scrollY;
    const y1 = clamp(obj.position.y, this.mapBottom, 0);
    this.tween(1.25, (k) => {
      const e = ease(k);
      curve.getPoint(e, this.ship.position);
      const t = curve.getTangent(Math.min(0.99, e + 0.001));
      this.ship.quaternion.setFromUnitVectors(UP, t);
      this.ship.scale.setScalar(1 - e * 0.45);
      flame.scale.y = 0.8 + Math.random() * 0.5;
      this.scrollY = y0 + (y1 - y0) * e;
      this.zoom = e * 5.5;
      this.zoomX = obj.position.x * e * 0.75;
    }, () => {
      flame.visible = false;
      this.ship.scale.setScalar(1);
      this.zoom = 0;
      this.zoomX = 0;
      done();
    });
  }
  private zoom = 0;
  private zoomX = 0;

  // ── 종목 행성 ─────────────────────────────────────────────────────────
  /** 지금 화면 기준 오른쪽으로 n만큼 */
  private side(n: number) {
    return new THREE.Vector3(Math.cos(this.yaw) * n, 0, -Math.sin(this.yaw) * n);
  }
  private toCam() {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }
  private surface(d: THREE.Vector3, up = 0) {
    return d.clone().multiplyScalar(R * (1 + this.height(d) * 0.05) + up);
  }
  private stand(obj: THREE.Object3D, d: THREE.Vector3, face?: THREE.Vector3) {
    obj.position.copy(this.surface(d));
    const f = (face ?? new THREE.Vector3(0, 0, 1)).clone().addScaledVector(d, -(face ?? new THREE.Vector3(0, 0, 1)).dot(d)).normalize();
    const right = new THREE.Vector3().crossVectors(d, f).normalize();
    obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, d, f));
  }

  private buildPlanetStage() {
    const s = this.scenes.planet;
    s.background = new THREE.Color('#86b3e6');
    s.add(this.stars(1100, 21), this.fill, this.sun, this.sun.target, this.lampLight, this.world);
    this.sun.position.set(-13, 26, 17);
    this.sun.target.position.set(0, 6, 0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1536, 1536);
    const c = this.sun.shadow.camera;
    c.left = -12; c.right = 12; c.top = 15; c.bottom = -10; c.near = 5; c.far = 60;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.autoUpdate = false;
  }

  setNight(night: boolean) {
    this.sun.intensity = night ? 1.5 : 2.3;
    this.sun.color.set(night ? '#cdd9f6' : '#fff1dd');
    this.fill.intensity = night ? 2.1 : 2.3;
    this.lampLight.intensity = night ? 60 : 0;
    (this.scenes.planet.background as THREE.Color).set(night ? '#34477a' : '#8fbdf0');
  }

  land(spec: PlanetSpec, opts: { founding: boolean; station?: boolean; onReady?: () => void }) {
    this.station = Boolean(opts.station);
    this.party = null;
    this.spin = 0;
    this.guides.forEach((h) => h.dispose());
    this.guides = [];
    this.mate?.dispose();
    this.mate = null;
    this.myLight = null;
    this.spec = spec;
    this.view = 'planet';
    this.tweens = [];
    this.pulling = false;
    this.finishing = false;
    this.progress = 0;
    this.yaw = this.yawTo = 0;
    this.height = bumps(spec.seed);
    this.world.remove(this.player.hero.root);
    [...this.crowd, ...this.pullers].forEach((k) => k.hero.dispose());
    disposeTree(this.world);
    this.world.clear();
    this.crowd = [];
    this.pullers = [];
    this.pickables = [];
    const w = this.world;

    const ground = planetMesh(spec.tone, spec.seed, R, 34, 0.05);
    ground.receiveShadow = true;
    ground.name = 'ground';
    w.add(ground);

    // 몽글 나무, 조약돌, 구름
    const r = rng(spec.seed + 11);
    const N = 46;
    const round = new THREE.SphereGeometry(1, 18, 12);
    const crown = new THREE.InstancedMesh(round, lambert('#ffffff'), N);
    const crown2 = new THREE.InstancedMesh(round, crown.material as THREE.Material, N);
    const trunk = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.06, 0.4, 4, 8), lambert('#a87c5b'), N);
    const stone = new THREE.InstancedMesh(round, lambert(TONES[spec.tone]?.[1] ?? '#8c95a6'), N);
    const greens = ['#8fc07a', '#b4d47c', '#f3b7ae', '#f6d58a'].map((k) => new THREE.Color(k));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const spots = [dir(27, 6), dir(36, 20)].concat(
      this.station ? [] : [dir(18, -58), dir(38, -58), dir(42, -16)],
      (this.station ? STATION : PLANET).flatMap((k) => [dir(PLACES[k][0], PLACES[k][1]), dir(PLACES[k][2], PLACES[k][3])]),
    );
    const free = (d: THREE.Vector3, gap: number) => !spots.some((k) => k.distanceTo(d) < gap);
    for (let i = 0; i < N; i++) {
      const d = dir(46 + r() * 48, r() * 360);
      const k = free(d, 0.36) ? 0.75 + r() * 0.7 : 0.0001;
      q.setFromUnitVectors(UP, d);
      const at = (up: number) => this.surface(d, up * k);
      trunk.setMatrixAt(i, m.compose(at(0.2), q, new THREE.Vector3(k, k, k)));
      crown.setMatrixAt(i, m.compose(at(0.68), q, new THREE.Vector3(0.4 * k, 0.37 * k, 0.4 * k)));
      crown2.setMatrixAt(i, m.compose(at(1.02), q, new THREE.Vector3(0.27 * k, 0.26 * k, 0.27 * k)));
      const col = greens[Math.floor(r() * greens.length)];
      crown.setColorAt(i, col);
      crown2.setColorAt(i, col);
      const e = dir(20 + r() * 70, r() * 360);
      const z = free(e, 0.16) ? 0.07 + r() * 0.15 : 0.0001;
      stone.setMatrixAt(i, m.compose(this.surface(e), q.setFromUnitVectors(UP, e), new THREE.Vector3(z * 1.3, z * 0.8, z * 1.15)));
    }
    w.add(trunk, crown, crown2, stone);
    this.clouds = [];
    for (let i = 0; i < 9; i++) {
      const p = puff(spec.seed + i, 0.7 + (i % 3) * 0.28);
      const a = (i / 9) * Math.PI * 2;
      p.position.set(Math.sin(a) * (7.5 + (i % 2) * 3), R + 0.5 + ((i * 7) % 9), Math.cos(a) * (7.5 + (i % 2) * 3));
      p.userData.x = p.position.x;
      this.clouds.push(p);
      w.add(p);
    }

    if (this.station) this.buildStation();
    else {
      this.buildTower(spec);
      this.buildDome();
      this.buildFlag(spec);
      this.buildSatellite();
      this.buildBackside();
    }
    this.pods = new THREE.Group();
    w.add(this.pods);

    // 영웅들
    w.add(this.player.hero.root);
    this.player.at.copy(dir(27, 6));
    this.player.goal = null;
    this.player.hero.pose = 'idle';
    this.stand(this.player.hero.root, this.player.at);
    this.player.hero.root.scale.setScalar(HERO_SCALE * 1.12);
    const total = Math.round((this.station ? 14 : spec.crowd ? 26 : 13) * (this.quality >= 2 ? 0.6 : 1));
    for (let i = 0; i < total; i++) {
      const hero = new Hero(crowdLook(i));
      hero.root.scale.setScalar(HERO_SCALE * (0.84 + ((i * 5) % 4) * 0.07));
      const puller = !this.station && i < 5;
      const at = puller ? dir(14 + i * 5.4, -58) : dir(26 + ((i * 11) % 26), -28 + ((i * 17) % 70));
      const wk: Walker = { hero, at, goal: null, face: new THREE.Vector3(0, 0, 1), wait: r() * 3, pace: 1.9 + r() * 1.3, herd: i % 3 };
      w.add(hero.root);
      if (puller) {
        hero.pose = 'pull';
        this.pullers.push(wk);
        this.stand(hero.root, at, this.surface(dir(8, -58)).sub(this.surface(at)));
      } else {
        this.crowd.push(wk);
        this.stand(hero.root, at);
      }
    }

    w.traverse((o) => {
      const k = o as THREE.Mesh;
      if (k.isMesh && k.name !== 'ground' && !(k.material as THREE.Material).transparent && !this.isHeroPart(k)) k.castShadow = true;
    });
    this.renderer.shadowMap.needsUpdate = true;
    this.sun.shadow.needsUpdate = true;
    this.lampLight.position.copy(this.surface(dir(24, 30), 4));

    if (opts.founding) {
      this.tower.scale.y = 0.001;
      this.dome.scale.setScalar(0.001);
      this.flag.scale.setScalar(0.001);
      this.walk(this.player, dir(36, -14), () => {
        this.player.hero.pose = 'cheer';
        this.tween(0.5, (k) => this.flag.scale.setScalar(ease(k) || 0.001), () => {
          this.tween(1.3, (k) => {
            this.tower.scale.y = Math.max(0.001, ease(k));
            this.dome.scale.setScalar(Math.max(0.001, ease(clamp(k * 1.5 - 0.5, 0, 1))));
            this.sun.shadow.needsUpdate = true;
          }, () => {
            this.player.hero.pose = 'idle';
            opts.onReady?.();
          });
        });
      });
    } else {
      const root = this.player.hero.root;
      const d = this.player.at.clone();
      if (this.station) root.position.copy(this.surface(d));
      this.tween(0.75, (k) => {
        const drop = (1 - k) ** 2 * 5;
        root.position.copy(this.surface(d, drop));
      }, () => opts.onReady?.());
    }
    this.placeLabels();
    this.cb.onProgress(0);
  }

  private isHeroPart(o: THREE.Object3D) {
    let p: THREE.Object3D | null = o;
    while (p) {
      if (p === this.world) return false;
      if (p.userData.hero) return true;
      p = p.parent;
    }
    return false;
  }

  private buildTower(spec: PlanetSpec) {
    const t = (this.tower = new THREE.Group());
    t.position.y = R * (1 + this.height(UP) * 0.05) - 0.1;
    const steel = lambert('#fbfaf7', { roughness: 0.5 });
    const dark = lambert('#6f86b8');
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.5, 0.4, 32), lambert('#cfdcf2'));
    base.position.y = 0.2;
    t.add(base);
    for (const [x, z] of [[-0.62, -0.42], [0.62, -0.42], [-0.62, 0.42], [0.62, 0.42]]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, TOWER, 8), steel);
      rail.position.set(x, TOWER / 2, z);
      t.add(rail);
    }
    const n = clamp(Math.round(spec.floors), 8, 28);
    const beam = new THREE.InstancedMesh(box(1.3, 0.045, 0.05), dark, n * 2);
    const side = new THREE.InstancedMesh(box(0.05, 0.045, 0.88), dark, n * 2);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const y = 0.9 + (i / (n - 1)) * (TOWER - 1.6);
      beam.setMatrixAt(i * 2, m.makeTranslation(0, y, -0.42));
      beam.setMatrixAt(i * 2 + 1, m.makeTranslation(0, y, 0.42));
      side.setMatrixAt(i * 2, m.makeTranslation(-0.62, y, 0));
      side.setMatrixAt(i * 2 + 1, m.makeTranslation(0.62, y, 0));
    }
    t.add(beam, side);
    const head = new THREE.Mesh(box(1.7, 0.32, 1.2), lambert('#fbfaf7'));
    head.position.y = TOWER + 0.1;
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.07, 10, 28), lambert(ORANGE));
    wheel.position.set(-0.75, TOWER + 0.05, 0.7);
    wheel.name = 'wheel';
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), new THREE.MeshBasicMaterial({ color: '#f3a873' }));
    beacon.position.y = TOWER + 0.42;
    // 갇힌 동료가 기다리는 발판
    const ledge = new THREE.Mesh(box(1.15, 0.1, 0.95), lambert('#fbfaf7'));
    ledge.position.set(1.15, TOWER * 0.78, 0);
    t.add(head, wheel, beacon, ledge);
    this.mate = new Hero({ suit: '#f2bf4e', cape: null, role: 'medic', skin: '#ffdcbc', hair: '#6b4429' });
    this.mate.root.userData.hero = true;
    this.mate.pose = 'wave';
    this.mate.root.position.set(1.2, TOWER * 0.78 + 0.05, 0.1);
    t.add(this.mate.root);

    this.capsule = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.4, 8, 24), lambert('#fbfaf7', { roughness: 0.4 }));
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.435, 0.435, 0.13, 28), lambert(ORANGE));
    band.position.y = -0.2;
    const glass = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 14), lambert('#41557f', { roughness: 0.2 }));
    glass.position.set(0, 0.12, 0.27);
    this.capsule.add(shell, band, glass);
    this.capsule.position.set(0, 1.1, 0.1);
    t.add(this.capsule);

    const ropeMat = lambert('#f6c177');
    this.ropeV = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 8), ropeMat);
    t.add(this.ropeV);

    this.myLight = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.06, 8, 40), new THREE.MeshBasicMaterial({ color: '#f3b27a' }));
    this.myLight.rotation.x = Math.PI / 2;
    this.myLight.visible = false;
    t.add(this.myLight);
    this.world.add(t);
    this.pickables.push({ obj: t, spot: 'elevator' });

    // 도르래에서 대원들 손까지 이어지는 밧줄
    const a = new THREE.Vector3(-1.05, t.position.y + TOWER, 0.7);
    const pts = [a, this.surface(dir(13, -58), 0.5), this.surface(dir(28, -58), 0.46), this.surface(dir(42, -58), 0.44), this.surface(dir(47, -58), 0.03)];
    const path = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    const rope = new THREE.Mesh(new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, 90, 0.05, 8), ropeMat);
    rope.name = 'rope';
    this.world.add(rope);
    this.pickables.push({ obj: rope, spot: 'rope' });
    this.placeCapsule();
  }

  private placeCapsule() {
    if (this.station) return;
    const y = 1.1 + this.progress * (TOWER * 0.78 - 0.75);
    this.capsule.position.y = y;
    if (this.ropeV) {
      const len = TOWER - y - 0.5;
      this.ropeV.scale.y = Math.max(0.01, len);
      this.ropeV.position.set(0, y + 0.5 + len / 2, 0.1);
    }
  }

  private buildDome() {
    const g = (this.dome = new THREE.Group());
    const shell = lambert('#fbfaf7', { roughness: 0.55 });
    const main = new THREE.Mesh(new THREE.SphereGeometry(1.35, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2), shell);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.5, 0.3, 36), lambert('#9fb6de'));
    foot.position.y = 0.05;
    const side = new THREE.Mesh(new THREE.SphereGeometry(0.72, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), shell);
    side.position.set(1.45, 0, -0.35);
    const porch = new THREE.Mesh(box(0.85, 1.05, 0.7), lambert('#cfdcf2'));
    porch.position.set(-0.1, 0.5, 1.15);
    const door = new THREE.Mesh(box(0.55, 0.82, 0.06), lambert(ORANGE));
    door.position.set(-0.1, 0.44, 1.52);
    const lit = new THREE.MeshBasicMaterial({ color: '#f4d9a8' });
    for (const a of [-1.15, -0.72, 0.72, 1.15]) {
      const win = new THREE.Mesh(new THREE.CircleGeometry(0.17, 20), lit);
      const v = new THREE.Vector3(Math.sin(a) * 0.86, 0.5, Math.cos(a) * 0.86).normalize();
      win.position.copy(v.clone().multiplyScalar(1.365));
      win.lookAt(v.clone().multiplyScalar(3));
      g.add(win);
    }
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 10, 0, Math.PI * 2, 0, 0.95), lambert('#fbfaf7', { side: THREE.DoubleSide }));
    dish.position.set(0.25, 1.72, -0.1);
    dish.rotation.set(2.5, 0, 0.5);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.5, 8), lambert('#6f86b8'));
    stem.position.set(0.2, 1.5, -0.1);
    g.add(main, foot, side, porch, door, dish, stem);
    const d = dir(30, 66);
    g.children.forEach((k) => k.position.multiplyScalar(1.2) && k.scale.multiplyScalar(1.2));
    this.stand(g, d, new THREE.Vector3(-0.45, 0, 1));
    this.world.add(g);
    this.pickables.push({ obj: g, spot: 'base' });
  }

  private buildFlag(spec: PlanetSpec) {
    const g = (this.flag = new THREE.Group());
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.75, 8), lambert('#fbfaf7'));
    pole.position.y = 0.85;
    const cloth = new THREE.PlaneGeometry(1.15, 0.62, 12, 1);
    cloth.translate(0.6, 0, 0);
    const tex = textTexture(
      spec.founder
        ? [{ text: spec.founder, size: 62, color: '#fbf3ec', weight: 800 }, { text: '개척', size: 36, color: '#fbe0d0' }]
        : [{ text: '영차', size: 92, color: '#fbf3ec', weight: 800 }],
      360, 194, '#d95a2b',
    );
    const flag = new THREE.Mesh(cloth, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.9 }));
    flag.position.y = 1.4;
    flag.name = 'cloth';
    g.add(pole, flag);
    this.stand(g, dir(42, -20));
    this.world.add(g);
    this.pickables.push({ obj: g, spot: 'flag' });
  }

  private buildSatellite() {
    const g = (this.satellite = new THREE.Group());
    const tex = textTexture([{ text: '오늘도', size: 40, color: '#4a5260', weight: 600 }, { text: '같이 버텨요', size: 62, color: '#262c37', weight: 800 }], 420, 210, '#dfe2e7');
    const panel = new THREE.Mesh(box(2.6, 1.3, 0.1), [
      lambert('#9fb6de'), lambert('#9fb6de'), lambert('#9fb6de'), lambert('#9fb6de'),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.28 }), lambert('#6f86b8'),
    ]);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.7, 16), lambert('#cfdcf2'));
    body.position.set(0, 0.95, 0);
    body.rotation.z = Math.PI / 2;
    for (const x of [-1.05, 1.05]) {
      const wing = new THREE.Mesh(box(1.1, 0.4, 0.04), lambert('#4e78c4', { roughness: 0.35 }));
      wing.position.set(x, 0.95, 0);
      g.add(wing);
    }
    g.add(panel, body);
    g.position.set(-3.3, R + 6.5, -3);
    g.rotation.y = 0.22;
    this.world.add(g);
    this.pickables.push({ obj: g, spot: 'satellite' });
  }

  /** 행성 뒤쪽: 간식 수레, 신고 꽃밭, 돌아가는 로켓 */
  private buildBackside() {
    const w = this.world;
    const cart = new THREE.Group();
    const add = (to: THREE.Group, g: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(g, lambert(color));
      m.position.set(x, y, z);
      to.add(m);
      return m;
    };
    add(cart, box(1.9, 0.8, 1), '#fbfaf7', 0, 0.62, 0);
    add(cart, box(2.05, 0.14, 1.15), '#d9a56a', 0, 1.06, 0);
    for (const x of [-0.82, 0.82]) add(cart, new THREE.CylinderGeometry(0.05, 0.05, 1.2, 8), '#cfdcf2', x, 1.6, 0.4);
    for (let i = 0; i < 6; i++) add(cart, new THREE.CapsuleGeometry(0.19, 0.95, 6, 12).rotateX(Math.PI / 2), i % 2 ? '#fbfaf7' : ORANGE, -0.92 + i * 0.37, 2.24, 0.1);
    for (const x of [-0.6, 0.6]) add(cart, new THREE.CylinderGeometry(0.28, 0.28, 0.12, 20).rotateX(Math.PI / 2), '#41557f', x, 0.28, 0.55);
    for (let i = 0; i < 4; i++) {
      // 붕어빵
      const f = add(cart, new THREE.SphereGeometry(0.16, 14, 10).scale(1.35, 0.7, 0.8), '#c98544', -0.62 + i * 0.41, 1.22, 0.28);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.16, 8).rotateZ(-Math.PI / 2), f.material);
      tail.position.set(-0.24, 0, 0);
      f.add(tail);
    }
    this.stand(cart, dir(32, 135), dir(60, 135));
    w.add(cart);
    this.pickables.push({ obj: cart, spot: 'snack' });
    const cook = new Hero(crowdLook(9));
    cook.root.scale.setScalar(HERO_SCALE);
    cook.pose = 'wave';
    this.stand(cook.root, dir(25.5, 135), dir(60, 135));
    w.add(cook.root);
    this.guides.push(cook);

    this.garden = new THREE.Group();
    w.add(this.garden);
    this.pickables.push({ obj: this.garden, spot: 'garden' });

    const rocket = this.ship.clone();
    rocket.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry = m.geometry.clone();
        m.material = (m.material as THREE.Material).clone();
      }
    });
    const flame = rocket.getObjectByName('flame');
    if (flame) flame.visible = false;
    rocket.scale.setScalar(4.2);
    rocket.quaternion.identity();
    const pad = new THREE.Group();
    add(pad, new THREE.CylinderGeometry(1.25, 1.4, 0.24, 32), '#cfdcf2', 0, 0.08, 0);
    rocket.position.set(0, 1.65, 0);
    pad.add(rocket);
    this.stand(pad, dir(32, -130), dir(60, -130));
    w.add(pad);
    this.pickables.push({ obj: pad, spot: 'rocket' });
  }

  /** 이번 달 생존 신고 횟수만큼 꽃이 핍니다. */
  setGarden(count: number) {
    if (this.station) return;
    disposeTree(this.garden);
    this.garden.clear();
    const colors = ['#f2bf4e', '#e58aa0', '#fbfaf7', '#9a86cf', '#ee7443'];
    for (let i = 0; i < 15; i++) {
      const g = new THREE.Group();
      const live = i < count;
      const stem = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, live ? 0.42 : 0.06, 4, 8), lambert('#6f9f58'));
      stem.position.y = live ? 0.25 : 0.06;
      g.add(stem);
      if (live) {
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          const petal = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 8), lambert(colors[i % 5]));
          petal.position.set(Math.cos(a) * 0.13, 0.62 + Math.sin(a) * 0.13, 0);
          petal.scale.z = 0.6;
          g.add(petal);
        }
        const heart = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), lambert('#a8713c'));
        heart.position.set(0, 0.62, 0.05);
        g.add(heart);
      }
      const d = dir(35 + Math.floor(i / 5) * 5, 180 + (i % 5) * 4.4);
      this.stand(g, d, dir(70, 188));
      this.garden.add(g);
    }
    this.sun.shadow.needsUpdate = true;
  }

  /** 주식 나침반: 우주 관측소 */
  private buildStation() {
    const w = this.world;
    const put = (spot: StationSpot, build: (g: THREE.Group, add: (geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => THREE.Mesh) => void) => {
      const g = new THREE.Group();
      build(g, (geo, color, x, y, z) => {
        const m = new THREE.Mesh(geo, lambert(color));
        m.position.set(x, y, z);
        g.add(m);
        return m;
      });
      const [t0, f0, t, f] = PLACES[spot];
      this.stand(g, dir(t, f), t ? dir(70, f) : undefined);
      if (!t) g.position.y -= 0.1;
      w.add(g);
      this.pickables.push({ obj: g, spot });
      if (t) {
        const h = new Hero(crowdLook(STATION.indexOf(spot) * 3 + 2));
        h.root.scale.setScalar(HERO_SCALE);
        h.pose = 'wave';
        this.stand(h.root, dir(t + 9, f + (f > t0 && f < 90 ? -14 : 14) * 0.6), dir(70, f0));
        w.add(h.root);
        this.guides.push(h);
      }
    };
    const house = (add: (geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => THREE.Mesh, wall: string, roof: string) => {
      add(box(2.1, 1.35, 1.5), wall, 0, 0.7, 0);
      add(new THREE.CapsuleGeometry(0.86, 1.25, 8, 24).rotateZ(Math.PI / 2).scale(1, 0.62, 1), roof, 0, 1.42, 0);
      add(box(0.52, 0.82, 0.12), '#41557f', 0, 0.45, 0.74);
      for (const x of [-0.68, 0.68]) add(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 20).rotateX(Math.PI / 2), '#fbe2ae', x, 0.86, 0.75);
    };

    put('telescope', (g, add) => {
      add(new THREE.CylinderGeometry(1.5, 1.75, 0.9, 36), '#fbfaf7', 0, 0.4, 0);
      add(new THREE.TorusGeometry(1.5, 0.09, 10, 40).rotateX(Math.PI / 2), ORANGE, 0, 0.86, 0);
      add(new THREE.SphereGeometry(1.42, 32, 18, 0, Math.PI * 2, 0, Math.PI / 2), '#9fb6de', 0, 0.88, 0);
      this.scope = new THREE.Group();
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.46, 3.1, 28), lambert('#fbfaf7'));
      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.12, 12, 32).rotateX(Math.PI / 2), lambert(ORANGE));
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.58, 28).rotateX(-Math.PI / 2), lambert('#41557f', { roughness: 0.2 }));
      lip.position.y = 1.55;
      lens.position.y = 1.53;
      const small = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.7, 6, 14), lambert('#6f86b8'));
      small.position.set(0.68, -0.2, 0);
      const tilt = new THREE.Group();
      tilt.add(tube, lip, lens, small);
      tilt.rotation.x = 0.62;
      tilt.position.y = 1.2;
      this.scope.add(tilt);
      this.scope.position.y = 1.35;
      g.add(this.scope);
    });
    put('signal', (g, add) => {
      add(new THREE.CylinderGeometry(0.55, 0.65, 0.2, 24), '#cfdcf2', 0, 0.08, 0);
      add(new THREE.CylinderGeometry(0.1, 0.1, 1.2, 12), '#fbfaf7', 0, 0.7, 0);
      add(box(0.95, 2.0, 0.62), '#41557f', 0, 1.95, 0);
      ['#e0654c', '#f2bf4e', '#7fb566'].forEach((c, i) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 14), new THREE.MeshBasicMaterial({ color: c }));
        m.scale.z = 0.5;
        m.position.set(0, 2.52 - i * 0.57, 0.31);
        g.add(m);
      });
    });
    put('comet', (g, add) => {
      add(new THREE.CylinderGeometry(1.0, 1.15, 0.24, 30), '#fbfaf7', 0, 0.08, 0);
      add(new THREE.TorusGeometry(0.92, 0.07, 10, 34).rotateX(Math.PI / 2), ORANGE, 0, 0.22, 0);
      add(new THREE.CylinderGeometry(0.12, 0.16, 0.9, 12), '#cfdcf2', 0, 0.62, 0);
      const dish = add(new THREE.SphereGeometry(0.78, 28, 12, 0, Math.PI * 2, 0, 1), '#fbfaf7', 0, 1.62, -0.1);
      (dish.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      dish.rotation.x = Math.PI - 0.75;
      add(new THREE.SphereGeometry(0.11, 12, 10), ORANGE, 0, 1.75, 0.32);
      void g;
    });
    put('post', (g, add) => {
      house(add, '#fbfaf7', '#5b8fd6');
      const tex = textTexture([{ text: '공시', size: 110, color: '#2f4372' }], 256, 160, '#fbfaf7');
      const sign = new THREE.Mesh(box(0.95, 0.58, 0.1), new THREE.MeshStandardMaterial({ color: '#fbfaf7' }));
      sign.position.set(0, 1.62, 0.86);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.48), new THREE.MeshBasicMaterial({ map: tex }));
      face.position.set(0, 1.62, 0.92);
      g.add(sign, face);
      add(new THREE.CapsuleGeometry(0.2, 0.42, 6, 16), ORANGE, 1.42, 0.55, 0.3);
      add(box(0.3, 0.06, 0.06), '#41557f', 1.42, 0.68, 0.5);
    });
    put('school', (g, add) => {
      house(add, '#fbe2ae', '#e58aa0');
      const tex = textTexture([{ text: '학교', size: 110, color: '#fbfaf7' }], 256, 160, '#4f8f56');
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.56), new THREE.MeshBasicMaterial({ map: tex }));
      const back = new THREE.Mesh(box(1.02, 0.68, 0.1), lambert('#a87c5b'));
      back.position.set(0, 1.66, 0.86);
      face.position.set(0, 1.66, 0.92);
      g.add(back, face);
      add(new THREE.SphereGeometry(0.17, 14, 10), '#f2bf4e', 0, 2.12, 0);
    });
    put('stars', (g, add) => {
      add(new THREE.SphereGeometry(1.35, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.42, 1), '#a9cb7c', 0, 0, 0);
      this.starSign = new THREE.Group();
      this.starSign.position.set(0, 1.0, 0);
      g.add(this.starSign);
    });
    this.comets = new THREE.Group();
    w.add(this.comets);
  }

  /** 관심 종목 수만큼 별이 이어집니다. */
  setStars(count: number) {
    disposeTree(this.starSign);
    this.starSign.clear();
    const at = [[-0.9, 0.2], [-0.35, 0.85], [0.3, 0.55], [0.85, 1.15], [0.15, 1.6], [-0.7, 1.5], [1.15, 0.35]];
    const n = clamp(count, 0, 7);
    at.forEach(([x, y], i) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(i < n ? 0.17 : 0.09, 14, 10), new THREE.MeshBasicMaterial({ color: i < n ? '#ffd873' : '#dbe5f6' }));
      m.position.set(x, y, 0);
      this.starSign.add(m);
      if (i && i < n) {
        const [px, py] = at[i - 1];
        const len = Math.hypot(x - px, y - py);
        const line = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 6), new THREE.MeshBasicMaterial({ color: '#ffe9b0' }));
        line.position.set((x + px) / 2, (y + py) / 2, 0);
        line.rotation.z = Math.atan2(y - py, x - px) - Math.PI / 2;
        this.starSign.add(line);
      }
    });
  }

  /** 남은 날이 적을수록 혜성이 가까이, 크게 보입니다. */
  setComets(days: number[]) {
    disposeTree(this.comets);
    this.comets.clear();
    days.slice(0, 5).forEach((d, i) => {
      const g = new THREE.Group();
      const near = clamp(1 - d / 150, 0.12, 1);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 14), new THREE.MeshBasicMaterial({ color: '#ffd873' }));
      g.add(head);
      for (let k = 1; k < 6; k++) {
        const t = new THREE.Mesh(new THREE.SphereGeometry(0.36 - k * 0.055, 14, 10), new THREE.MeshBasicMaterial({ color: k < 3 ? '#ffe3a0' : '#fbf1d8' }));
        t.position.set(k * 0.42, k * 0.27, 0);
        g.add(t);
      }
      g.scale.setScalar(0.5 + near * 0.85);
      const a = deg([24, -26, 48, -52, 2][i]);
      const far = 13 - near * 4;
      g.position.set(Math.sin(a) * far * 0.55, R + 5.4 + (1 - near) * 2.2 + (i % 2) * 1.3, Math.cos(a) * far * 0.45);
      g.rotation.y = a;
      this.comets.add(g);
    });
  }

  /** 붕어빵: 모두 수레로 몰려와 신나 합니다. */
  treat() {
    this.party = { at: dir(PLACES.snack[0], PLACES.snack[1]), left: 7 };
    this.crowd.forEach((c) => {
      c.goal = null;
      c.wait = Math.random() * 0.5;
    });
  }

  /** 구조할 때마다 다른 동료가 기다립니다. */
  setMate(n: number) {
    this.mate?.dress(crowdLook(n * 7 + 3));
  }

  /** 매수 이유 캡슐 개수만큼 땅에 꽂힌 보관통을 보여 줍니다. */
  setReasons(count: number) {
    disposeTree(this.pods);
    this.pods.clear();
    const n = Math.min(count, 7);
    for (let i = 0; i <= n; i++) {
      const g = new THREE.Group();
      if (i === n) {
        // 빈 자리 표시
        const hole = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 8, 24), lambert(ORANGE));
        hole.rotation.x = Math.PI / 2;
        hole.position.y = 0.05;
        g.add(hole);
      } else {
        const tube = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.3, 6, 16), lambert('#fbfaf7', { roughness: 0.4 }));
        tube.position.y = 0.28;
        const light = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), new THREE.MeshBasicMaterial({ color: '#f3b27a' }));
        light.position.set(0, 0.4, 0.14);
        g.add(tube, light);
      }
      this.stand(g, dir(46 + (i % 2) * 5, 21 + i * 4.6));
      this.pods.add(g);
    }
    this.pods.userData.hero = false;
    if (!this.pickables.some((p) => p.spot === 'reason')) this.pickables.push({ obj: this.pods, spot: 'reason' });
    else this.pickables.find((p) => p.spot === 'reason')!.obj = this.pods;
    this.sun.shadow.needsUpdate = true;
  }

  /** 내 층 불빛. 0~1 비율, null이면 숨김(마음 보호 모드 포함) */
  setMyFloor(ratio: number | null) {
    if (!this.myLight) return;
    this.myLight.visible = ratio !== null;
    if (ratio !== null) this.myLight.position.y = 0.9 + clamp(ratio, 0, 1) * (TOWER - 1.6);
  }

  private walk(wk: Walker, goal: THREE.Vector3, onArrive?: () => void) {
    wk.goal = goal.clone().normalize();
    wk.onArrive = onArrive;
    wk.hero.pose = 'walk';
  }

  goSpot(spot: Spot, then: () => void) {
    this.turnTo(PLACES[spot][3] || PLACES[spot][1]);
    if (spot === 'satellite' || spot === 'telescope') return then();
    this.walk(this.player, dir(PLACES[spot][0], PLACES[spot][1]), then);
  }
  /** 가까운 쪽으로 돌아 그 장소를 앞에 둡니다. */
  private turnTo(phi: number) {
    const target = deg(Math.abs(phi) < 75 ? phi * 0.3 : phi);
    const turn = Math.PI * 2;
    this.spin = 0;
    this.yawTo = this.yaw + ((((target - this.yaw + Math.PI) % turn) + turn) % turn) - Math.PI;
  }

  startPull() {
    if (!this.spec) return;
    this.pulling = true;
    this.turnTo(0.001);
    this.placeLabels();
    this.walk(this.player, dir(42, -58), () => {
      this.player.hero.pose = 'pull';
      this.player.face.copy(this.surface(dir(8, -58)).sub(this.surface(this.player.at)));
    });
  }
  stopPull() {
    this.pulling = false;
    this.player.hero.pose = 'idle';
    this.player.face.copy(this.toCam());
    this.placeLabels();
  }
  /** 영차 한 번 */
  pull(power = 0.05) {
    if (!this.pulling || this.finishing) return;
    this.progress = Math.min(1, this.progress + power);
    [this.player, ...this.pullers].forEach((p) => (p.hero.strain = 1));
    this.cb.onProgress(this.progress);
    if (this.progress >= 1) this.finishRescue();
  }

  private finishRescue() {
    this.finishing = true;
    const mate = this.mate!;
    const p0 = mate.root.position.clone();
    const seat = new THREE.Vector3(0.1, TOWER * 0.78 + 0.2, 0.55);
    this.tween(0.7, (k) => mate.root.position.lerpVectors(p0, seat, ease(k)), () => {
      this.tween(1.9, (k) => {
        this.progress = 1 - ease(k);
        this.placeCapsule();
        mate.root.position.y = this.capsule.position.y + 0.42;
        mate.root.position.z = 0.55;
      }, () => {
        mate.pose = 'cheer';
        [this.player, ...this.pullers].forEach((p) => (p.hero.pose = 'cheer'));
        this.cb.onRescued();
        this.tween(2.6, () => {}, () => {
          mate.pose = 'wave';
          mate.root.position.copy(p0);
          this.pullers.forEach((p) => (p.hero.pose = 'pull'));
          this.player.hero.pose = this.pulling ? 'pull' : 'idle';
          this.progress = 0;
          this.finishing = false;
          this.placeCapsule();
          this.cb.onProgress(0);
        });
      });
    });
  }

  /** 와글와글: 한 무리는 나를 졸졸 따라오고, 나머지 두 무리는 몰려다닙니다. */
  private stepHerd(dt: number) {
    if ((this.herdWait -= dt) < 0) {
      this.herdWait = 5 + Math.random() * 3;
      const g = Math.floor(Math.random() * 2);
      this.herdGoal[g] = dir(27 + Math.random() * 18, (this.yaw * 180) / Math.PI - 36 + Math.random() * 72);
      this.crowd.forEach((c) => c.herd === g + 1 && (c.wait = Math.random() * 0.9));
    }
    if (this.party && (this.party.left -= dt) < 0) this.party = null;
    const push = new THREE.Vector3();
    const list = this.crowd;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const party = this.finishing && this.progress < 0.05;
      if (!c.goal && (c.wait -= dt) < 0) {
        const home = this.party ? this.party.at : c.herd === 0 ? this.player.at : this.herdGoal[c.herd - 1];
        const a = Math.random() * Math.PI * 2;
        const far = (c.herd === 0 ? 0.2 : 0.06) + Math.random() * 0.18;
        const goal = home.clone().add(new THREE.Vector3(Math.cos(a) * far, 0, Math.sin(a) * far)).normalize();
        if (goal.angleTo(c.at) > 0.13) this.walk(c, goal, () => {
          c.hero.pose = this.party || Math.random() < 0.3 ? 'cheer' : Math.random() < 0.3 ? 'wave' : 'idle';
          c.face.copy(this.toCam()).addScaledVector(this.side(1), Math.random() - 0.5);
        });
        c.wait = c.herd === 0 ? 0.4 + Math.random() * 1.2 : 1.5 + Math.random() * 4;
      }
      // 서로 겹치지 않게 살짝 밀어냅니다.
      for (let j = i + 1; j <= list.length; j++) {
        const o = j === list.length ? this.player : list[j];
        push.subVectors(c.at, o.at);
        const d = push.length();
        const room = o === this.player ? 0.15 : 0.09;
        if (d > 0.0001 && d < room) {
          push.multiplyScalar(((room - d) / d) * Math.min(1, dt * 6));
          c.at.add(push).normalize();
          if (o !== this.player) o.at.sub(push).normalize();
        }
      }
      if (party) c.hero.pose = 'cheer';
      this.stepWalker(c, dt);
      c.hero.update(dt);
    }
    const eye = this.toCam();
    this.clouds.forEach((k, i) => {
      k.position.x = k.userData.x + Math.sin(this.last / 5200 + i) * 0.8;
      // 화면 앞을 가리는 구름은 스르르 작아집니다.
      const ahead = (k.position.x * eye.x + k.position.z * eye.z) / Math.hypot(k.position.x, k.position.z);
      const size = k.scale.x + ((ahead > 0.05 ? 0.001 : 1) - k.scale.x) * Math.min(1, dt * 4);
      k.scale.setScalar(size);
    });
  }

  private stepWalker(wk: Walker, dt: number) {
    if (wk.goal) {
      const ang = wk.at.angleTo(wk.goal);
      const step = (Math.max(wk.pace, (ang * R) / 1.6) * dt) / R;
      const axis = new THREE.Vector3().crossVectors(wk.at, wk.goal);
      if (ang <= step || axis.lengthSq() < 1e-8) {
        wk.at.copy(wk.goal);
        wk.goal = null;
        wk.hero.pose = 'idle';
        const f = wk.onArrive;
        wk.onArrive = undefined;
        if (wk === this.player) wk.face.copy(this.toCam());
        f?.();
      } else {
        axis.normalize();
        // 엘리베이터 기둥을 뚫고 지나가지 않게 살짝 돌아갑니다.
        wk.at.applyAxisAngle(axis, step);
        if (wk.at.y > 0.976) {
          const turn = Math.PI * 2;
          const now = Math.atan2(wk.at.x, wk.at.z);
          const to = Math.atan2(wk.goal.x, wk.goal.z);
          const gap = ((((to - now + Math.PI) % turn) + turn) % turn) - Math.PI;
          const rim = Math.sqrt(1 - 0.976 ** 2);
          const next = now + Math.sign(gap || 1) * Math.min(Math.abs(gap), step / rim);
          const before = wk.at.clone();
          wk.at.set(Math.sin(next) * rim, 0.976, Math.cos(next) * rim).normalize();
          // 목표가 바로 바깥쪽이면 한 걸음 빠져나옵니다.
          if (Math.abs(gap) < 0.05) wk.at.lerp(wk.goal, 0.08).normalize();
          wk.face.subVectors(wk.at, before);
          this.stand(wk.hero.root, wk.at, wk.face);
          return;
        }
        wk.face.crossVectors(axis, wk.at);
      }
    }
    if (this.tweens.length && wk === this.player && !wk.goal && this.view === 'planet' && this.landing()) return;
    this.stand(wk.hero.root, wk.at, wk.face);
  }
  private landing() {
    return this.player.hero.root.position.length() > this.surface(this.player.at, 0.3).length();
  }

  // ── 통신실 ────────────────────────────────────────────────────────────
  enterBase(spec: PlanetSpec, title: string, code: string) {
    this.view = 'base';
    this.pulling = false;
    const s = this.scenes.base;
    this.baseHeroes.forEach((h) => h.dispose());
    this.basePlayer?.dispose();
    disposeTree(this.baseStuff);
    s.clear();
    this.baseStuff = new THREE.Group();
    s.background = new THREE.Color('#3b5088');
    s.add(this.baseStuff);
    const g = this.baseStuff;
    const sun = new THREE.DirectionalLight('#fff1df', 1.7);
    sun.position.set(4, 8, 7);
    g.add(sun, new THREE.HemisphereLight('#ffffff', '#c9b9c4', 2.3), this.stars(300, 5));

    const floor = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.2, 0.2, 48), lambert('#e9c9a0'));
    floor.position.y = -0.1;
    const rug = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.02, 48), lambert('#f6e3c4'));
    rug.position.set(0, 0.01, 0.4);
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.2, 4.6, 48, 1, true, Math.PI * 0.5, Math.PI), lambert('#a9c4ea', { side: THREE.BackSide }));
    wall.position.y = 2.3;
    const trim = new THREE.Mesh(new THREE.CylinderGeometry(6.15, 6.15, 0.09, 48, 1, true, Math.PI * 0.5, Math.PI), lambert(ORANGE, { side: THREE.BackSide }));
    trim.position.y = 0.95;
    g.add(floor, rug, wall, trim);

    const tex = textTexture([{ text: title, size: 104, color: '#f1efeb', weight: 800 }, { text: `${code} 통신실`, size: 50, color: '#c3c9d3', weight: 600 }], 1024, 380, '#3b5088');
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 1.86), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    screen.position.set(0, 2.55, -5.35);
    const frame = new THREE.Mesh(box(5.25, 2.1, 0.12), lambert('#6f86b8'));
    frame.position.set(0, 2.55, -5.45);
    g.add(frame, screen);
    for (const x of [-4.35, 4.35]) {
      const port = new THREE.Mesh(new THREE.CircleGeometry(0.72, 36), new THREE.MeshBasicMaterial({ color: '#2b3a60' }));
      port.position.set(x, 2.5, -3.75);
      port.lookAt(0, 2.5, 0);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.09, 12, 40), lambert('#fbfaf7'));
      rim.position.copy(port.position);
      rim.quaternion.copy(port.quaternion);
      const mini = planetMesh(spec.tone, spec.seed, 0.34, 6, 0.14);
      mini.position.copy(port.position).multiplyScalar(0.985);
      mini.scale.z = 0.15;
      mini.quaternion.copy(port.quaternion);
      g.add(port, rim, mini);
    }
    for (const x of [-2.5, 0, 2.5]) {
      const desk = new THREE.Mesh(box(1.8, 0.72, 0.7), lambert('#fbfaf7'));
      desk.position.set(x, 0.36, -3.7 - (x === 0 ? 0.35 : 0));
      desk.rotation.y = -x * 0.13;
      const panel = new THREE.Mesh(box(1.5, 0.05, 0.42), lambert('#41557f', { roughness: 0.3 }));
      panel.position.copy(desk.position).add(new THREE.Vector3(0, 0.4, 0.06));
      panel.rotation.set(0.25, desk.rotation.y, 0);
      g.add(desk, panel);
      for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(box(0.14, 0.04, 0.1), new THREE.MeshBasicMaterial({ color: i === 1 ? '#e59a66' : '#c6ccd6' }));
        b.position.copy(panel.position).add(new THREE.Vector3(-0.45 + i * 0.3, 0.05, 0.06));
        g.add(b);
      }
    }
    this.baseHeroes = [];
    const seats: [number, number][] = [[-1.5, 0.1], [1.55, 0.15], [-2.5, -0.9], [2.5, -0.85], [-0.8, -1.2], [0.85, -1.25], [-1.75, -2.2], [1.8, -2.2], [0, -2.4], [-3.4, -2], [3.4, -2]];
    seats.slice(0, spec.crowd ? 11 : 6).forEach(([x, z], i) => {
      const h = new Hero(crowdLook(i + 2));
      h.root.scale.setScalar(1.3);
      h.root.position.set(x, 0.02, z);
      h.root.rotation.y = -x * 0.18;
      h.phase = i * 1.7;
      h.pose = i % 4 === 1 ? 'wave' : i % 4 === 3 ? 'cheer' : 'idle';
      g.add(h.root);
      this.baseHeroes.push(h);
    });
    this.basePlayer = new Hero(this.look);
    this.basePlayer.setLamp(this.lampColor);
    this.basePlayer.root.scale.setScalar(1.35);
    this.basePlayer.root.position.set(0, 0.02, 0.75);
    this.basePlayer.root.rotation.y = 0.12;
    g.add(this.basePlayer.root);
    this.placeLabels();
  }

  say() {
    if (!this.basePlayer) return;
    this.basePlayer.pose = 'wave';
    window.setTimeout(() => this.basePlayer && (this.basePlayer.pose = 'idle'), 1500);
  }

  // ── 입력 ──────────────────────────────────────────────────────────────
  private drag: { id: number; x: number; y: number; moved: number } | null = null;
  private onDown = (e: PointerEvent) => {
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    this.canvas.setPointerCapture(e.pointerId);
    this.scrollV = 0;
    this.spin = 0;
  };
  private onMove = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
    d.moved += Math.abs(dx) + Math.abs(dy);
    if (this.view === 'map') {
      const k = 12.4 / this.h;
      this.scrollY = clamp(this.scrollY + dy * k, this.mapBottom, 0);
      this.scrollV = dy * k * 60;
    } else if (this.view === 'planet' && !this.pulling) {
      this.yawTo -= dx * 0.0075;
      this.spin = -dx * 0.0075 * 55;
    } else if (this.view === 'hero') {
      this.mapHero.root.rotation.y += dx * 0.012;
    }
  };
  /** 키보드·버튼으로 돌리기 */
  rotate(by: number) {
    this.spin = 0;
    this.yawTo += by;
  }
  private onUp = (e: PointerEvent) => {
    const d = this.drag;
    this.drag = null;
    if (!d || d.moved > 9) return;
    this.tap(e);
  };
  private onWheel = (e: WheelEvent) => {
    if (this.view !== 'map') return;
    e.preventDefault();
    this.scrollY = clamp(this.scrollY - e.deltaY * 0.008, this.mapBottom, 0);
  };
  private bindInput() {
    const c = this.canvas;
    c.addEventListener('pointerdown', this.onDown);
    c.addEventListener('pointermove', this.onMove);
    c.addEventListener('pointerup', this.onUp);
    c.addEventListener('pointercancel', () => (this.drag = null));
    c.addEventListener('wheel', this.onWheel, { passive: false });
  }
  private unbind() {
    const c = this.canvas;
    c.removeEventListener('pointerdown', this.onDown);
    c.removeEventListener('pointermove', this.onMove);
    c.removeEventListener('pointerup', this.onUp);
    c.removeEventListener('wheel', this.onWheel);
  }
  private tap(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    if (this.view === 'map') {
      const hit = ray.intersectObjects([...this.mapPlanets.values()], true)[0];
      let o: THREE.Object3D | null = hit?.object ?? null;
      while (o && !o.userData.id) o = o.parent;
      if (o) this.cb.onPlanet(o.userData.id as string);
    } else if (this.view === 'planet' && !this.pulling) {
      for (const p of this.pickables) p.obj.userData.spot = p.spot;
      const ground = this.world.getObjectByName('ground')!;
      const hit = ray.intersectObjects([ground, ...this.pickables.map((p) => p.obj)], true)[0];
      if (!hit) return;
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.spot) o = o.parent;
      if (o) this.cb.onSpot(o.userData.spot as Spot);
      else this.walk(this.player, hit.point.clone().normalize());
    }
  }

  /** 느린 기기에서는 해상도 → 대원 수 → 그림자 순으로 가볍게 합니다. */
  private watchSpeed(ms: number) {
    if (this.lockQuality || this.quality >= 3 || this.view !== 'planet' || ms > 1000) return;
    this.frames++;
    if (this.frames <= 40) return;
    this.frameSum += ms;
    if (this.frames < 130) return;
    const avg = this.frameSum / 90;
    this.frames = 0;
    this.frameSum = 0;
    if (avg < 30) return;
    this.quality++;
    if (this.quality === 1) this.resize();
    else if (this.quality === 2) {
      this.crowd.splice(Math.ceil(this.crowd.length * 0.6)).forEach((c) => {
        this.world.remove(c.hero.root);
        c.hero.dispose();
      });
    } else {
      this.sun.castShadow = false;
    }
  }

  // ── 매 프레임 ─────────────────────────────────────────────────────────
  private loop(now: number) {
    this.raf = requestAnimationFrame(this.loop);
    if (document.hidden) return;
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0.016);
    this.watchSpeed(now - this.last);
    this.last = now;
    for (const t of [...this.tweens]) {
      t.t += dt;
      const k = Math.min(1, t.t / t.d);
      t.fn(k);
      if (k >= 1) {
        this.tweens = this.tweens.filter((x) => x !== t);
        t.done?.();
      }
    }
    const cam = this.camera;
    const sec = now / 1000;
    const aspect = this.w / this.h;

    if (this.view === 'map' || this.view === 'hero') {
      if (!this.drag && Math.abs(this.scrollV) > 0.02) {
        this.scrollY = clamp(this.scrollY + this.scrollV * dt, this.mapBottom, 0);
        this.scrollV *= Math.exp(-dt * 4);
      }
      let i = 0;
      this.mapPlanets.forEach((p) => {
        p.getObjectByName('ball')!.rotation.y += dt * (0.08 + (i % 3) * 0.03);
        p.rotation.z = Math.sin(sec * 0.5 + i++) * 0.04;
      });
      this.mapHero.update(dt);
      this.mapCrowd.forEach((h) => (h.root.visible = this.view === 'map') && h.update(dt));
      if (this.view === 'hero') {
        const wide = aspect > 1.15;
        const p = this.hq.position;
        const look = new THREE.Vector3(p.x + (wide ? 0.85 : 0.1), p.y + (wide ? 0.5 : -0.62), 0.55);
        cam.position.lerp(new THREE.Vector3(look.x, look.y + 0.42, wide ? 3.4 : 5.1), Math.min(1, dt * 5));
        cam.lookAt(look.x, look.y, 0.4);
      } else {
        const y = this.scrollY + 0.55;
        cam.position.set(this.zoomX, y + 0.7 * (1 - this.zoom / 6), 15 - this.zoom);
        cam.lookAt(this.zoomX, y, 0);
      }
      this.renderer.render(this.scenes.map, cam);
    } else if (this.view === 'planet') {
      const pl = this.player;
      this.stepWalker(pl, dt);
      pl.hero.update(dt);
      this.mate?.update(dt);
      const pump = [pl, ...this.pullers];
      pump.forEach((p) => (p.hero.strain *= Math.exp(-dt * 4)));
      this.pullers.forEach((p) => p.hero.update(dt));
      this.stepHerd(dt);
      if (!this.finishing) {
        if (this.pulling && this.progress > 0) {
          this.progress = Math.max(0, this.progress - dt * 0.045);
          this.cb.onProgress(this.progress);
        }
        this.placeCapsule();
      }
      const wheel = this.station ? undefined : this.tower.getObjectByName('wheel');
      if (wheel) wheel.rotation.z = this.capsule.position.y * 3;
      const cloth = this.station ? undefined : (this.flag.getObjectByName('cloth') as THREE.Mesh | undefined);
      if (cloth) {
        const a = cloth.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < a.count; i++) a.setZ(i, Math.sin(sec * 3 + a.getX(i) * 4) * 0.07 * a.getX(i));
        a.needsUpdate = true;
      }
      this.satellite.position.y = R + 6.5 + Math.sin(sec * 0.6) * 0.18;
      if (!this.drag && Math.abs(this.spin) > 0.01) {
        this.yawTo += this.spin * dt;
        this.spin *= Math.exp(-dt * 2.6);
      }
      this.yaw += (this.yawTo - this.yaw) * Math.min(1, dt * 7);
      this.scope.rotation.y = this.yaw + Math.sin(sec * 0.25) * 0.5;
      this.comets.children.forEach((k, i) => (k.position.x += Math.sin(sec * 0.7 + i) * 0.002));
      this.guides.forEach((h) => h.update(dt));
      const tall = aspect < 0.8;
      const goal = this.station
        ? tall ? [0, R + 0.1, 24.5, 4.8] : [0, R + 0.5, 18.5, 4.2]
        : this.pulling
        ? tall ? [-1.2, R - 1.2, 24.5, 1.5] : [2.2, R + 2.4, 20, 2.5]
        : tall ? [0, R + 1.5, 23.5, 3.4] : [0, R + 1.3, aspect < 1.15 ? 23 : 21.5, 3];
      const ck = this.reduce ? 1 : Math.min(1, dt * 3.5);
      this.camAt = this.camAt.map((n, i) => n + (goal[i] - n) * ck);
      const [cx, cy, dist, lift] = this.camAt;
      cam.position.set(cx + Math.sin(this.yaw) * dist, cy + lift, Math.cos(this.yaw) * dist);
      cam.lookAt(cx, cy, 0);
      this.renderer.render(this.scenes.planet, cam);
    } else {
      this.baseHeroes.forEach((h) => h.update(dt));
      this.basePlayer?.update(dt);
      const wide = aspect > 1.15;
      cam.position.set(Math.sin(sec * 0.15) * 0.25, wide ? 2.5 : 2.4, wide ? 6.6 : 8.2);
      cam.lookAt(0, wide ? 1.55 : 1.6, -1.6);
      this.renderer.render(this.scenes.base, cam);
    }

    const v = new THREE.Vector3();
    const front = cam.position.clone().normalize();
    for (const { el, pos, normal } of this.labels.values()) {
      const p = pos();
      if (!p) continue;
      v.copy(p).project(cam);
      const off = v.z > 1 || Math.abs(v.x) > 1.25 || Math.abs(v.y) > 1.2 || (normal !== undefined && normal.dot(front) < 0.4);
      el.style.visibility = off ? 'hidden' : 'visible';
      if (!off) {
        const half = el.offsetWidth / 2;
        const x = clamp(((v.x + 1) / 2) * this.w, half + 6, this.w - half - 6);
        el.style.transform = `translate(-50%,0) translate(${x.toFixed(1)}px,${(((1 - v.y) / 2) * this.h).toFixed(1)}px)`;
      }
    }
  }
}
