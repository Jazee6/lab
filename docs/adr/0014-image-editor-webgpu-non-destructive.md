# 图片编辑用 WebGPU 专用的非破坏式管线，编解码复用图片压缩

Tool `image-editor` 一次编辑一张图，在本机完成，图片不离开设备。一个 Edit 由原图和一份编辑状态组成，状态里是几何变换、Adjustment、Redaction 和 Annotation，原图始终不变，支持撤销/重做。预览和导出用同一条管线合成，顺序是：几何变换（裁剪、旋转、翻转、拉直）→ Adjustment → Redaction → Annotation → 导出时缩放。Redaction 打码的是调色之后的像素，Annotation 画在最上层，不会被打码。像素管线（几何、Adjustment、Redaction）只用 WebGPU 和自写的 WGSL 着色器，不做 WebGL 或 Canvas 2D 回退；浏览器不支持 WebGPU 时显示不可用提示，这一点和 Local AI 一致（ADR-0011）。Annotation 和 Watermark 用 Canvas 2D 画，预览和导出共用同一个绘制函数，因为在 WebGPU 里排文字要自建字体图集；也不引入编辑器库或标注库。Display P3 的原图（ICC 或 nclx）在 P3 下编辑和显示，画布按 `display-p3` 配置；其他广色域配置文件画布显示不了，打开时就转成 sRGB 并提示。

解码、导出编码、ICC 和 EXIF 的处理全部复用 `image-compressor` 的 Worker 和规则（ADR-0013）。只有一处不同：保留 EXIF 时，一律删掉 IFD1 内嵌缩略图和 MakerNote（不少相机在里面放大尺寸预览），因为它们是未裁剪、未打码的原图，留着会让 Redaction 失效。图片压缩只删缩略图，保留 MakerNote 里的相机信息。纹理边长按适配器支持的最大 `maxTextureDimension2D` 申请；原图超过这个上限时，打开时按上限缩小，并提示用户。

## Considered Options

- **WebGL2**：兼容的浏览器更多，但 API 更旧，做计算也不方便。
- **Canvas 2D 的 `filter`**：做不出色温和锐化，处理大图也慢。
- **破坏式编辑，靠快照撤销**：调过的参数改不回去，大图的快照也很占内存。
- **分块渲染超大图**：锐化、模糊要跨块处理，合成也复杂，首版不值得做。
- **Konva / Fabric 等标注库**：体积大，风格不好统一，而且我们只需要几种固定的图形。

## Consequences

- 不支持 WebGPU 的浏览器用不了这个 Tool。
- 编辑状态刷新后就没了，不保存草稿；有没导出的改动时，离开页面前会提醒。
- 图片压缩的编解码 Worker 要变成两个 Entry 共用的模块。
