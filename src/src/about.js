import { LICENSE_NAME, LICENSE_TEXT, VERSION, AUTHOR, RELEASE_DATE } from './version.js';

// Apache 许可证 2.0 的全文。本作品也可以按这个许可证发布；MediaPipe 也以这个许可证发布，成品里带着它的识别引擎和模型。
// 构建时由 build.mjs 从 deps/licenses/Apache-2.0.txt 填进来。
export const APACHE_LICENSE = __APACHE_LICENSE__;

// Three.js 的许可原文。它随成品一起发布，不能删改。
export const THREE_LICENSE = `The MIT License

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
THE SOFTWARE.`;

// 关于页面的全部文字。版本记录只写各个版本实际做过的改动。
export function aboutMarkup() {
  return `
    <p class="about__lead">互动圣诞树<span class="about__badge">${VERSION}</span></p>
    <dl class="about__facts">
      <div><dt>作者</dt><dd>${AUTHOR}</dd></div>
      <div><dt>发布日期</dt><dd>${RELEASE_DATE}</dd></div>
      <div><dt>开源许可</dt><dd>${LICENSE_NAME}</dd></div>
    </dl>

    <h3>创作说明</h3>
    <p>这是一棵可以在浏览器里亲手装扮的圣诞树。打开文件就是一个雪夜的小院子：可以转着看、换灯色和灯效，往树上挂装饰、写心愿、挂自己的照片，也可以把礼物盒、小雪人和小圣诞树摆到雪地上，再放几盏许愿灯上天。左下角可以进到小木屋里，屋里有很多能点的东西。有摄像头的话，还能隔空用手势来操作。</p>
    <p>树、雪地、星空、小屋、挂饰和全部贴图都是打开时由代码现画的，音乐也是浏览器现场弹出来的，页面不需要联网，不会向任何服务器发送数据。装扮的结果、挂上去的照片和小屋里找到的彩蛋，都只保存在这台设备的浏览器里。打开摄像头手势时，摄像头的画面只在这台设备上识别，页面上不显示它，不会保存，也不会上传。</p>

    <h3>版本记录</h3>
    <ul>
      <li><b>V1.0.0</b><span>第一个版本：雪夜小院里的互动圣诞树，可以转着看、换灯色和灯效、往树上挂装饰、写心愿、挂照片、在雪地上摆件放许愿灯，还能走进小屋、用手势操作。以 MIT 或 Apache 许可证 2.0 任选其一发布，在 GitHub 开源。</span></li>
      <li><b>${VERSION}</b><span>入场动画改成“星尘聚树”：打开时圣诞树是一团散开的星尘，旋转着聚拢成树，彩灯自下而上亮起，星星亮起时闪一下光。树散开时，彩带拆成一小截一小截跟着飘起来，不再保持原来整条的样子。成品文件名改为英文（xmastree-${VERSION}.html 和 xmastree-${VERSION}-gesture-model.js），下载后不用改名。</span></li>
    </ul>

    <h3>用到的第三方组件</h3>
    <p>Three.js r187（MIT 许可证）。这是一个开源的三维图形库，本作品用它完成渲染、镜头控制和辉光效果。它的许可原文附在本页最后。</p>
    <p>MediaPipe Tasks Vision 0.10.21 和 MediaPipe 手部关键点模型（Apache 许可证 2.0，版权所有 Google LLC）。这是 Google 开源的手部识别组件，手势功能靠它找到手上 21 个点的位置。它不在网页里，而在旁边的配套文件“xmastree-${VERSION}-gesture-model.js”中，只有打开手势功能时才会用到。Apache 许可证的全文附在本页最后。</p>

    <h3>音乐与素材</h3>
    <p>一共十一首曲子：铃儿响叮当、平安夜、装饰大厅、第一支圣诞歌、齐来崇拜、我们祝你圣诞快乐、绿袖子（What Child Is This）、普世欢腾、圣婴诞生、天使歌唱和寒冬月中旬。它们都是一百多年前的老旋律，早已进入公有领域。旋律和和弦参照了 John Chambers 的公开曲库（trillian.mit.edu/~jc/session/Xmas/）等来源的 ABC 记谱。页面没有使用任何录音：所有声音都由浏览器实时合成，也不包含任何字体文件、图片或音频文件。</p>

    <h3>开源许可</h3>
    <p>本作品以 MIT 许可证或 Apache 许可证 2.0 任选其一发布（SPDX: MIT OR Apache-2.0）。两种许可都允许你自由地使用、复制、修改、合并、发布、分发、再授权和销售它的副本，前提是保留版权声明和许可声明；Apache 许可证 2.0 还对专利授权和商标使用做了更细的约定。本作品按“原样”提供，不附带任何形式的担保。两种许可的英文全文都附在下面；上面这段中文只是便于阅读的说明，以英文原文为准。</p>
    <pre class="license">${LICENSE_TEXT}</pre>

    <h3>Three.js 的许可</h3>
    <pre class="license">${THREE_LICENSE}</pre>

    <h3>Apache 许可证 2.0</h3>
    <p>本作品也可以按 Apache 许可证 2.0 发布；MediaPipe 也以这个许可证发布。下面是许可全文。</p>
    <pre class="license">${APACHE_LICENSE}</pre>
  `;
}
