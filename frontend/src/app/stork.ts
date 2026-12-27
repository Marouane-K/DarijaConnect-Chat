import {
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from 'three';

// Bellarj, la cigogne du Chellah : un modèle fait de formes simples, sans fichier 3D à télécharger.
export type Pose = 'idle' | 'wave' | 'listen' | 'think' | 'talk' | 'point' | 'show';

export interface Mood {
  pose: Pose;
  flying: boolean;
  direction: number; // vers où elle vole ou montre : -1 à gauche, 1 à droite
  look: { x: number; y: number }; // regard, de -1 à 1
  level: number; // force de la voix, de 0 à 1
  paper?: { image: string; color: string }; // document tenu, avec le dessin du service
  still?: boolean; // mouvements réduits
}

export interface Stork {
  resize(width: number, height: number): void;
  draw(seconds: number, mood: Mood): void;
  dispose(): void;
}

const COLORS = { plume: '#fffaf0', noir: '#1f2a2b', corail: '#e2562f', fez: '#b3261e', cuir: '#9a5a2b', or: '#e9ac3c', vert: '#0d5c46' };

const REST = { wingL: 0.08, wingR: 0.08, foldL: 0, foldR: 0, pitch: 0, roll: 0, headTurn: 0, headTilt: 0, headPitch: 0, neck: 0, leg: 0, beak: 0, paper: 0, crouch: 0, yaw: 0.58 };
type Joints = typeof REST;

const POSES: Record<Pose, Partial<Joints>> = {
  idle: {},
  wave: { wingR: 2.5, headTilt: 0.16, roll: -0.05 },
  listen: { wingL: 2.05, foldL: 0.9, headTilt: -0.3, headTurn: 0.25, neck: 0.12, roll: 0.06 },
  think: { wingR: 1.0, foldR: 1.5, headTilt: 0.22, headPitch: -0.28, headTurn: -0.3 },
  talk: { wingR: 0.55, wingL: 0.4 },
  point: { headTurn: 0, neck: 0.05 },
  show: { wingR: 0.85, foldR: 0.5, paper: 1, headTilt: 0.08 },
};

export function createStork(canvas: HTMLCanvasElement): Stork {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 1.75));
  const scene = new Scene();
  const camera = new PerspectiveCamera(25.5, 1, 0.1, 40);
  camera.position.set(0, 2.4, 11.5);
  camera.lookAt(0, 2.06, 0);

  const sun = new DirectionalLight('#fff3dc', 2.6);
  sun.position.set(-3, 5, 6);
  const rim = new DirectionalLight('#ffc46b', 1.7);
  rim.position.set(4, 3, -5);
  scene.add(new HemisphereLight('#ffffff', '#d9a066', 1.25), new AmbientLight('#ffffff', 0.35), sun, rim);

  const matte = (color: string, roughness = 0.75) => new MeshStandardMaterial({ color, roughness });
  const white = matte(COLORS.plume, 0.9);
  const black = matte(COLORS.noir, 0.6);
  const coral = matte(COLORS.corail, 0.45);
  const gold = new MeshStandardMaterial({ color: COLORS.or, roughness: 0.35, metalness: 0.35 });
  const leather = matte(COLORS.cuir, 0.7);
  const ball = new SphereGeometry(1, 32, 24);

  const add = (parent: Object3D, geometry: Mesh['geometry'], material: Material, position: [number, number, number], scale: [number, number, number] = [1, 1, 1], rotation: [number, number, number] = [0, 0, 0]) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    mesh.rotation.set(...rotation);
    parent.add(mesh);
    return mesh;
  };
  const group = (parent: Object3D, x = 0, y = 0, z = 0) => {
    const g = new Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  const shadow = add(scene, new CircleGeometry(0.95, 40), new MeshBasicMaterial({ color: '#06281f', transparent: true, opacity: 0.2, depthWrite: false }), [0, 0.01, 0], [1, 0.62, 1], [-Math.PI / 2, 0, 0]);
  const bird = group(scene);
  const torso = group(bird, 0, 1.55, 0);

  // Corps, queue et ventre
  add(torso, ball, white, [0, 0.05, 0], [0.62, 0.72, 0.7], [0.25, 0, 0]);
  add(torso, ball, white, [0, -0.05, -0.5], [0.42, 0.4, 0.5], [0.55, 0, 0]);
  for (const x of [-0.17, 0, 0.17]) add(torso, ball, black, [x, -0.2, -0.95], [0.12, 0.07, 0.38], [-0.5, x * 1.4, 0]);

  // Selham vert bordé d'or, ouvert devant
  const cape = new Group();
  cape.position.set(0, 0.07, 0);
  cape.rotation.x = 0.2;
  cape.scale.set(0.69, 0.78, 0.76);
  torso.add(cape);
  const cloth = new MeshStandardMaterial({ color: COLORS.vert, roughness: 0.8, side: DoubleSide });
  const open = 0.42;
  add(cape, new SphereGeometry(1, 48, 24, Math.PI / 2 + open, Math.PI * 2 - open * 2, 0.32, 1.35), cloth, [0, 0, 0]);
  const edge = (from: number, to: number, at: (k: number) => Vector3) =>
    add(cape, new TubeGeometry(new CatmullRomCurve3(Array.from({ length: 24 }, (_, i) => at(from + ((to - from) * i) / 23))), 48, 0.028, 8), gold, [0, 0, 0]);
  const on = (theta: number, a: number) => new Vector3(Math.sin(theta) * Math.sin(a), Math.cos(theta), Math.sin(theta) * Math.cos(a)).multiplyScalar(1.01);
  edge(open, Math.PI * 2 - open, (a) => on(1.67, a));
  for (const side of [-1, 1]) edge(0.32, 1.67, (theta) => on(theta, side * open));
  add(torso, ball, gold, [0, 0.68, 0.36], [0.075, 0.075, 0.05]);

  // Sacoche marocaine, avec l'étoile du logo
  const strap = add(torso, new TorusGeometry(0.76, 0.035, 10, 56), leather, [0, 0.06, 0.02], [1, 1, 1]);
  strap.rotation.set(0, Math.PI / 2, 0.75, 'ZXY');
  const bag = group(torso, 0.5, -0.45, 0.42);
  bag.rotation.set(0, 0.55, -0.06);
  add(bag, new BoxGeometry(0.56, 0.46, 0.2, 1, 1, 1), leather, [0, 0, 0]);
  add(bag, new BoxGeometry(0.6, 0.25, 0.24), matte('#b36c36', 0.65), [0, 0.13, 0.01]);
  add(bag, new ExtrudeGeometry(star(0.13, 0.093), { depth: 0.03, bevelEnabled: false }), gold, [0, 0.02, 0.13]);

  // Cou : des boules rapprochées qui suivent la tête
  const neck = Array.from({ length: 16 }, (_, i) => add(bird, ball, white, [0, 0, 0], [1, 1, 1].map(() => 0.27 - i * 0.006) as [number, number, number]));

  // Tête
  const head = group(bird, 0, 3.22, 0.3);
  add(head, ball, white, [0, 0, 0], [0.54, 0.52, 0.53]);
  const blush = new MeshStandardMaterial({ color: '#f6a78c', roughness: 1, transparent: true, opacity: 0.75 });
  const eyes: Group[] = [];
  const pupils: Group[] = [];
  for (const side of [-1, 1]) {
    add(head, ball, black, [side * 0.245, 0.09, 0.385], [0.175, 0.2, 0.12], [0, side * 0.5, side * -0.15]);
    const eye = group(head, side * 0.262, 0.1, 0.46);
    eye.rotation.y = side * 0.42;
    add(eye, ball, matte('#ffffff', 0.3), [0, 0, 0], [0.125, 0.145, 0.07]);
    const pupil = group(eye, 0, 0, 0.055);
    add(pupil, ball, matte('#241510', 0.2), [0, 0, 0], [0.077, 0.09, 0.03]);
    add(pupil, ball, new MeshBasicMaterial({ color: '#ffffff' }), [-0.025, 0.035, 0.024], [0.025, 0.025, 0.012]);
    eyes.push(eye);
    pupils.push(pupil);
    add(head, ball, blush, [side * 0.36, -0.13, 0.33], [0.1, 0.065, 0.05], [0, side * 0.8, 0]);
  }
  // Bec en deux parties : la partie basse s'ouvre avec la voix
  const cone = new ConeGeometry(0.185, 1.3, 32);
  cone.translate(0, 0.65, 0);
  const top = group(head, 0, -0.07, 0.42);
  add(top, cone, coral, [0, 0, 0], [1, 1, 0.62], [Math.PI / 2, 0, 0]);
  const bottom = group(head, 0, -0.12, 0.42);
  add(bottom, cone, matte('#c94420', 0.5), [0, 0, 0], [0.82, 0.86, 0.45], [Math.PI / 2, 0, 0]);

  // Tarbouche et son gland
  const fez = group(head, 0.03, 0.4, -0.05);
  fez.rotation.set(-0.12, 0, -0.14);
  add(fez, new CylinderGeometry(0.25, 0.335, 0.4, 36), matte(COLORS.fez, 0.85), [0, 0.17, 0]);
  add(fez, new CylinderGeometry(0.337, 0.342, 0.05, 36), gold, [0, 0, 0]);
  const tassel = group(fez, 0, 0.38, 0);
  tassel.rotation.y = -2.2;
  add(tassel, ball, black, [0, 0, 0], [0.04, 0.03, 0.04]);
  add(tassel, new CylinderGeometry(0.012, 0.012, 0.3, 8), black, [0.14, -0.01, 0.02], [1, 1, 1], [0, 0, Math.PI / 2]);
  const thread = group(tassel, 0.28, 0, 0.03);
  add(thread, new CylinderGeometry(0.014, 0.014, 0.2, 8), black, [0, -0.1, 0]);
  add(thread, new CylinderGeometry(0.03, 0.055, 0.17, 12), black, [0, -0.26, 0]);

  // Ailes : un bras blanc et des plumes noires, avec un pli au milieu
  const wing = (side: number) => {
    const shoulder = group(torso, side * 0.56, 0.42, 0.05);
    add(shoulder, ball, white, [side * 0.03, -0.27, 0], [0.17, 0.42, 0.36]);
    const hand = group(shoulder, side * 0.04, -0.52, 0);
    add(hand, ball, white, [0, -0.08, -0.04], [0.14, 0.28, 0.33]);
    [-0.27, -0.13, 0.01, 0.15].forEach((z, i) => add(hand, ball, black, [0, -0.33 - (i === 1 || i === 2 ? 0.05 : 0), z], [0.06, 0.34, 0.1], [z * -0.9, 0, 0]));
    return { shoulder, hand };
  };
  const left = wing(1);
  const right = wing(-1);

  // Pattes, un peu plus longues que nature
  const leg = (side: number) => {
    const hip = group(bird, side * 0.23, 1.06, -0.02);
    add(hip, ball, white, [0, 0, 0], [0.19, 0.26, 0.21]);
    add(hip, new CylinderGeometry(0.042, 0.042, 0.5, 12), coral, [0, -0.4, 0]);
    const knee = group(hip, 0, -0.62, 0);
    add(knee, ball, coral, [0, 0, 0], [0.065, 0.065, 0.065]);
    add(knee, new CylinderGeometry(0.038, 0.038, 0.4, 12), coral, [0, -0.2, 0]);
    const toe = new CapsuleGeometry(0.036, 0.22, 6, 10);
    for (const a of [-0.5, 0, 0.5]) add(knee, toe, coral, [Math.sin(a) * 0.13, -0.405, Math.cos(a) * 0.13], [1, 1, 1], [Math.PI / 2, 0, -a]);
    return { hip, knee };
  };
  const legs = [leg(-1), leg(1)];

  // Document tenu dans l'aile
  const paper = group(bird, -0.98, 1.72, 0.72);
  const cover = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 });
  add(paper, new BoxGeometry(0.72, 0.94, 0.05), cover, [0, 0, 0]);
  let shown = '';

  const now: Joints = { ...REST };
  let blinkAt = 2;
  let swing = 0;
  let swingSpeed = 0;
  let yawBefore = REST.yaw;
  let flight = 0;
  let last = 0;

  return {
    resize(width, height) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    },

    draw(t, mood) {
      const dt = Math.min(0.08, Math.max(0, t - last));
      last = t;
      const goal: Joints = { ...REST, ...POSES[mood.pose] };
      const calm = mood.still ? 0 : 1;
      if (mood.pose === 'wave') goal.wingR += Math.sin(t * 9) * 0.38 * calm;
      if (mood.pose === 'point') {
        goal[mood.direction > 0 ? 'wingL' : 'wingR'] = 1.55 + Math.sin(t * 5) * 0.08 * calm;
        goal.headTurn = mood.direction * 0.45;
      }
      if (mood.pose === 'think') goal.headTilt += Math.sin(t * 1.7) * 0.08 * calm;
      if (mood.level > 0.02) {
        goal.beak = 0.1 + mood.level * 0.55;
        goal.headPitch += (Math.sin(t * 6.3) * 0.05 + mood.level * -0.08) * calm;
        goal.wingR += Math.max(0, Math.sin(t * 2.6)) * 0.45 * calm * (mood.pose === 'show' ? 0 : 1);
        goal.wingL += Math.max(0, Math.sin(t * 2.1 + 2)) * 0.35 * calm;
      }
      // De temps en temps, elle se tient sur une patte, comme les vraies.
      if (mood.pose === 'idle' && calm && t % 14 > 8) goal.leg = 1;

      flight += ((mood.flying ? 1 : 0) - flight) * Math.min(1, dt * 7);
      const flap = Math.sin(t * 15);
      const ease = Math.min(1, dt * 8);
      for (const key of Object.keys(now) as (keyof Joints)[]) now[key] += (goal[key] - now[key]) * (key === 'beak' ? Math.min(1, dt * 24) : ease);

      const breathe = Math.sin(t * 2.1) * 0.018 * calm;
      const yaw = (now.yaw + mood.look.x * 0.3) * (1 - flight) + mood.direction * 1.05 * flight;
      const roll = now.roll - mood.direction * 0.12 * flight;
      bird.rotation.set(0.42 * flight, yaw, roll);
      bird.position.y = 0.35 * flight + flap * -0.09 * flight;
      torso.position.y = 1.55 + breathe;
      torso.rotation.x = now.pitch + 0.3 * flight;

      left.shoulder.rotation.z = now.wingL * (1 - flight) + (1.5 + flap * 0.75) * flight;
      right.shoulder.rotation.z = -(now.wingR * (1 - flight) + (1.5 + flap * 0.75) * flight);
      left.hand.rotation.z = now.foldL * (1 - flight) + flap * 0.4 * flight;
      right.hand.rotation.z = -(now.foldR * (1 - flight) + flap * 0.4 * flight);
      const reach = 1 + flight * 0.35;
      left.shoulder.scale.set(1, reach, 1);
      right.shoulder.scale.set(1, reach, 1);
      right.shoulder.rotation.x = -0.5 * now.paper;

      head.position.set(now.neck * 0.5 + roll * -0.6, 3.22 + breathe * 1.6 - 0.35 * flight, 0.3 + 0.5 * flight);
      head.rotation.set(now.headPitch - mood.look.y * 0.22 - 0.35 * flight, now.headTurn + mood.look.x * 0.4 * (1 - flight) - 0.12, now.headTilt);
      const base = new Vector3(0, 2.1 + breathe, 0.1);
      const end = head.position.clone().add(new Vector3(0, -0.28, -0.08));
      const bend = new Vector3(0, 2.62, 0.5 + 0.1 * flight);
      neck.forEach((part, i) => {
        const k = i / (neck.length - 1);
        part.position.set(0, 0, 0).addScaledVector(base, (1 - k) ** 2).addScaledVector(bend, 2 * k * (1 - k)).addScaledVector(end, k * k);
      });
      top.rotation.x = -now.beak * 0.35;
      bottom.rotation.x = now.beak * 0.8;

      if (t > blinkAt) blinkAt = t + 2.2 + ((t * 7919) % 1) * 3.4;
      const closing = calm ? Math.max(0, 1 - Math.abs(blinkAt - t - 0.09) / 0.09) : 0;
      eyes.forEach((e) => (e.scale.y = 1 - closing * 0.92));
      pupils.forEach((p) => p.position.set(mood.look.x * 0.035, mood.look.y * 0.04, 0.055));

      // Le gland du tarbouche a de l'inertie.
      swingSpeed += (-swing * 60 - swingSpeed * 5 - ((yaw - yawBefore) / Math.max(dt, 0.001)) * 6 + flap * 20 * flight) * dt;
      swing = Math.max(-1.1, Math.min(1.1, swing + swingSpeed * dt));
      yawBefore = yaw;
      thread.rotation.z = swing * calm;

      legs[0].hip.rotation.x = 1.15 * flight - now.leg * 0.9;
      legs[0].knee.rotation.x = now.leg * 2.0 + 0.2 * flight;
      legs[1].hip.rotation.x = 1.15 * flight;
      legs[1].knee.rotation.x = 0.2 * flight;
      shadow.scale.setScalar(1 - flight);
      shadow.scale.y *= 0.62;

      paper.visible = now.paper > 0.03;
      paper.scale.setScalar(Math.max(0.01, now.paper));
      paper.rotation.set(-0.12, 0.05 - yaw + Math.sin(t * 1.4) * 0.12 * calm, 0.1);
      if (mood.paper && shown !== mood.paper.image) {
        shown = mood.paper.image;
        cover.map?.dispose();
        cover.map = drawPaper(mood.paper);
        cover.needsUpdate = true;
      }
      renderer.render(scene, camera);
    },

    dispose() {
      scene.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        (o.material as Material).dispose();
      });
      cover.map?.dispose();
      renderer.dispose();
    },
  };
}

function star(outer: number, inner: number): Shape {
  const shape = new Shape();
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    const r = i % 2 ? inner * 0.98 : outer;
    shape[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r);
  }
  return shape;
}

// Couverture simple avec le dessin du service. Volontairement différente d'un vrai document officiel.
function drawPaper({ image, color }: { image: string; color: string }): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 288;
  canvas.height = 376;
  const c = canvas.getContext('2d')!;
  c.fillStyle = new Color(color).getStyle();
  c.fillRect(0, 0, 288, 376);
  c.strokeStyle = '#f2c46d';
  c.lineWidth = 7;
  c.strokeRect(17, 17, 254, 342);
  c.lineWidth = 6;
  for (const y of [288, 314]) {
    c.beginPath();
    c.moveTo(74, y);
    c.lineTo(y === 288 ? 214 : 176, y);
    c.stroke();
  }
  c.fillStyle = '#fff4dc';
  c.fillRect(38, 40, 212, 224);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const picture = new Image();
  picture.onload = () => {
    c.drawImage(picture, 46, 54, 196, 196);
    texture.needsUpdate = true;
  };
  picture.src = image;
  return texture;
}
