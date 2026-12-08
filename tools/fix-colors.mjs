// แปลงค่าสีวัสดุในไฟล์ .glb จาก sRGB เป็น linear ตามที่มาตรฐาน glTF กำหนด
// ใช้: node tools/fix-colors.mjs input.glb output.glb
import { NodeIO } from '@gltf-transform/core';

const [, , input, output] = process.argv;
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

const io = new NodeIO();
const doc = await io.read(input);
for (const m of doc.getRoot().listMaterials()) {
  const [r, g, b, a] = m.getBaseColorFactor();
  m.setBaseColorFactor([toLinear(r), toLinear(g), toLinear(b), a]);
  const [er, eg, eb] = m.getEmissiveFactor();
  m.setEmissiveFactor([toLinear(er), toLinear(eg), toLinear(eb)]);
}
await io.write(output, doc);
console.log(`converted ${doc.getRoot().listMaterials().length} materials → ${output}`);
