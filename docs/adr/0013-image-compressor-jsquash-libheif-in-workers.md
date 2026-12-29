# 图片压缩用 jSquash 和 libheif-js 在 Web Worker 池中编解码，保留 ICC

Tool `image-compressor` 在本机完成压缩、转换格式（JPEG / PNG / WebP / AVIF / JPEG XL）和缩放，图片不离开设备。编码不用 canvas 原生的 `convertToBlob`，而是用 jSquash 提供的 WASM 编解码器：MozJPEG、libwebp、libavif、libjxl、oxipng 和 resize。原因是 canvas 只能输出 JPEG / PNG / WebP，压缩率明显不如这些编码器，PNG 也得不到任何优化，而且所有编码参数都由浏览器决定。

解码优先用浏览器原生能力，浏览器解不了的再交给 WASM。HEIC 例外，在所有浏览器上都用 libheif-js 解码，因为原生解码拿不到 ICC 和 EXIF。JXL 用 jSquash 解码，结果按 sRGB 处理。编解码在一个 Web Worker 池里运行，池大小约为 CPU 核心数的一半。每个编解码器按格式动态加载，wasm 由本站托管，不从 CDN 拉。

色彩空间按原图保留，解码时不转换成 sRGB。JPEG、PNG、WebP 编码后，把原图的 ICC 写回容器。jSquash 的 AVIF 和 JXL 编码接口不接受 ICC，所以输出这两种格式时，广色域图片要先转成 sRGB，界面上会提示。EXIF / XMP 默认去掉，因为里面有 GPS、相机型号这类隐私信息；ICC 不涉及隐私，所以一直保留。只有 RGB 的 ICC 才会写回。CMYK 和灰度配置文件不能放进 RGB 结果，这类图片交给浏览器按 ICC 转成 sRGB。内嵌的 sRGB 配置文件看作未标注，可以直接丢掉。HEIC 和 AVIF 如果只带 nclx、没有 ICC：原色是 Display P3 时，写入一份内置的 CC0 Display P3 ICC；是 sRGB 时什么都不写；其他情况转成 sRGB。AVIF 用浏览器原生解码，不做色彩转换，colr 盒由我们自己的 ISOBMFF 解析器读取。如果压缩结果比原图大，就回退到原图，但回退前同样要去掉 EXIF / XMP；原图方向不是 1、又没开“保留元数据”时不回退，因为去掉 EXIF 后原图会显示成转错方向的样子。打开“保留元数据”开关后，JPEG、WebP、PNG（eXIf）会把 EXIF 写回去，方向值改为 1，因为解码时方向已经应用到像素上了。

## Considered Options

- **只用浏览器原生编码**：不用加依赖，但输出格式少，压缩率低，PNG 也没法优化。
- **heic2any**：MIT 协议，但 2023 年后就没人维护，用的 libheif 版本也旧。**heic-to** 是 libheif 的封装，包比 libheif-js 大得多。
- **libheif-js 的协议是 LGPL-3.0**：可以接受。它只作为独立的动态模块加载，没有静态链接进我们自己的代码，用户也可以替换它。
- **所有图片统一转成 sRGB**：实现最简单，但 iPhone 等设备拍的 Display P3 照片会丢掉色域。所以只在 AVIF / JXL 这两种做不到保留的格式上转换。
- **改 AVIF 的 colr 盒或 JXL 的容器，把 ICC 写进去**：工作量大，也容易出兼容问题，以后需要时再考虑。

## Consequences

- 新增依赖 `@jsquash/*` 和 `libheif-js`，只在 Worker 一侧 import；编解码层位于 `src/shared/image/`，由 `image-compressor` 与 `image-editor` 共用（见 ADR-0014）。
- ICC 和 EXIF 的读取与写回（JPEG 的 APP1/APP2 段、PNG 的 iCCP/eXIf 块、WebP 的 VP8X/ICCP/EXIF 块）由 Entry 自己实现，需要单元测试覆盖。
- wasm 作为 Workers 静态资源部署，单个文件不能超过 25 MiB。实际最大的是 AVIF 编码器，约 3.5 MB。
- 站点没有跨源隔离（COOP/COEP），用不了 wasm 线程。jSquash 的 AVIF、JPEG XL 和 OxiPNG 多线程构建由 `vite.config.ts` 里的 `jsquashSingleThread` 插件换成 stub，不会打包进来。
