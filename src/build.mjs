// 构建脚本：把 src/ 下的样式与脚本（含 Three.js）打包并内联，生成一个可离线双击打开的 HTML。
// 用法：node build.mjs [输出文件路径]
//   不传输出路径时，写到工作区的「release/xmastree-<版本号>.html」。
//   源码目录默认是本脚本旁的 src/，可用环境变量 XMAS_SRC 改成别的目录。
//   依赖（three、esbuild、@mediapipe/tasks-vision）默认就在本脚本旁的 deps/ 里，
//   也可以用环境变量 XMAS_DEPS 指到别的目录。全部用相对路径，不依赖全局安装的任何东西。
//
// 一共生成两个文件，要放在一起：
//   xmastree-<版本号>.html                 网页本身，双击就能打开。
//   xmastree-<版本号>-gesture-model.js     手势识别用的引擎和模型。只有打开摄像头手势时网页才会去读它；
//                                 它不在旁边时，其余功能照常使用，只是不能用手势。
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import zlib from 'node:zlib';
import os from 'node:os';

const here = path.dirname(fileURLToPath(import.meta.url));
// 排查问题时可以生成不压缩、带源码映射的版本：设置环境变量 XMAS_DEBUG=1，结果放到系统临时目录下，不覆盖成品。
const debug = Boolean(process.env.XMAS_DEBUG);
const depsDir = process.env.XMAS_DEPS ? path.resolve(process.env.XMAS_DEPS) : path.join(here, 'deps');
const nodeModules = path.join(depsDir, 'node_modules');
const srcDir = process.env.XMAS_SRC ? path.resolve(process.env.XMAS_SRC) : path.join(here, 'src');
const { VERSION, AUTHOR, LICENSE_YEAR } = await import(pathToFileURL(path.join(srcDir, 'version.js')).href);
let outPath = process.argv[2] || path.resolve(here, '..', 'release', `xmastree-${VERSION}.html`);
if (debug) outPath = path.join(os.tmpdir(), 'xmastree-build', 'debug', `xmastree-${VERSION}.html`);
// 模型文件跟着网页放：调试版在自己的目录里找它，不是去 release 里找（调试版不生成它，见最后）。
const modelPath = path.join(path.dirname(outPath), `xmastree-${VERSION}-gesture-model.js`);

const esbuild = await import(pathToFileURL(path.join(nodeModules, 'esbuild', 'lib', 'main.js')).href);
// 排查问题时可以生成不压缩、带源码映射的版本：设置环境变量 XMAS_DEBUG=1。这样浏览器里报错时能看到是源码的哪一行。
const shared = { bundle: true, minify: !debug, sourcemap: debug ? 'inline' : false, format: 'iife', target: ['es2020'], write: false, nodePaths: [nodeModules], charset: 'utf8' };

// 手势识别在后台线程里运行。线程不能从本地文件按地址加载，所以它的代码先单独打包，
// 再作为一段文本放进主程序，运行时由主程序交给后台线程（见 src/gesture/tracker.js）。
const worker = await esbuild.build({ ...shared, entryPoints: [path.join(srcDir, 'gesture', 'worker.js')] });
const bundled = await esbuild.build({
  ...shared,
  entryPoints: [path.join(srcDir, 'main.js')],
  // 保留 Three.js 和 MediaPipe 源文件开头的版权与许可注释。
  legalComments: 'inline',
  define: {
    __WORKER_SOURCE__: JSON.stringify(worker.outputFiles[0].text),
    // Apache 许可证的全文，放在页面的“关于这件作品”里。
    __APACHE_LICENSE__: JSON.stringify((await readFile(path.join(depsDir, 'licenses', 'Apache-2.0.txt'), 'utf8')).trim()),
  },
});
const js = bundled.outputFiles[0].text;
const css = await readFile(path.join(srcDir, 'style.css'), 'utf8');
const template = await readFile(path.join(srcDir, 'index.html'), 'utf8');

for (const token of ['<!--INLINE:STYLE-->', '<!--INLINE:SCRIPT-->']) {
  if (!template.includes(token)) throw new Error(`模板缺少占位符 ${token}`);
}
// 脚本里若出现 </script 会提前结束标签，这里做一次转义。
const safeJs = js.replace(/<\/script/gi, '<\\/script');

// 成品会被单独转发，所以在文件开头写明作者和许可。许可的全文都在页面的“关于这件作品”里。
const notice = `<!--
  圣诞树 ${VERSION}
  作者：${AUTHOR}
  版权所有 (c) ${LICENSE_YEAR} ${AUTHOR}。本作品以 MIT 许可证或 Apache 许可证 2.0 任选其一发布（SPDX: MIT OR Apache-2.0），许可全文见页面内的“关于这件作品”。
  本文件还包含 Three.js r187（版权所有 2010-2026 three.js authors，MIT 许可证）和
  MediaPipe Tasks Vision（版权所有 2023 Google LLC，Apache 许可证 2.0），声明见页面内的“关于这件作品”。
-->`;

// 声明放在文档类型声明之后，浏览器才不会进入兼容模式。
const html = template.replace(/<!doctype html>/i, (doctype) => `${doctype}\n${notice}`)
  .replace('<!--INLINE:STYLE-->', () => `<style>\n${css.trim()}\n</style>`)
  .replace('<!--INLINE:SCRIPT-->', () => `<script>\n${safeJs}\n</script>`);

// ---------- 手势模型 ----------
// 识别引擎的加载脚本、识别引擎本身和手部模型，各自压缩后转成文本，装进一个脚本文件。
// 网页用 <script> 标签加载它：直接双击打开网页时，这是唯一能读到旁边文件的办法。
const pack = (bytes) => zlib.gzipSync(bytes, { level: 9 }).toString('base64');
const visionDir = path.join(nodeModules, '@mediapipe', 'tasks-vision', 'wasm');
const parts = {
  loader: pack(await readFile(path.join(visionDir, 'vision_wasm_internal.js'))),
  wasm: pack(await readFile(path.join(visionDir, 'vision_wasm_internal.wasm'))),
  model: pack(await readFile(path.join(depsDir, 'models', 'hand_landmarker.task'))),
};
const modelFile = [
  `// xmastree ${VERSION} 的手势识别模型。由 build.mjs 生成，不要手改，要和「xmastree-${VERSION}.html」放在同一个文件夹里。`,
  '// 里面是 MediaPipe Tasks Vision 的识别引擎（版权所有 2023 Google LLC，Apache 许可证 2.0）',
  '// 和 MediaPipe 手部关键点模型（来源：https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker，Apache 许可证 2.0）。',
  `window.XMAS_HAND_MODEL = ${JSON.stringify(parts)};`,
  '',
].join('\n');

await mkdir(path.dirname(outPath), { recursive: true });
await writeFile(outPath, html, 'utf8');
if (!debug) await writeFile(modelPath, modelFile, 'utf8');
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
console.log(`已生成 ${outPath}`);
console.log(`总体积 ${kb(Buffer.byteLength(html))}（脚本 ${kb(Buffer.byteLength(js))}，样式 ${kb(Buffer.byteLength(css))}）`);
if (debug) console.log(`调试版不生成手势模型文件；要用手势时，把 release 目录里的「xmastree-${VERSION}-gesture-model.js」复制到调试版旁边`);
else {
  console.log(`已生成 ${modelPath}`);
  console.log(`手势模型 ${(Buffer.byteLength(modelFile) / 1048576).toFixed(1)} MB`);
}
