// Club Room Digital Twin — Lab 03 (010123219 Digital Twin and AI)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CameraRig } from './cameras.js';
import { Devices } from './devices.js';
import { setupPicking } from './picking.js';
import { Labels } from './labels.js';
import plan from './data/floorplan.json';
import './style.css';

const $ = (id) => document.getElementById(id);
const canvas = $('viewport');

// ======================================================================
// 1) Renderer + แสง (Lab ข้อ 1)
// ======================================================================
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;   // สีบนจอถูกต้อง ไม่ซีด
renderer.toneMapping = THREE.ACESFilmicToneMapping; // คุมแสงจ้าไม่ให้ขาวโพลน
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;       // three r187 เอา PCFSoftShadowMap ออกแล้ว (ดู README)

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; // IBL

const hemi = new THREE.HemisphereLight('#cfe3ff', '#3a2c20', 0.3);
scene.add(hemi);

// แดดส่องเข้าทางหน้าต่างฝั่งเหนือ (แกน -Z) พร้อมเงา
const sun = new THREE.DirectionalLight('#fff1d6', 2.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0005;  // แก้ shadow acne (สไลด์หน้า 9)
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 3;      // ขอบเงานุ่มขึ้น แทน PCFSoftShadowMap
sun.shadow.camera.layers.enable(1); // เพดานที่ซ่อนจากกล้อง (layer 1) ยังบังแดดได้
scene.add(sun, sun.target);

// ======================================================================
// 2) กล้อง + ตัวควบคุม (Lab ข้อ 3)
// ======================================================================
const persp = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 200);
persp.position.set(6, 9, 11);
const controls = new OrbitControls(persp, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.49;
controls.target.set(0, 0.8, 0);
const rig = new CameraRig(controls, window.innerWidth / window.innerHeight);

// กล้องแผนที่ย่อ มองจากด้านบน (สไลด์หน้า 6: setViewport + setScissor)
const pipCam = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
pipCam.position.set(0, 30, 0.0001);
pipCam.lookAt(0, 0, 0);
let pipOn = false;

// ======================================================================
// 3) โหลดโมเดลห้อง + จัดศูนย์กลางด้วย Box3 (Lab ข้อ 2)
// ======================================================================
const labels = new Labels($('labels'));
let room = null;
let devices = null;
let ceiling = null;
let roomTop = 3;
const lampLights = [];

new GLTFLoader().load(
  '/models/club-room.glb',
  (gltf) => {
    room = gltf.scene;

    // ปรับขนาดด้วย Box3: ให้ความกว้างห้อง (รวมผนัง) เท่ากับขนาดจริงที่วัดจากแปลน
    // ไม่ย่อเหลือ 2 ม. เพราะ Digital Twin ต้องใช้สเกลเมตรจริง (1 หน่วย = 1 เมตร)
    const REAL_WIDTH = plan.room.w + plan.room.wall * 2; // 9.3 ม.
    const raw = new THREE.Box3().setFromObject(room).getSize(new THREE.Vector3());
    const scale = REAL_WIDTH / raw.x;
    room.scale.setScalar(scale);
    room.updateMatrixWorld(true);

    // ปรับกึ่งกลางด้วย Box3: ศูนย์กลางห้องไปอยู่ที่ (0, 0) แนวนอน พื้นอยู่ที่ y = 0
    const box = new THREE.Box3().setFromObject(room);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    room.position.set(-center.x, -box.min.y - 0.05 * scale, -center.z);
    console.info(`Box3 calibration: scale ×${scale.toFixed(3)}, room ${size.x.toFixed(2)} × ${size.z.toFixed(2)} m`);
    room.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    scene.add(room);
    room.updateMatrixWorld(true);

    roomTop = size.y - 0.15;
    ceiling = room.getObjectByName('Ceiling');
    setupSun(size);
    addLampLights();

    devices = new Devices(room, lampLights);
    devices.daylight = $('daylight').value / 100;
    rig.setRoom(size, doorwayView());
    rig.setMode('orbit');
    persp.position.copy(rig.defaultOrbit().pos);
    pipCam.left = -size.x / 2 - 0.4; pipCam.right = size.x / 2 + 0.4;
    pipCam.top = size.z / 2 + 0.4; pipCam.bottom = -size.z / 2 - 0.4;
    pipCam.updateProjectionMatrix();

    addLabels();
    setupPicking(canvas, () => rig.active, room, select);
    $('loading').classList.add('done');
  },
  (e) => { if (e.total) $('loading-pct').textContent = `${Math.round((e.loaded / e.total) * 100)}%`; },
  (err) => { $('loading').textContent = 'โหลดโมเดลไม่สำเร็จ'; console.error(err); }
);

function setupSun(size) {
  sun.position.set(-2, 6.5, -size.z / 2 - 5);
  sun.target.position.set(0.5, 0, 0.5);
  const cam = sun.shadow.camera;
  const half = Math.max(size.x, size.z) / 2 + 1;
  Object.assign(cam, { left: -half, right: half, top: half, bottom: -half, near: 0.5, far: 40 });
  cam.updateProjectionMatrix();
}

function addLampLights() {
  room.traverse((o) => {
    if (/^CeilingLight_\d+$/.test(o.name)) {
      const light = new THREE.PointLight('#fff3dc', 14, 8, 2);
      light.position.set(0, -0.2, 0);
      o.add(light);
      lampLights.push(light);
    }
  });
}

// มุมกล้องตอนเพิ่งเดินเข้าประตู: ระดับสายตา 1.6 ม. มองเข้ากลางห้อง
function doorwayView() {
  const door = room.getObjectByName('Door_01');
  if (!door) return null;
  const hinge = door.getWorldPosition(new THREE.Vector3());
  return {
    eye: new THREE.Vector3(hinge.x + 0.5, 1.6, hinge.z - 0.7),
    look: new THREE.Vector3(hinge.x + 1.6, 1.2, hinge.z - 5),
  };
}

// ======================================================================
// 4) ป้ายข้อมูลลอยบนวัตถุ (Lab ข้อ 3)
// ======================================================================
function addLabels() {
  const d = devices;
  labels.add(room.getObjectByName('PortableAC'),
    () => `แอร์ · ${d.ac.temp.toFixed(1)}°C · ${d.ac.on ? `เปิด ${d.ac.setpoint}°C` : 'ปิด'}`,
    () => (d.ac.on ? '' : 'warm'));
  labels.add(room.getObjectByName('ChristmasTree'),
    () => `ไฟต้นคริสต์มาส · ${d.tree.on ? 'เปิด' : 'ปิด'}`, () => (d.tree.on ? '' : 'off'));
  labels.add(room.getObjectByName('Door_01'),
    () => `ประตู · ${d.door.open ? 'เปิด' : 'ปิด'}`, () => (d.door.open ? 'warm' : ''));
  labels.add(room.getObjectByName('LightSwitch'),
    () => `สวิตช์ไฟ · ${d.lights.on ? 'เปิด' : 'ปิด'}`, () => (d.lights.on ? '' : 'off'));
}

// ======================================================================
// 5) เลือกวัตถุ + การ์ดข้อมูล + กล้องเลื่อนไปหา (Lab ข้อ 3-4)
// ======================================================================
const planLabels = Object.fromEntries(plan.items.map((i) => [i.name, i.label.replace(/\s*\(.*?\)\s*$/, '')]));
const fixtureLabels = { Door_01: 'ประตูห้อง', LightSwitch: 'สวิตช์ไฟข้างประตู' };
let selected = null;
let highlight = null;

function kindOf(o) {
  const n = o.name;
  if (n === 'Door_01') return 'door';
  if (n === 'LightSwitch') return 'switch';
  if (/^CeilingLight_/.test(n)) return 'lamp';
  if (/^Curtain_/.test(n)) return 'curtain';
  if (n === 'PortableAC') return 'ac';
  if (n === 'ChristmasTree') return 'tree';
  if (/^Locker_/.test(n)) return 'locker';
  if (n === 'Cabinet_File') return 'drawer';
  return 'item';
}

function titleOf(o) {
  const n = o.name;
  if (planLabels[n]) return planLabels[n];
  if (fixtureLabels[n]) return fixtureLabels[n];
  if (/^CeilingLight_/.test(n)) return `โคมไฟเพดาน ${n.split('_')[1]}`;
  const m = n.match(/^Curtain_[NS]_(\d+)_([LR])$/);
  if (m) return `ผ้าม่าน หน้าต่าง ${Number(m[1])} (${m[2] === 'L' ? 'ซ้าย' : 'ขวา'})`;
  return n;
}

function actionsOf(o) {
  const d = devices;
  switch (kindOf(o)) {
    case 'door': return [[d.door.open ? 'ปิดประตู' : 'เปิดประตู', () => d.toggleDoor()]];
    case 'switch':
    case 'lamp': return [[d.lights.on ? 'ปิดไฟ' : 'เปิดไฟ', () => d.toggleLights()]];
    case 'curtain': {
      const id = o.name.split('_')[2];
      const open = d.curtains.some((c) => c.open && c.node.name.includes(`_${id}_`));
      return [[open ? 'ปิดม่านบานนี้' : 'เปิดม่านบานนี้', () => d.setCurtains(!open, id)],
        ['เปิดม่านทุกบาน', () => d.setCurtains(true)], ['ปิดม่านทุกบาน', () => d.setCurtains(false)]];
    }
    case 'ac': return [[d.ac.on ? 'ปิดแอร์' : 'เปิดแอร์', () => d.toggleAC()],
      ['−1°C', () => d.changeSetpoint(-1)], ['+1°C', () => d.changeSetpoint(1)]];
    case 'tree': return [[d.tree.on ? 'ปิดไฟ' : 'เปิดไฟ', () => d.toggleTree()]];
    case 'locker': {
      const l = d.lockers.find((x) => x.node === o);
      return [[l?.open ? 'ปิดตู้' : 'เปิดตู้', () => d.toggleLocker(o.name)]];
    }
    case 'drawer': return [[d.drawer?.open ? 'ปิดลิ้นชัก' : 'ดึงลิ้นชักบนสุด', () => d.toggleDrawer()]];
    default: return [];
  }
}

function statusOf(o) {
  const d = devices;
  switch (kindOf(o)) {
    case 'door': return `สถานะ: ${d.door.open ? 'เปิดอยู่' : 'ปิดอยู่'} · บานพับฝั่งซ้าย ผลักเข้า`;
    case 'switch':
    case 'lamp': return `ไฟเพดาน 6 ดวง: ${d.lights.on ? 'เปิด' : 'ปิด'}`;
    case 'curtain': return `ม่าน: ${d.curtains.find((c) => c.node === o)?.open ? 'เปิดอยู่' : 'ปิดอยู่'}`;
    case 'ac': return `อุณหภูมิห้อง ${d.ac.temp.toFixed(1)}°C · ตั้งไว้ ${d.ac.setpoint}°C · ${d.ac.on ? 'กำลังทำงาน' : 'ปิดอยู่'}`;
    case 'tree': return `ไฟประดับ: ${d.tree.on ? 'เปิด (กะพริบ)' : 'ปิด'}`;
    case 'locker': return `บานตู้: ${d.lockers.find((x) => x.node === o)?.open ? 'เปิด' : 'ปิด'}`;
    case 'drawer': return `ลิ้นชักบนสุด: ${d.drawer?.open ? 'ดึงออกมา' : 'ปิดอยู่'}`;
    default: return '';
  }
}

function select(obj) {
  if (highlight) { scene.remove(highlight); highlight.dispose(); highlight = null; }
  selected = obj;
  const info = $('info');
  if (!obj) { info.hidden = true; return; }

  highlight = new THREE.BoxHelper(obj, 0x2fc4a8);
  scene.add(highlight);

  const box = new THREE.Box3().setFromObject(obj);
  const s = box.getSize(new THREE.Vector3());
  $('info-title').textContent = titleOf(obj);
  $('info-meta').textContent = `${obj.name} · ${s.x.toFixed(2)} × ${s.z.toFixed(2)} × สูง ${s.y.toFixed(2)} ม.`;
  renderActions();
  info.hidden = false;
  rig.focusOn(box);
}

function renderActions() {
  if (!selected) return;
  $('info-status').textContent = statusOf(selected);
  const wrap = $('info-actions');
  wrap.replaceChildren(...actionsOf(selected).map(([label, fn]) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.addEventListener('click', () => { fn(); renderActions(); });
    return b;
  }));
}

$('info-close').addEventListener('click', () => select(null));
document.querySelectorAll('#focus-list button').forEach((b) => {
  b.addEventListener('click', () => { if (room) select(room.getObjectByName(b.dataset.focus)); });
});

// ======================================================================
// 6) แผงควบคุม
// ======================================================================
document.querySelectorAll('#cam-modes button').forEach((b) => {
  b.addEventListener('click', () => {
    rig.setMode(b.dataset.mode);
    document.querySelectorAll('#cam-modes button').forEach((x) => x.classList.toggle('on', x === b));
  });
});
$('pip').addEventListener('change', (e) => { pipOn = e.target.checked; });
$('btn-lights').addEventListener('click', () => { devices?.toggleLights(); renderActions(); });
$('btn-curtains').addEventListener('click', () => { devices?.setCurtains(!devices.curtainsOpen()); renderActions(); });
$('btn-door').addEventListener('click', () => { devices?.toggleDoor(); renderActions(); });
$('btn-ac').addEventListener('click', () => { devices?.toggleAC(); renderActions(); });
$('btn-tree').addEventListener('click', () => { devices?.toggleTree(); renderActions(); });
$('daylight').addEventListener('input', (e) => {
  $('day-val').textContent = `${e.target.value}%`;
  if (devices) devices.daylight = e.target.value / 100;
});
$('exposure').addEventListener('input', (e) => {
  renderer.toneMappingExposure = e.target.value / 100;
  $('exp-val').textContent = (e.target.value / 100).toFixed(1);
});
$('panel-toggle').addEventListener('click', (e) => {
  const closed = $('panel').classList.toggle('closed');
  e.currentTarget.setAttribute('aria-expanded', String(!closed));
});
if (window.innerWidth <= 720) $('panel').classList.add('closed');

function syncPanel() {
  const d = devices;
  const set = (id, text, on) => {
    const el = $(id);
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle('on', on);
  };
  set('btn-lights', `ไฟในห้อง: ${d.lights.on ? 'เปิด' : 'ปิด'}`, d.lights.on);
  set('btn-curtains', `ม่าน: ${d.curtainsOpen() ? 'เปิดอยู่' : 'ปิดอยู่'}`, d.curtainsOpen());
  set('btn-door', `ประตู: ${d.door.open ? 'เปิด' : 'ปิด'}`, d.door.open);
  set('btn-ac', `แอร์: ${d.ac.on ? 'เปิด' : 'ปิด'}`, d.ac.on);
  set('btn-tree', `ไฟต้นคริสต์มาส: ${d.tree.on ? 'เปิด' : 'ปิด'}`, d.tree.on);
  $('room-temp').textContent = `${d.ac.temp.toFixed(1)}°C`;
  $('ac-set').textContent = `${d.ac.setpoint}°C`;
  $('out-temp').textContent = `${d.outdoorTemp().toFixed(1)}°C`;
}

// แสงข้างนอก 0 (กลางคืน) – 1 (กลางวันแดดจัด)
const nightBg = new THREE.Color('#07090d');
const dayBg = new THREE.Color('#1c2533');
scene.background = new THREE.Color();
function applyDaylight(v) {
  sun.intensity = 3.2 * v;
  hemi.intensity = 0.06 + 0.3 * v;
  scene.environmentIntensity = 0.04 + 0.3 * v;
  scene.background.copy(nightBg).lerp(dayBg, v);
}

// ======================================================================
// 7) ปรับขนาดตามจอ + วาดภาพทุกเฟรม
// ======================================================================
function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  rig.resize(w / h);
  renderer.setSize(w, h, false);
}
window.addEventListener('resize', onResize);

const timer = new THREE.Timer();
let shownStatus = '';
renderer.setAnimationLoop(() => {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.1);
  rig.update();
  controls.update();

  if (devices) {
    devices.update(dt);
    applyDaylight(devices.daylight);
    syncPanel();
    if (selected) {
      const st = statusOf(selected);
      if (st !== shownStatus) { shownStatus = st; renderActions(); }
      highlight?.update();
    }
  }

  // ซ่อนเพดานจากกล้องเมื่อมองจากด้านบน (ย้ายไป layer 1 แต่ยังบังแดดได้)
  const cam = rig.active;
  if (ceiling) ceiling.layers.set(cam.isOrthographicCamera || cam.position.y > roomTop ? 1 : 0);

  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setViewport(0, 0, w, h);
  renderer.render(scene, cam);
  labels.update(cam, w, h);

  // แผนที่ย่อมุมซ้ายบน ใต้ชื่อเว็บ (viewport นับพิกัด y จากขอบล่างจอ)
  if (pipOn && room) {
    const pw = Math.min(240, w * 0.35);
    const ph = (pw * (pipCam.top - pipCam.bottom)) / (pipCam.right - pipCam.left);
    const x = 14;
    const y = h - 90 - ph;
    if (ceiling) ceiling.layers.set(1);
    renderer.setScissorTest(true);
    renderer.setViewport(x, y, pw, ph);
    renderer.setScissor(x, y, pw, ph);
    renderer.render(scene, pipCam);
    renderer.setScissorTest(false);
  }
});
