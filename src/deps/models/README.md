# 手部关键点模型

`hand_landmarker.task` 是 MediaPipe 的手部关键点模型，手势功能靠它在摄像头画面里找到手上 21 个点的位置。

- 官方说明：https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker
- 许可：Apache 许可证 2.0，版权所有 Google LLC。全文在 `../licenses/Apache-2.0.txt`。
- 取得方式：这台电脑的网络打不开 Google 的模型下载地址，所以取自 GitHub 上开源项目 Mzying022/christmas-tree 收录的同名文件，大小 7,819,105 字节，没有改动。

`build.mjs` 会把它和识别引擎一起压缩，生成成品旁边的「圣诞树 <版本号> 手势模型.js」。
