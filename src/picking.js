// คลิกเลือกวัตถุด้วย Raycasting + กันคลิกผิดตอนลากกล้อง (Lab ข้อ 4, สไลด์หน้า 13)
import * as THREE from 'three';

const DRAG_LIMIT_PX = 5;

// หา "ชิ้น" ที่ผู้ใช้หมายถึง จาก mesh ที่ถูกยิงโดน
// เช่น โดนลูกบิด → ได้ประตูทั้งบาน, โดนเบาะ → ได้โซฟาทั้งตัว
export function findEntity(obj) {
  let o = obj;
  while (o) {
    if (/^Curtain_[NS]_\d+_[LR]$/.test(o.name)) return o;
    const parentName = o.parent?.name;
    if (parentName === 'Props' || parentName === 'Fixtures') {
      return /^(Ceiling|DoorFrame_)/.test(o.name) ? null : o;
    }
    o = o.parent;
  }
  return null; // ผนัง พื้น ขอบบัว ไม่ให้เลือก
}

export function setupPicking(canvas, getCamera, room, onPick) {
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let down = null;

  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });

  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const dragPx = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (dragPx >= DRAG_LIMIT_PX) return; // ลากเกิน 5 px = ผู้ใช้กำลังหมุนกล้อง ไม่ใช่คลิกเลือก

    // แปลงพิกเซลบนจอเป็นพิกัด NDC ช่วง -1 ถึง +1
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(ndc, getCamera());
    // Raycaster ไม่ข้ามวัตถุที่ซ่อนอยู่ให้เอง ต้องกรองเองว่ามองเห็นจริงไหม
    const hits = raycaster.intersectObject(room, true).filter((h) => isShown(h.object));
    onPick(hits.length ? findEntity(hits[0].object) : null);
  });
}

function isShown(obj) {
  for (let o = obj; o; o = o.parent) {
    if (!o.visible || !o.layers.isEnabled(0)) return false;
  }
  return true;
}
