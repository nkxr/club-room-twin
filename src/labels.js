// ป้ายข้อมูล HTML ที่ลอยตามวัตถุ 3 มิติ (สไลด์หน้า 14: worldPos.project(camera))
import * as THREE from 'three';

export class Labels {
  constructor(container) {
    this.container = container;
    this.items = [];
    this.v = new THREE.Vector3();
  }

  // anchor = วัตถุที่ป้ายจะลอยอยู่เหนือ, text = ฟังก์ชันคืนข้อความล่าสุด
  add(anchor, text, tone = '') {
    if (!anchor) return;
    const box = new THREE.Box3().setFromObject(anchor);
    const point = new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y + 0.18, (box.min.z + box.max.z) / 2);
    const el = document.createElement('div');
    el.className = 'tag';
    this.container.appendChild(el);
    this.items.push({ point, text, tone, el, anchor });
  }

  update(camera, width, height, visible = true) {
    for (const it of this.items) {
      this.v.copy(it.point).project(camera);
      const show = visible && this.v.z > -1 && this.v.z < 1 && Math.abs(this.v.x) < 1.1 && Math.abs(this.v.y) < 1.1;
      it.el.style.display = show ? '' : 'none';
      if (!show) continue;
      const x = (this.v.x * 0.5 + 0.5) * width;
      const y = (-this.v.y * 0.5 + 0.5) * height;
      it.el.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`;
      const t = it.text();
      if (it.el.textContent !== t) it.el.textContent = t;
      const cls = `tag ${typeof it.tone === 'function' ? it.tone() : it.tone}`.trim();
      if (it.el.className !== cls) it.el.className = cls;
    }
  }
}
