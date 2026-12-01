/* AVO hero: a live 3D take on the logo's orbit. Chrome and neon rings, satellites riding
 * them, the AV mark floating in the middle and a field of stars. It follows the cursor,
 * spins when dragged with a mouse (with inertia) and drifts as you scroll.
 * Loads three.js only after the page has painted, and only when WebGL is available and
 * the visitor hasn't asked for reduced motion or data saving. Otherwise the still stays. */
const hero = document.querySelector('.hero');
const canvas = document.getElementById('hero-canvas');
const capture = new URLSearchParams(location.search).has('capture-still');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const conn = navigator.connection || {};
const slow = conn.saveData || /(^|-)(2g|3g)$/.test(conn.effectiveType || '');

const force = new URLSearchParams(location.search).has('force3d');

// a real GPU is needed: software WebGL (SwiftShader, llvmpipe, no-GPU laptops and test
// robots) would turn every frame into a long CPU task, so those keep the still frame
function webglOK() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    if (force) return true;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch (e) { return false; }
}

async function start() {
  const THREE = await import('../vendor/three.module.min.js');
  const { RoomEnvironment } = await import('../vendor/RoomEnvironment.js');
  const small = innerWidth < 700;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: capture, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.75 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0, 10);

  const world = new THREE.Group(); scene.add(world);
  const orbit = new THREE.Group(); world.add(orbit);

  const BLUE = 0x2E8BFF, VIOLET = 0x8B6CFF;
  const chrome = new THREE.MeshPhysicalMaterial({ color: 0xd9e0ef, metalness: 1, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.3 });
  const darkChrome = new THREE.MeshPhysicalMaterial({ color: 0x1b2140, metalness: 1, roughness: 0.22, clearcoat: 1, envMapIntensity: 1.1 });

  // the logo's sweeping ellipse, as a chrome ring tilted toward the viewer
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.085, 48, 280), chrome);
  ringA.scale.set(1.42, 1, 1);
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(2.62, 0.02, 16, 320), new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, toneMapped: false }));
  ringB.scale.set(1.45, 1, 1);
  const ringC = new THREE.Mesh(new THREE.TorusGeometry(1.92, 0.014, 16, 300), new THREE.MeshBasicMaterial({ color: VIOLET, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, toneMapped: false }));
  ringC.scale.set(1.5, 1, 1);
  const ringD = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.05, 32, 220), darkChrome);
  ringD.scale.set(1.15, 0.82, 1);
  orbit.add(ringA, ringB, ringC);
  ringD.rotation.set(0.5, 0.9, 0.2); world.add(ringD);
  orbit.rotation.set(1.12, 0.12, -0.22);

  // satellites that ride the rings
  const sats = [];
  const satGeo = new THREE.SphereGeometry(0.14, 40, 40);
  [[ringA, 2.25 * 1.42, 2.25, 0.16, chrome], [ringB, 2.62 * 1.45, 2.62, -0.11, null], [ringC, 1.92 * 1.5, 1.92, 0.21, null]].forEach(([ring, ax, ay, speed, mat], i) => {
    const m = mat || new THREE.MeshBasicMaterial({ color: i === 1 ? 0x9fd0ff : 0xc9b8ff, toneMapped: false });
    const s = new THREE.Mesh(i === 0 ? satGeo : new THREE.SphereGeometry(0.07, 24, 24), m);
    orbit.add(s); sats.push({ s, ax, ay, speed, t: i * 2.1 });
  });

  // soft glow sprites, drawn on a canvas so no extra files are needed
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const glow = (color, size, opacity) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); sp.scale.set(size, size, 1); return sp; };
  const core = glow(BLUE, 5.4, 0.55); world.add(core);
  const core2 = glow(VIOLET, 3.6, 0.45); core2.position.set(0.6, -0.4, -0.5); world.add(core2);
  sats.forEach(({ s }, i) => { if (i) s.add(glow(i === 1 ? BLUE : VIOLET, 0.9, 0.9)); });

  // the AV mark, floating at the centre
  const markTex = await new THREE.TextureLoader().loadAsync(new URL('../img/mark-light-362.png', import.meta.url).href);
  markTex.colorSpace = THREE.SRGBColorSpace; markTex.anisotropy = 4;
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.5 * 225 / 362), new THREE.MeshBasicMaterial({ map: markTex, transparent: true, depthWrite: false, toneMapped: false }));
  const markBack = mark.clone(); markBack.material = mark.material.clone(); markBack.material.color = new THREE.Color(BLUE); markBack.material.opacity = 0.35; markBack.position.z = -0.08; markBack.scale.setScalar(1.03);
  const markGroup = new THREE.Group(); markGroup.add(markBack, mark); world.add(markGroup);

  // stars
  const N = small ? 500 : 1100;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const palette = [new THREE.Color(0x7db8ff), new THREE.Color(0xb9a6ff), new THREE.Color(0xffffff), new THREE.Color(0x2e8bff)];
  for (let i = 0; i < N; i++) {
    const r = 4.5 + Math.random() * 9, th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
    pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.sin(ph) * Math.sin(th) * 0.7, r * Math.cos(ph) - 3], i * 3);
    const c = palette[i % palette.length]; col.set([c.r, c.g, c.b], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ size: small ? 0.05 : 0.04, map: glowTex, vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  scene.add(stars);

  const keyA = new THREE.PointLight(BLUE, 40, 20); keyA.position.set(-4, 3, 4); scene.add(keyA);
  const keyB = new THREE.PointLight(VIOLET, 40, 20); keyB.position.set(4, -3, 3); scene.add(keyB);

  // layout: sit to the right of the headline on wide screens, centred above it on phones
  let W = 1, H = 1, baseX = 0, baseY = 0, baseScale = 1;
  const layout = () => {
    const r = canvas.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height);
    if (capture) { W = 1200; H = 900; }
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    const visH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z, visW = visH * camera.aspect;
    const wide = innerWidth >= 1100 && !capture;
    baseX = wide ? visW * 0.265 : 0; baseY = wide ? 0 : visH * 0.02;
    baseScale = wide ? Math.min(1, visW / 18) : Math.min(1.05, visW / 7.9);
    world.position.set(baseX, baseY, 0); world.scale.setScalar(baseScale);
  };
  layout();
  new ResizeObserver(layout).observe(canvas);

  // input: cursor steering, mouse drag spin with inertia, scroll drift
  let tx = 0, ty = 0, cx = 0, cy = 0, spin = 0, vel = 0, dragging = false, lastX = 0, scrollK = 0;
  hero.addEventListener('pointermove', (e) => {
    const r = hero.getBoundingClientRect();
    tx = ((e.clientX - r.left) / r.width - 0.5) * 2; ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
    if (dragging) { const dx = e.clientX - lastX; lastX = e.clientX; vel = dx * 0.006; spin += vel; }
  });
  hero.addEventListener('pointerleave', () => { tx = 0; ty = 0; dragging = false; });
  hero.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('a, button')) return;
    dragging = true; lastX = e.clientX; hero.classList.add('is-dragging');
  });
  addEventListener('pointerup', () => { dragging = false; hero.classList.remove('is-dragging'); });
  addEventListener('scroll', () => { scrollK = Math.min(1, scrollY / Math.max(1, hero.offsetHeight)); }, { passive: true });

  let visible = true, running = false, last = performance.now(), t = 0;
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; loop(); }).observe(hero);
  document.addEventListener('visibilitychange', loop);

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    cx += (tx - cx) * Math.min(1, dt * 3); cy += (ty - cy) * Math.min(1, dt * 3);
    if (!dragging) { vel *= Math.pow(0.04, dt); spin += vel; }
    orbit.rotation.z = -0.22 + t * 0.12 + spin;
    ringD.rotation.y = 0.9 - t * 0.18 - spin * 0.6;
    ringB.rotation.z = Math.sin(t * 0.4) * 0.05;
    sats.forEach((o) => { o.t += dt * o.speed * 3; o.s.position.set(Math.cos(o.t) * o.ax, Math.sin(o.t) * o.ay, 0); });
    world.rotation.y = cx * 0.35 + scrollK * 0.6;
    world.rotation.x = cy * 0.22 - scrollK * 0.25;
    world.position.y = baseY + Math.sin(t * 0.8) * 0.08 + scrollK * 1.2;
    markGroup.position.y = Math.sin(t * 1.1) * 0.12;
    markGroup.rotation.y = -cx * 0.25 + Math.sin(t * 0.5) * 0.08;
    markGroup.rotation.x = -cy * 0.12;
    core.material.opacity = 0.5 + Math.sin(t * 1.6) * 0.08;
    stars.rotation.y = t * 0.015 + cx * 0.05; stars.rotation.x = cy * 0.03;
    renderer.render(scene, camera);
  }
  function tick(now) { if (!running) return; frame(now); if (visible && !document.hidden) requestAnimationFrame(tick); else running = false; }
  function loop() { if (!running && visible && !document.hidden) { running = true; last = performance.now(); requestAnimationFrame(tick); } }

  if (capture) { for (let i = 0; i < 3; i++) frame(performance.now() + i * 16); window.__still = canvas.toDataURL('image/png'); document.documentElement.dataset.still = 'ready'; return; }
  frame(performance.now());
  hero.classList.add('is-3d');
  loop();
}

if (hero && canvas && (capture || ((force || (!reduce && !slow)) && webglOK()))) {
  const go = () => setTimeout(() => start().catch((e) => { hero.classList.remove('is-3d'); console.warn('3D hero unavailable', e && e.message); }), capture ? 0 : 350);
  if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
}
