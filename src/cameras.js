// กล้อง 4 มุมมอง (Lab ข้อ 3) + การเลื่อนกล้องแบบนุ่มด้วย lerp (สไลด์หน้า 14)
import * as THREE from 'three';

// มุม Isometric แท้: หมุนแนวนอน 45° และก้มลง 35.264° = atan(1/√2) (สไลด์หน้า 6)
const ISO_AZIMUTH = THREE.MathUtils.degToRad(45);
const ISO_ELEVATION = Math.atan(1 / Math.SQRT2);
const LERP = 0.08;

export class CameraRig {
  constructor(controls, aspect) {
    this.controls = controls;
    this.persp = controls.object;
    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    this.active = this.persp;
    this.mode = 'orbit';
    this.viewSize = 12;      // ความสูงของภาพในโหมด Orthographic (เมตร)
    this.aspect = aspect;
    this.tween = null;       // ตำแหน่งที่กล้องกำลังเลื่อนไปหา
    this.roomSize = new THREE.Vector3(9, 3, 7);
    this.doorway = null;     // { eye, look } คำนวณจากตำแหน่งประตูในโมเดล

    // ถ้าผู้ใช้เริ่มลากกล้องเอง ให้หยุดการเลื่อนอัตโนมัติทันที
    controls.addEventListener('start', () => { this.tween = null; });
  }

  setRoom(size, doorway) {
    this.roomSize.copy(size);
    this.viewSize = Math.max(size.x, size.z) * 0.95;
    this.doorway = doorway;
    this.resize(this.aspect);
  }

  resize(aspect) {
    this.aspect = aspect;
    this.persp.aspect = aspect;
    this.persp.updateProjectionMatrix();
    const h = this.viewSize / 2;
    Object.assign(this.ortho, { left: -h * aspect, right: h * aspect, top: h, bottom: -h });
    this.ortho.updateProjectionMatrix();
  }

  #use(camera) {
    this.active = camera;
    this.controls.object = camera;
  }

  defaultOrbit() {
    const s = this.roomSize;
    return {
      pos: new THREE.Vector3(s.x * 0.65, s.y * 3.2, s.z * 1.55),
      target: new THREE.Vector3(0, 0.8, 0),
    };
  }

  setMode(mode) {
    this.mode = mode;
    const c = this.controls;
    c.enableRotate = true;
    c.minDistance = 0.3;

    if (mode === 'orbit') {
      this.#use(this.persp);
      this.tween = this.defaultOrbit();
    } else if (mode === 'door' && this.doorway) {
      this.#use(this.persp);
      this.tween = { pos: this.doorway.eye.clone(), target: this.doorway.look.clone() };
    } else if (mode === 'iso' || mode === 'top') {
      this.#use(this.ortho);
      c.enableRotate = false; // ล็อกมุมไว้ ให้เลื่อนและซูมได้อย่างเดียว
      const target = new THREE.Vector3(0, 0.6, 0);
      const dir = mode === 'iso'
        ? new THREE.Vector3(
            Math.cos(ISO_ELEVATION) * Math.sin(ISO_AZIMUTH),
            Math.sin(ISO_ELEVATION),
            Math.cos(ISO_ELEVATION) * Math.cos(ISO_AZIMUTH))
        : new THREE.Vector3(0, 1, 0.0001); // มองตรงลงมา ให้ทิศเหนือ (หน้าต่าง) อยู่ด้านบนจอ
      this.ortho.position.copy(target).addScaledVector(dir, 40);
      this.ortho.zoom = 1;
      this.ortho.updateProjectionMatrix();
      c.target.copy(target);
      this.tween = null;
    }
    c.update();
  }

  // เลื่อนกล้องไปหาวัตถุที่เลือก (Box3 ของวัตถุ)
  focusOn(box) {
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const span = Math.max(size.x, size.y, size.z);
    if (this.active.isOrthographicCamera) {
      const offset = this.active.position.clone().sub(this.controls.target);
      this.tween = {
        pos: center.clone().add(offset),
        target: center,
        zoom: THREE.MathUtils.clamp(this.viewSize / (span * 3.5), 1, 4),
      };
    } else {
      const dir = this.persp.position.clone().sub(this.controls.target).normalize();
      if (dir.y < 0.25) { dir.y = 0.25; dir.normalize(); }
      this.tween = { pos: center.clone().addScaledVector(dir, span * 2.2 + 1.4), target: center };
    }
  }

  update() {
    const t = this.tween;
    if (!t) return;
    const cam = this.active;
    cam.position.lerp(t.pos, LERP);
    this.controls.target.lerp(t.target, LERP);
    if (t.zoom !== undefined && cam.isOrthographicCamera) {
      cam.zoom += (t.zoom - cam.zoom) * LERP;
      cam.updateProjectionMatrix();
    }
    if (cam.position.distanceTo(t.pos) < 0.01 && this.controls.target.distanceTo(t.target) < 0.01) {
      this.tween = null;
    }
  }
}
