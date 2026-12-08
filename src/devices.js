// อุปกรณ์ในห้องที่กดได้: ประตู ไฟห้อง ม่าน แอร์ ไฟต้นคริสต์มาส ตู้ล็อกเกอร์ ลิ้นชัก
// ทุกอย่างเก็บสถานะเป็นตัวเลข แล้วค่อยๆ ขยับไปหาค่าเป้าหมายทุกเฟรม (state-driven, สไลด์หน้า 12)
import * as THREE from 'three';

const ease = (cur, target, dt, speed = 6) => cur + (target - cur) * Math.min(1, dt * speed);

// โคลนวัสดุก่อนแก้ จะได้ไม่ไปเปลี่ยนสีวัตถุอื่นที่ใช้วัสดุเดียวกัน
function ownMaterial(mesh) {
  mesh.material = mesh.material.clone();
  return mesh.material;
}

// สร้างข้อต่อ (THREE.Group) ที่ขอบบานพับ แล้วย้ายบานเข้าไปในข้อต่อ (สไลด์หน้า 10)
// hingeWorld = จุดบานพับในพิกัดโลก, parts = ชิ้นที่ต้องหมุนไปด้วยกัน
function makeJoint(parent, hingeWorld, parts) {
  const joint = new THREE.Group();
  joint.position.copy(parent.worldToLocal(hingeWorld.clone()));
  parent.add(joint);
  joint.updateMatrixWorld(true);
  parts.forEach((p) => p && joint.attach(p)); // attach() คงตำแหน่งเดิมในโลกไว้
  return joint;
}

export class Devices {
  constructor(room, lampLights) {
    this.room = room;
    this.time = 0;
    this.daylight = 0.7;

    // ---------- ประตู ----------
    const door = room.getObjectByName('Door_01');
    this.door = { node: door, open: false, angle: 0, max: door?.userData.openAngle ?? 1.45 };

    // ---------- ไฟเพดาน + สวิตช์ ----------
    this.lights = { on: true, level: 1, points: lampLights, toggle: room.getObjectByName('LightSwitch_Toggle') };
    const tubes = [];
    room.traverse((o) => { if (o.isMesh && /^CeilingLight_\d+_Tube$/.test(o.name)) tubes.push(o); });
    if (tubes.length) {
      const m = ownMaterial(tubes[0]);
      tubes.forEach((t) => { t.material = m; });
      this.lights.tubeMat = m;
    }

    // ---------- ม่าน (กลุ่มซ้าย/ขวาของแต่ละหน้าต่าง) ----------
    this.curtains = [];
    room.traverse((o) => {
      if (/^Curtain_[NS]_\d+_[LR]$/.test(o.name)) this.curtains.push({ node: o, open: false, k: 1 });
    });

    // ---------- แอร์เคลื่อนที่ + อุณหภูมิจำลอง ----------
    const ac = room.getObjectByName('PortableAC');
    const display = room.getObjectByName('PortableAC_Display');
    const louvers = [];
    ac?.traverse((o) => { if (/_Louver_\d+$/.test(o.name)) louvers.push(o); });
    this.ac = {
      node: ac, on: false, setpoint: 25, temp: 30.5,
      displayMat: display ? ownMaterial(display) : null,
      louvers, louverAngle: 0,
    };

    // ---------- ไฟต้นคริสต์มาส ----------
    const ornaments = [];
    room.traverse((o) => { if (o.isMesh && /^ChristmasTree_Ornament_\d+$/.test(o.name)) ornaments.push(o); });
    const star = room.getObjectByName('ChristmasTree_Star');
    this.tree = {
      on: true,
      bulbs: ornaments.map((o) => {
        const m = ownMaterial(o);
        m.emissive.copy(m.color);
        return m;
      }),
      starMat: star ? ownMaterial(star) : null,
    };

    // ---------- ตู้ล็อกเกอร์: สร้างข้อต่อบานพับตอนโหลด ----------
    this.lockers = [];
    for (const name of ['Locker_01', 'Locker_02', 'Locker_Cream']) {
      const locker = room.getObjectByName(name);
      if (locker) this.lockers.push(this.#setupLocker(locker));
    }

    // ---------- ลิ้นชักบนสุดของตู้เอกสาร ----------
    this.drawer = this.#setupDrawer(room.getObjectByName('Cabinet_File'));

    // ---------- กระจกหน้าต่าง (ให้สว่างตามแสงข้างนอก) ----------
    this.paneMats = [];
    room.traverse((o) => { if (o.isMesh && /^Window_N_\d+_Pane$/.test(o.name)) this.paneMats.push(ownMaterial(o)); });
  }

  #setupLocker(locker) {
    locker.updateMatrixWorld(true);
    const body = locker.getObjectByName(`${locker.name}_Body`);
    const bodyCenter = new THREE.Box3().setFromObject(body).getCenter(new THREE.Vector3());
    const doors = [];
    for (const side of ['L', 'R']) {
      const leaf = locker.getObjectByName(`${locker.name}_Door_${side}`);
      if (!leaf) continue;
      const box = new THREE.Box3().setFromObject(leaf);
      const c = box.getCenter(new THREE.Vector3());
      const front = new THREE.Vector3(c.x - bodyCenter.x, 0, c.z - bodyCenter.z);
      const alongX = box.max.x - box.min.x > box.max.z - box.min.z;
      // บานพับอยู่ขอบนอก (ขอบที่ไกลจากกลางตู้)
      const hinge = alongX
        ? new THREE.Vector3(c.x > bodyCenter.x ? box.max.x : box.min.x, c.y, c.z)
        : new THREE.Vector3(c.x, c.y, c.z > bodyCenter.z ? box.max.z : box.min.z);
      if (alongX) front.x = 0; else front.z = 0;
      front.normalize();
      const parts = [leaf];
      locker.traverse((o) => { if (o.name.startsWith(`${leaf.name}_`)) parts.push(o); });
      const handle = locker.getObjectByName(`${locker.name}_Handle_${side}`);
      if (handle) parts.push(handle);
      const joint = makeJoint(locker, hinge, parts);
      // เลือกทิศหมุนที่ทำให้บานเปิดออกด้านหน้า ไม่ใช่หมุนทะลุเข้าไปในตู้
      const free = c.clone().sub(hinge).setY(0);
      const sign = free.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.3).dot(front) > 0 ? 1 : -1;
      doors.push({ joint, sign });
    }
    return { node: locker, open: false, angle: 0, doors };
  }

  #setupDrawer(cabinet) {
    if (!cabinet) return null;
    cabinet.updateMatrixWorld(true);
    const drawer = cabinet.getObjectByName('Cabinet_File_Drawer_4');
    const body = cabinet.getObjectByName('Cabinet_File_Body');
    if (!drawer || !body) return null;
    const dc = new THREE.Box3().setFromObject(drawer).getCenter(new THREE.Vector3());
    const bc = new THREE.Box3().setFromObject(body).getCenter(new THREE.Vector3());
    const front = new THREE.Vector3(dc.x - bc.x, 0, dc.z - bc.z).normalize();
    const parts = [drawer, cabinet.getObjectByName('Cabinet_File_Drawer_4_Handle'), cabinet.getObjectByName('Cabinet_File_Drawer_4_Label')];
    const slide = makeJoint(cabinet, dc, parts);
    // ห้องถูกเลื่อนตำแหน่งอย่างเดียว ไม่ได้หมุน ทิศในโลกจึงใช้เป็นทิศในตู้ได้ตรงๆ
    return { node: cabinet, slide, base: slide.position.clone(), front, open: false, k: 0 };
  }

  // ---------- คำสั่งจากผู้ใช้ ----------
  toggleDoor() { this.door.open = !this.door.open; }
  setLights(on) { this.lights.on = on; }
  toggleLights() { this.lights.on = !this.lights.on; }
  setCurtains(open, windowId = null) {
    this.curtains.forEach((c) => {
      if (!windowId || c.node.name.includes(`_${windowId}_`)) c.open = open;
    });
  }
  curtainsOpen() { return this.curtains.some((c) => c.open); }
  toggleAC() { this.ac.on = !this.ac.on; }
  changeSetpoint(d) { this.ac.setpoint = THREE.MathUtils.clamp(this.ac.setpoint + d, 18, 30); }
  toggleTree() { this.tree.on = !this.tree.on; }
  toggleLocker(name) { const l = this.lockers.find((x) => x.node.name === name); if (l) l.open = !l.open; }
  toggleDrawer() { if (this.drawer) this.drawer.open = !this.drawer.open; }
  outdoorTemp() { return 27 + 6 * this.daylight; }

  // ---------- อัปเดตทุกเฟรม ----------
  update(dt) {
    this.time += dt;

    // ประตูหมุนรอบบานพับ
    const d = this.door;
    d.angle = ease(d.angle, d.open ? d.max : 0, dt, 4);
    if (d.node) d.node.rotation.y = d.angle;

    // ไฟเพดาน: หลอดเรืองแสง + แหล่งแสงจริง
    const L = this.lights;
    L.level = ease(L.level, L.on ? 1 : 0, dt, 10);
    if (L.tubeMat) L.tubeMat.emissiveIntensity = 1.8 * L.level;
    L.points.forEach((p) => { p.intensity = 14 * L.level; });
    if (L.toggle) L.toggle.rotation.x = L.on ? -0.25 : 0.25;

    // ม่าน: ย่อผืนเข้าหาขอบนอก (scale.x) เมื่อเปิด
    this.curtains.forEach((c) => {
      c.k = ease(c.k, c.open ? 0.22 : 1, dt, 3);
      c.node.scale.x = c.k;
    });

    // แอร์: อุณหภูมิห้องเข้าใกล้ค่าที่ตั้ง (เปิด) หรืออุณหภูมิข้างนอก (ปิด)
    const ac = this.ac;
    const targetTemp = ac.on ? ac.setpoint : this.outdoorTemp();
    ac.temp += (targetTemp - ac.temp) * (1 - Math.exp(-dt * 0.12));
    if (ac.displayMat) ac.displayMat.emissiveIntensity = ac.on ? 2.2 : 0;
    ac.louverAngle = ease(ac.louverAngle, ac.on ? -0.6 : 0, dt, 3);
    ac.louvers.forEach((l) => { l.rotation.x = ac.louverAngle; });

    // ไฟต้นคริสต์มาส: กะพริบไม่พร้อมกัน
    const tr = this.tree;
    tr.bulbs.forEach((m, i) => {
      m.emissiveIntensity = tr.on ? 0.6 + 1.6 * (0.5 + 0.5 * Math.sin(this.time * 3 + i * 1.7)) : 0;
    });
    if (tr.starMat) tr.starMat.emissiveIntensity = tr.on ? 1.5 + Math.sin(this.time * 2) * 0.5 : 0;

    // ตู้ล็อกเกอร์
    this.lockers.forEach((l) => {
      l.angle = ease(l.angle, l.open ? 1.7 : 0, dt, 4);
      l.doors.forEach((door) => { door.joint.rotation.y = door.sign * l.angle; });
    });

    // ลิ้นชัก
    const dr = this.drawer;
    if (dr) {
      dr.k = ease(dr.k, dr.open ? 1 : 0, dt, 5);
      dr.slide.position.copy(dr.base).addScaledVector(dr.front, 0.38 * dr.k);
    }

    // กระจกหน้าต่างสว่างตามแสงข้างนอก
    this.paneMats.forEach((m) => {
      m.emissive.set('#cfe6ff');
      m.emissiveIntensity = 0.05 + this.daylight * 1.1;
    });
  }
}
