/**
 * 꼬마 우주대원 — 큰 헬멧, 짧은 팔다리, 통통한 우주복. 모든 도형은 코드로 직접 만든 자체 디자인입니다.
 * 떼로 몰려다녀도 가볍도록 부위를 합쳐 한 명당 메시를 5~6개만 씁니다.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Role = 'pilot' | 'mechanic' | 'comms' | 'medic';
export interface HeroLook {
  suit: string;
  cape: string | null;
  role: Role;
  skin: string;
  hair: string;
}

export const SUITS = ['#f07f5a', '#5b8fd6', '#f2bf4e', '#7fb566', '#e58aa0', '#9a86cf'];
export const CAPES = ['#d9483b', '#3f62b0', '#f0a93a', '#4f8f56'];
const SKINS = ['#ffdcbc', '#f3c199', '#d99b6c', '#a86c48'];
const HAIRS = ['#3a2a22', '#6b4429', '#1f1c20', '#b9793a'];
const ROLES: Role[] = ['pilot', 'mechanic', 'comms', 'medic'];

export function crowdLook(i: number): HeroLook {
  return {
    suit: SUITS[(i * 5 + 1) % SUITS.length],
    cape: i % 3 === 0 ? CAPES[i % CAPES.length] : null,
    role: ROLES[(i * 3) % 4],
    skin: SKINS[(i * 7) % 4],
    hair: HAIRS[(i * 5 + 2) % 4],
  };
}

const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide });
const shadowGeo = new THREE.CircleGeometry(0.27, 20).rotateX(-Math.PI / 2);
const shadowMat = new THREE.MeshBasicMaterial({ color: '#25304a', transparent: true, opacity: 0.24, depthWrite: false });
const lampGeo = new THREE.SphereGeometry(0.075, 14, 10);

type Part = [THREE.BufferGeometry, string];
const c = new THREE.Color();
function merge(parts: Part[]) {
  const list = parts.map(([g, color]) => {
    const n = g.index ? g.toNonIndexed() : g;
    c.set(color);
    const col = new Float32Array(n.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
    n.setAttribute('color', new THREE.BufferAttribute(col, 3));
    n.deleteAttribute('uv');
    return n;
  });
  const out = mergeGeometries(list)!;
  list.forEach((g) => g.dispose());
  return out;
}
const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, d = 12) =>
  new THREE.SphereGeometry(r, d, Math.round(d * 0.7)).scale(sx, sy, sz).translate(x, y, z);

export class Hero {
  root = new THREE.Group();
  body = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private cape: THREE.Mesh | null = null;
  private capeBase: Float32Array | null = null;
  private lamp = new THREE.Mesh(lampGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  private own: THREE.BufferGeometry[] = [];
  phase = Math.random() * 6;
  pose: 'idle' | 'walk' | 'pull' | 'wave' | 'cheer' = 'idle';
  strain = 0;

  constructor(look: HeroLook) {
    this.root.userData.hero = true;
    this.lamp.position.set(0, 1.12, 0);
    this.lamp.visible = false;
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.015;
    this.root.add(this.body, shadow);
    this.dress(look);
  }

  dispose() {
    this.own.forEach((g) => g.dispose());
    this.own = [];
  }

  dress(look: HeroLook) {
    this.dispose();
    this.body.clear();
    [this.legL, this.legR, this.armL, this.armR].forEach((g) => g.clear());
    const mesh = (parts: Part[], to: THREE.Object3D) => {
      const g = merge(parts);
      this.own.push(g);
      const m = new THREE.Mesh(g, material);
      to.add(m);
      return m;
    };
    const white = '#fbfaf7';
    const ink = '#2f3344';
    const { suit, skin, hair } = look;
    const parts: Part[] = [
      // 통통한 몸통과 배
      [ball(0.215, 0, 0.32, 0, 1, 0.98, 0.92, 16), suit],
      [ball(0.13, 0, 0.3, 0.1, 1, 0.92, 0.82), white],
      [new THREE.TorusGeometry(0.15, 0.05, 6, 16).rotateX(Math.PI / 2).translate(0, 0.49, 0), white],
      [ball(0.15, 0, 0.36, -0.19, 1, 1.05, 0.62), white],
      // 얼굴
      [ball(0.262, 0, 0.74, 0.005, 1.04, 0.95, 1, 18), skin],
      [new THREE.SphereGeometry(0.276, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.4).rotateX(-0.32).translate(0, 0.75, -0.005), hair],
      [ball(0.08, -0.1, 0.905, 0.185, 1.25, 0.62, 0.7), hair],
      [ball(0.085, 0.05, 0.915, 0.185, 1.3, 0.62, 0.7), hair],
      [ball(0.04, -0.105, 0.735, 0.24, 0.82, 1.2, 0.5, 10), ink],
      [ball(0.04, 0.105, 0.735, 0.24, 0.82, 1.2, 0.5, 10), ink],
      [ball(0.0135, -0.092, 0.757, 0.262, 1, 1, 0.6, 8), '#ffffff'],
      [ball(0.0135, 0.118, 0.757, 0.262, 1, 1, 0.6, 8), '#ffffff'],
      [ball(0.036, -0.17, 0.668, 0.198, 1.2, 0.72, 0.5, 8), '#f2938a'],
      [ball(0.036, 0.17, 0.668, 0.198, 1.2, 0.72, 0.5, 8), '#f2938a'],
      [new THREE.TorusGeometry(0.036, 0.0095, 6, 12, Math.PI).rotateZ(Math.PI).translate(0, 0.668, 0.262), '#a3443c'],
      // 앞이 트인 커다란 헬멧
      [new THREE.SphereGeometry(0.355, 24, 15, Math.PI * 0.5 + 0.86, Math.PI * 2 - 1.72).scale(1, 0.98, 1).translate(0, 0.745, -0.025), white],
      [new THREE.TorusGeometry(0.265, 0.032, 7, 26).scale(1.02, 1.1, 1).translate(0, 0.745, 0.205), white],
      [ball(0.105, -0.345, 0.73, -0.01, 0.55, 1, 1), suit],
      [ball(0.105, 0.345, 0.73, -0.01, 0.55, 1, 1), suit],
      [new THREE.TorusGeometry(0.352, 0.026, 6, 18, Math.PI * 0.72).rotateZ(Math.PI * 0.14).rotateY(Math.PI / 2).translate(0, 0.75, -0.03), suit],
    ];
    if (look.role === 'comms') {
      parts.push([new THREE.CylinderGeometry(0.013, 0.013, 0.2, 6).translate(0.2, 1.13, -0.05), ink]);
      parts.push([ball(0.055, 0.2, 1.25, -0.05), '#f2bf4e']);
    } else if (look.role === 'medic') {
      parts.push([new THREE.BoxGeometry(0.1, 0.034, 0.03).translate(0, 0.32, 0.205), '#d9483b']);
      parts.push([new THREE.BoxGeometry(0.034, 0.1, 0.03).translate(0, 0.32, 0.205), '#d9483b']);
    } else if (look.role === 'pilot') {
      for (const x of [-0.105, 0.105]) {
        parts.push([new THREE.TorusGeometry(0.078, 0.026, 8, 18).rotateX(-0.75).translate(x, 1.0, 0.18), ink]);
        parts.push([ball(0.07, x, 1.0, 0.175, 1, 0.8, 0.5), '#9cc3ea']);
      }
    } else {
      parts.push([ball(0.05, 0, 0.32, 0.2, 1, 1, 0.5), '#f2bf4e']);
      parts.push([new THREE.CapsuleGeometry(0.03, 0.2, 4, 8).rotateZ(0.7).translate(0.05, 0.42, -0.31), '#8c95a6']);
      parts.push([new THREE.TorusGeometry(0.05, 0.022, 8, 14, 4.6).translate(-0.045, 0.53, -0.31), '#8c95a6']);
    }
    mesh(parts, this.body);

    for (const [leg, x] of [[this.legL, -0.1], [this.legR, 0.1]] as const) {
      leg.position.set(x, 0.17, 0);
      mesh([[ball(0.088, 0, -0.03, 0, 1, 0.95, 1, 12), suit], [ball(0.1, 0, -0.105, 0.028, 1, 0.66, 1.25, 12), ink]], leg);
      this.body.add(leg);
    }
    for (const [arm, x] of [[this.armL, -0.2], [this.armR, 0.2]] as const) {
      arm.position.set(x, 0.41, 0);
      mesh([[new THREE.CapsuleGeometry(0.066, 0.07, 6, 12).translate(0, -0.075, 0), suit], [ball(0.078, 0, -0.17, 0, 1, 1, 1, 12), white]], arm);
      this.body.add(arm);
    }

    this.cape = null;
    this.capeBase = null;
    if (look.cape) {
      const g = new THREE.PlaneGeometry(0.42, 0.38, 6, 6).translate(0, -0.19, 0);
      c.set(look.cape);
      const col = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      this.own.push(g);
      this.cape = new THREE.Mesh(g, material);
      this.cape.position.set(0, 0.5, -0.2);
      this.body.add(this.cape);
      this.capeBase = Float32Array.from(g.attributes.position.array);
    }
    this.body.add(this.lamp);
  }

  setLamp(color: string | null) {
    this.lamp.visible = Boolean(color);
    if (color) (this.lamp.material as THREE.MeshBasicMaterial).color.set(color);
  }

  update(dt: number) {
    const { legL, legR, armL, armR, body } = this;
    const speed = this.pose === 'walk' ? 13 : this.pose === 'pull' ? 4 : this.pose === 'cheer' ? 9 : 3;
    this.phase += dt * speed;
    const s = Math.sin(this.phase);
    const k = Math.min(1, dt * 14);
    const to = (g: THREE.Object3D, x: number, z = 0) => {
      g.rotation.x += (x - g.rotation.x) * k;
      g.rotation.z += (z - g.rotation.z) * k;
    };
    let y = 0;
    let lean = 0;
    let roll = 0;
    let sq = 1;
    if (this.pose === 'walk') {
      // 뒤뚱뒤뚱 통통
      to(legL, s * 0.95); to(legR, -s * 0.95); to(armL, -s * 0.9, -0.55); to(armR, s * 0.9, 0.55);
      y = Math.abs(s) * 0.085;
      roll = Math.cos(this.phase) * 0.13;
      lean = 0.12;
      sq = 0.95 + Math.abs(s) * 0.1;
    } else if (this.pose === 'pull') {
      const p = this.strain;
      to(legL, -0.5 - p * 0.35); to(legR, 0.4 + p * 0.3);
      to(armL, -1.45 + p * 0.25, 0.3); to(armR, -1.45 + p * 0.25, -0.3);
      lean = -0.14 - p * 0.42 + s * 0.02;
      sq = 1 - p * 0.1;
    } else if (this.pose === 'wave') {
      to(legL, 0); to(legR, 0); to(armL, 0, -0.4); to(armR, 0, 2.5 + Math.sin(this.phase * 2.6) * 0.45);
      roll = Math.sin(this.phase * 1.3) * 0.07;
    } else if (this.pose === 'cheer') {
      to(legL, 0.2); to(legR, -0.2); to(armL, 0, -2.6); to(armR, 0, 2.6);
      y = Math.abs(s) * 0.26;
      sq = 0.9 + Math.abs(s) * 0.2;
    } else {
      to(legL, 0); to(legR, 0); to(armL, 0, -0.4 - s * 0.06); to(armR, 0, 0.4 + s * 0.06);
      sq = 1 + s * 0.022;
    }
    const f = Math.min(1, dt * 24);
    body.position.y += (y - body.position.y) * f;
    body.rotation.x += (lean - body.rotation.x) * k;
    body.rotation.z += (roll - body.rotation.z) * k;
    body.scale.y += (sq - body.scale.y) * f;
    body.scale.x = body.scale.z = 1 / Math.sqrt(body.scale.y);

    if (this.cape && this.capeBase) {
      const attr = this.cape.geometry.attributes.position as THREE.BufferAttribute;
      const flow = this.pose === 'walk' ? 0.26 : 0.1;
      for (let i = 0; i < attr.count; i++) {
        const d = -this.capeBase[i * 3 + 1] / 0.38;
        attr.setX(i, this.capeBase[i * 3] * (0.62 + d * 0.62));
        attr.setZ(i, -d * flow - 0.03 + Math.sin(this.phase * 0.8 + d * 4) * 0.03 * d);
      }
      attr.needsUpdate = true;
      this.cape.geometry.computeVertexNormals();
    }
  }
}
