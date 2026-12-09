// 试探：百炼 qwen-image-3.0-pro 能不能吃参考图（保住"按原图构图"这条要求）。
// 用法: node probe-ref-image.mjs <参考图路径>
import fs from 'node:fs';

const key = fs.readFileSync('D:/ONEdrive/Desktop/qoder：pt-ZGUvNkOOqhDCXiqE7jsgxVaC_0.txt', 'utf8').split(/\r?\n/)[0].replace(/^qwen：/, '').trim();
const ref = process.argv[2] || 'D:/workspace/qwenproject/xuanluxing-jimeng-remake/jimeng/backup/assets/ui-r5/cards/card_ghost-needle.png';
const b64 = fs.readFileSync(ref).toString('base64');
const P = '按这张参考图的构图与明暗分布重绘：明代山西小西天佛教壁画风格，厚涂与工笔线描结合，矿物颜料石青石绿赭石朱砂描金，暗部压深，暖金棕主调，墙面裂纹与绢本颗粒。画面是鬼魂穿针的阴鸷场面，不要文字、不要水印、不要角标。';

const r = await fetch('https://token-plan.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation', {
  method: 'POST',
  headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    model: 'qwen-image-3.0-pro',
    input: { messages: [{ role: 'user', content: [{ image: 'data:image/png;base64,' + b64 }, { text: P }] }] },
    parameters: { size: '1280*720', n: 1, watermark: false },
  }),
});
const j = await r.json();
if (!j.output?.choices) { console.log('失败:', JSON.stringify(j).slice(0, 400)); process.exit(1); }
const url = j.output.choices[0].message.content.find((c) => c.type === 'image').image;
const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
const out = 'D:/workspace/qwenproject/xuanluxing-jimeng-remake/jimeng/work/bailian-ref-test.png';
fs.writeFileSync(out, buf);
console.log('参考图:', ref.split('/').pop());
console.log('出图:', buf.readUInt32BE(16) + 'x' + buf.readUInt32BE(20), buf.length + '字节 →', out);
console.log('usage:', JSON.stringify(j.usage || {}));
