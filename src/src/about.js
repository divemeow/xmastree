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
      <li><b>V0.0.1</b><span>第一个版本：雪夜场景，螺旋彩灯，彩球、拐杖糖、雪花、铃铛和心愿卡五种挂饰，四种灯色、四种灯效，飘雪、礼物盒、合成音乐和保存图片。</span></li>
      <li><b>V0.0.2</b><span>新增小雪人、姜饼人、礼物盒、圣诞袜、蝴蝶结、松果六种挂饰，三种树顶装饰和三种彩带，树下多了雪人、驯鹿、小木屋和路灯。新增“极光”“暮色”两种夜色、两种灯色和“交替”灯效，设置面板分成五页。调小了灯光的光晕，树不再被照成一片黄。从这一版起加入关于页面，并以 MIT 许可证开源。</span></li>
      <li><b>V0.0.3</b><span>操作栏改成竖着放在右边，分成“挂树上”和“放雪地”两栏；“更多设置”从按钮旁边展开，不再挡在画面正中。雪地上可以摆礼物盒、小雪人和小圣诞树，还能放飞许愿灯。驯鹿身后多了一辆装着礼物的雪橇，木屋檐下挂了彩灯、门上添了花环、烟囱会冒烟，远处松林层层压着雪，林子后面有一点点的灯火。画面重新调了光，四角略暗，更有夜的感觉。音乐从一首增加到十一首，可以连播也可以单曲循环，另外加了一层很轻的风声。没人操作时不再追着显示器一帧帧地画，画面暂停时也不会空转。</span></li>
      <li><b>V0.0.4</b><span>打开页面时多了一段入场：夜色里镜头慢慢推近，画面由暗转亮，彩灯一路亮到树顶，最后星星亮起来，标题和操作栏跟着依次出现。动一下鼠标或按一下键盘它就尽快收尾，系统要求减少动态效果时不播。音乐默认是打开的，十一首随机轮着放，不会连着放同一首；浏览器要等人操作过才允许出声时，点一下页面就开始。另外修了一批细节：窄窗口里设置面板打开后，不再能点到它背后的按钮；隐藏界面后键盘焦点和读屏提示不再丢失；按住 Ctrl 滚动或按加减号，恢复成浏览器自己的页面缩放；画不出三维画面时也能打开这个关于页面。</span></li>
      <li><b>V0.0.5</b><span>树上的挂饰多了“照片”：选进来、拖进来或者粘贴进来的照片会缩小后挂到树上，点它可以放大看。左下角可以在树下和圣诞小屋之间切换：小屋是四面墙齐全的房间，镜头能绕着它一直转，屋里点得动的东西有 48 处，有几处藏着暖心的话，另外还藏着三个小精灵，找到几个会记下来。有摄像头的话，可以在“手势”面板里打开手势操作，一共三种：张开手掌，圣诞树散成一片，悬浮在空中慢慢转；再握拳，它合拢恢复原样；做 OK 的手势，显示一句祝福。握拳保持一秒，进入展示。摄像头拍到的画面只用来识别，页面上不显示它。手势识别要用的模型放在网页旁边的配套文件里，摄像头默认是关着的。另外修好了一个从 V0.0.3 起就有的问题：点树上的挂饰和雪地上的摆件，它们没有反应。</span></li>
      <li><b>V0.0.6</b><span>修复版：做了一次全面审计，逐条核实并修掉了三十四处问题，涉及手势、照片、树下的场景、小屋、界面与音频和构建脚本，并新增了对应的检查，防止它们回来。</span></li>
      <li><b>V0.0.7</b><span>小屋里的彩蛋可以“重新找”了；树上和雪地上的装饰密度改成三档（稀疏、中等、密集），默认密集，每一档都在树上和雪地上各配好一套。</span></li>
      <li><b>${VERSION}</b><span>第一个正式版。把前几版里遗留的一批问题修好了，并把作品改为 MIT 或 Apache 许可证 2.0 任选其一发布，在 GitHub 上开源。</span></li>
    </ul>

    <h3>用到的第三方组件</h3>
    <p>Three.js r187（MIT 许可证）。这是一个开源的三维图形库，本作品用它完成渲染、镜头控制和辉光效果。它的许可原文附在本页最后。</p>
    <p>MediaPipe Tasks Vision 0.10.21 和 MediaPipe 手部关键点模型（Apache 许可证 2.0，版权所有 Google LLC）。这是 Google 开源的手部识别组件，手势功能靠它找到手上 21 个点的位置。它不在网页里，而在旁边的配套文件“圣诞树 ${VERSION} 手势模型.js”中，只有打开手势功能时才会用到。Apache 许可证的全文附在本页最后。</p>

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
