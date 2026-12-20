# 第三方组件声明

本作品自身以 MIT 许可证或 Apache 许可证 2.0 任选其一发布（SPDX: MIT OR Apache-2.0），全文见仓库根目录（本目录的上一级）的 `LICENSE-MIT` 和 `LICENSE-APACHE`。成品网页和它旁边的手势模型文件里还带有下面两个第三方组件，发布时必须一并保留它们的许可声明。

## Three.js r187

- 来源：npm 包 `three`，版本 0.187.0。
- 用途：三维画面渲染、镜头控制、辉光后期处理、几何体合并。
- 用到的部分：核心库，以及插件 OrbitControls、EffectComposer、RenderPass、UnrealBloomPass、OutputPass、BufferGeometryUtils（它们内部还用到 CopyShader、LuminosityHighPassShader、OutputShader）。
- 许可：MIT 许可证。原文如下，也收录在成品的“关于这件作品”页面里。

```
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## MediaPipe Tasks Vision 0.10.21 与手部关键点模型

- 来源：npm 包 `@mediapipe/tasks-vision`，版本 0.10.21，以及它配套的手部关键点模型 `hand_landmarker.task`。模型原本放在 Google 的下载地址（见 `deps/models/hand_landmarker.task` 旁边的说明），这台电脑的网络打不开那个地址，所以取自 GitHub 上开源项目 Mzying022/christmas-tree 里收录的同名文件。
- 用途：在摄像头画面里找到手上 21 个点的位置，手势功能靠它实现。
- 用到的部分：`vision_bundle` 里的手部关键点识别（打包进网页），以及 `vision_wasm_internal.js`、`vision_wasm_internal.wasm` 和模型文件（压缩后放进配套的“圣诞树 <版本号> 手势模型.js”）。
- 许可：Apache 许可证 2.0，版权所有 Google LLC。全文收录在成品的“关于这件作品”页面里，源文件在 `deps/licenses/Apache-2.0.txt`。
- 这个版本的安装包里没有附许可声明文件；这里依据的是 MediaPipe 项目公开的许可证信息（https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE）。

## 没有收录的内容

- 页面不内嵌任何字体、图片或音频文件，贴图和音乐全部由代码在运行时生成。
- 背景音乐是《铃儿响叮当》的副歌旋律，这首曲子作于 1857 年，已进入公有领域；页面没有使用任何录音。
- 构建工具 esbuild 只在构建时运行，它的代码没有进入成品。
- 项目没有收录任何其他圣诞树作品或网站的代码、文字、图片。做手势规则时参考过的手部关键点样本来自 MediaPipe 的官方仓库（`tools/fixtures/hand-landmarks/`），同样以 Apache 许可证 2.0 发布。
