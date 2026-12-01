import {
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Shape,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

function createLogoGeometry() {
  // Trace the OperatingRoom mark as one contour. The diagonal opening
  // connects the inner and outer edges, so there is no separate hole.
  const logo = new Shape();
  logo.moveTo(72, 0);
  logo.lineTo(245, 0);
  logo.bezierCurveTo(285, 0, 317, 32, 317, 72);
  logo.lineTo(317, 240);
  logo.bezierCurveTo(317, 265, 304, 286, 281, 300);
  logo.lineTo(191, 203);
  logo.lineTo(219, 203);
  logo.bezierCurveTo(235, 203, 245, 190, 245, 175);
  logo.lineTo(245, 106);
  logo.bezierCurveTo(245, 85, 228, 69, 207, 69);
  logo.lineTo(110, 69);
  logo.bezierCurveTo(89, 69, 72, 86, 72, 106);
  logo.lineTo(72, 206);
  logo.bezierCurveTo(72, 226, 89, 242, 110, 242);
  logo.lineTo(161, 242);
  logo.quadraticCurveTo(170, 242, 175, 249);
  logo.lineTo(231, 309);
  logo.lineTo(72, 309);
  logo.bezierCurveTo(32, 309, 0, 278, 0, 239);
  logo.lineTo(0, 72);
  logo.bezierCurveTo(0, 32, 32, 0, 72, 0);

  const geometry = new ExtrudeGeometry(logo, {
    depth: 27,
    bevelThickness: 5,
    bevelSize: 3.5,
    bevelSegments: 5,
    curveSegments: 15,
  });
  geometry.center();
  geometry.rotateX(Math.PI);
  geometry.scale(1 / 158.5, 1 / 158.5, 1 / 158.5);

  // Keep the warm tint on the lower bevel of the same solid contour.
  const positions = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const colors = new Float32Array(positions.count * 3);
  const faceShade = new Color('#203a65');
  const faceLight = new Color('#92b5e0');
  const sideShade = new Color('#1c3158');
  const bevelLight = new Color('#b5ceee');
  const warmEdge = new Color('#edb084');
  const tint = new Color();
  for (let vertex = 0; vertex < positions.count; vertex++) {
    const x = positions.getX(vertex);
    const y = positions.getY(vertex);
    const face = Math.abs(normals.getZ(vertex));
    const bevel = MathUtils.smoothstep(face, .03, .50) * MathUtils.clamp((1 - face) * 3, 0, 1);
    const side = 1 - MathUtils.smoothstep(face, .03, .60);
    const upperLeft = MathUtils.clamp(.40 + (y - x) * .38, 0, 1);
    const lowerRight = MathUtils.smoothstep(x * .63 - y * .52, .27, .98);
    tint.copy(faceShade).lerp(faceLight, upperLeft);
    tint.lerp(sideShade, side * .58);
    tint.lerp(bevelLight, bevel * .54);
    tint.lerp(warmEdge, lowerRight * (bevel * .76 + side * .16));
    tint.toArray(colors, vertex * 3);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

export function mountLoginLogo(host: HTMLDivElement, motion: MediaQueryList) {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  } catch {
    return;
  }

  const scene = new Scene();
  const studio = new RoomEnvironment();
  const reflections = new PMREMGenerator(renderer);
  const environment = reflections.fromScene(studio, 0.04, 0.1, 100, { size: 128 });
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.68;
  reflections.dispose();
  studio.dispose();

  const camera = new PerspectiveCamera(32, 1, 0.1, 25);
  camera.position.z = 4.45;
  const geometry = createLogoGeometry();
  const material = new MeshPhysicalMaterial({
    vertexColors: true,
    metalness: 0.23,
    roughness: 0.32,
    clearcoat: 0.86,
    clearcoatRoughness: 0.24,
  });
  const logo = new Mesh(geometry, material);
  const tilt = new Group();
  tilt.rotation.x = 0.19;
  tilt.add(logo);
  scene.add(tilt, new HemisphereLight('#c7ddff', '#31426c', 0.85));

  const key = new DirectionalLight('#e5f2ff', 1.25);
  key.position.set(-3, 4, 6);
  const rim = new DirectionalLight('#8fbaff', 1.75);
  rim.position.set(2.5, 2, -4);
  const fill = new DirectionalLight('#d1def8', 0.26);
  fill.position.set(1, -3, 4);
  const edgeLight = new DirectionalLight('#ffd2af', 0.46);
  edgeLight.position.set(5, -3, 1);
  scene.add(key, rim, fill, edgeLight);

  let frame = 0;
  let startTime = 0;
  let visible = false;
  const initialAngle = -0.35;
  const canvas = renderer.domElement;
  host.append(canvas);

  function render(time: number) {
    startTime ||= time;
    logo.rotation.y = initialAngle + ((time - startTime) / 14000) * 2 * Math.PI;
    renderer.render(scene, camera);
    frame = requestAnimationFrame(render);
  }

  function syncAnimation() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (visible && motion.matches) {
      frame = requestAnimationFrame(render);
    } else if (!motion.matches) {
      startTime = 0;
      logo.rotation.y = initialAngle;
      renderer.render(scene, camera);
    }
  }

  const viewport = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncAnimation();
  });
  viewport.observe(host);
  const resize = new ResizeObserver(([{ contentRect }]) => {
    if (!contentRect.width || !contentRect.height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 3));
    renderer.setSize(contentRect.width, contentRect.height, false);
    logo.rotation.y = frame ? logo.rotation.y : initialAngle;
    renderer.render(scene, camera);
    host.dataset.logoReady = '';
  });
  resize.observe(host);
  motion.addEventListener('change', syncAnimation);

  return () => {
    cancelAnimationFrame(frame);
    viewport.disconnect();
    resize.disconnect();
    motion.removeEventListener('change', syncAnimation);
    geometry.dispose();
    material.dispose();
    environment.dispose();
    renderer.dispose();
    canvas.remove();
    delete host.dataset.logoReady;
  };
}
