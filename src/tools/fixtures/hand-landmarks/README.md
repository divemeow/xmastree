# 手部关键点样本

这里的八个 `.pbtxt` 文件来自 MediaPipe 的官方仓库，是它测试手势识别时用的真实手部关键点数据：

https://github.com/google-ai-edge/mediapipe/tree/master/mediapipe/tasks/testdata/vision

MediaPipe 以 Apache 许可证 2.0 发布，版权所有 Google LLC。文件内容没有改动。

`tools/gesture-rules.mjs` 用它们核对手势规则：握拳、食指、点赞、比耶各一组，其中食指和点赞另有一组手腕转过以后的。

从真实照片里取出的关键点没有放在项目里（照片有版权），只在本机的临时目录里留存，供开发时核对。
