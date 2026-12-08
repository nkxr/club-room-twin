// Club Room Digital Twin — Lab 03 (010123219 Digital Twin and AI)
// ขั้นที่ 1: ตั้งค่าตัววาดภาพ แสง และโหลดโมเดลห้องจากงานสัปดาห์ 2
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import './style.css';

const canvas = document.getElementById('viewport');
const loadingEl = document.getElementById('loading');
const loadingPct = document.getElementById('loading-pct');

// ---------- 1) Renderer (Lab ข้อ 1) ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // จำกัดไว้ที่ 2 เท่า กันจอความละเอียดสูงทำให้ช้า
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;          // สีที่แสดงบนจอถูกต้อง ไม่ซีด
renderer.toneMapping = THREE.ACESFilmicToneMapping;        // คุมแสงจ้าไม่ให้ขาวโพลน
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;  // three r187 เอา PCFSoftShadowMap ออกแล้ว (ดู README)

// ---------- 2) Scene + แสงสภาพแวดล้อม (IBL) ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color('#0d1015');

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35; // ห้องชมรมค่อนข้างมืด เลยลดแสงสะท้อนรอบทิศลง

// ---------- 3) Camera + OrbitControls ----------
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(6, 9, 11);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.49; // ไม่ให้กล้องมุดลงใต้พื้น
controls.target.set(0, 1, 0);

// ---------- 4) แสงในห้อง ----------
// แสงพื้นหลังอ่อนๆ จากท้องฟ้า/พื้น
const hemi = new THREE.HemisphereLight('#cfe3ff', '#3a2c20', 0.35);
scene.add(hemi);

// แสงแดดจากฝั่งหน้าต่าง (ทิศเหนือ = แกน -Z ของห้อง) ส่องเข้ามาและสร้างเงา
const sun = new THREE.DirectionalLight('#fff1d6', 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0005;   // แก้ shadow acne (สไลด์หน้า 9)
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 3;     // ทำขอบเงาให้นุ่มขึ้น (แทน PCFSoftShadowMap)
scene.add(sun, sun.target);

// ---------- 5) โหลดโมเดล .glb + จัดศูนย์กลางด้วย Box3 (Lab ข้อ 2) ----------
const loader = new GLTFLoader();
let room = null;
let ceiling = null;
let roomTop = 3;

loader.load(
  '/models/club-room.glb',
  (gltf) => {
    room = gltf.scene;

    // หากล่องที่ครอบทั้งห้อง แล้วเลื่อนให้ศูนย์กลางห้องอยู่ที่ (0, 0) ในแนวนอน
    // พื้นห้องอยู่ที่ y = 0 เหมือนเดิม และคงขนาดจริงเป็นเมตร (ไม่ย่อขยาย)
    const box = new THREE.Box3().setFromObject(room);
    const center = box.getCenter(new THREE.Vector3());
    room.position.set(-center.x, -box.min.y - 0.05, -center.z);

    room.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    scene.add(room);

    const size = box.getSize(new THREE.Vector3());
    roomTop = size.y - 0.1;
    ceiling = room.getObjectByName('Ceiling');
    setupSunAndShadow(size);
    addCeilingLamps();

    loadingEl.classList.add('done');
    console.info(`Room loaded: ${size.x.toFixed(2)} × ${size.z.toFixed(2)} m, height ${size.y.toFixed(2)} m`);
  },
  (e) => {
    if (e.total) loadingPct.textContent = `${Math.round((e.loaded / e.total) * 100)}%`;
  },
  (err) => {
    loadingEl.textContent = 'โหลดโมเดลไม่สำเร็จ';
    console.error(err);
  }
);

// วางแสงแดดนอกหน้าต่างฝั่งเหนือ และให้กล้องเงาครอบทั้งห้องพอดี
function setupSunAndShadow(size) {
  sun.position.set(-2, 7, -size.z / 2 - 6);
  sun.target.position.set(0, 0, 1);
  const cam = sun.shadow.camera;
  const half = Math.max(size.x, size.z) / 2 + 1;
  cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half;
  cam.near = 0.5; cam.far = 40;
  cam.updateProjectionMatrix();
}

// ใส่แหล่งแสงจริงไว้ที่โคมไฟเพดานแต่ละดวง (ชื่อ CeilingLight_xx มาจากโมเดล)
const lampLights = [];
function addCeilingLamps() {
  room.traverse((obj) => {
    if (/^CeilingLight_\d+$/.test(obj.name)) {
      const light = new THREE.PointLight('#fff3dc', 6, 7, 2);
      light.position.set(0, -0.15, 0);
      obj.add(light);
      lampLights.push(light);
    }
  });
}

// ---------- 6) ปรับขนาดตามหน้าต่างเบราว์เซอร์ ----------
function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}
window.addEventListener('resize', onResize);

// ---------- 7) Render loop ----------
renderer.setAnimationLoop(() => {
  controls.update();
  // ซ่อนเพดานเมื่อกล้องอยู่สูงกว่าห้อง จะได้มองเห็นข้างในจากด้านบน
  if (ceiling) ceiling.visible = camera.position.y < roomTop;
  renderer.render(scene, camera);
});
