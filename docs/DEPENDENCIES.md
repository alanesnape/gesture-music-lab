# 依赖、模型与素材清单

审查日期为 2026-12-17，源码固定在 [E · e90328c](https://github.com/alanesnape/gesture-music-lab/tree/e90328c411f82c9a8c52b939f55221f9c3ab6a99)。下文区分代码仓库、浏览器实际获取的资源及开发工具。只查 [package-lock.json](../package-lock.json) 会遗漏模型、图标、登录 SDK 和云服务。许可正文及保留声明见 [THIRD_PARTY_NOTICES](../THIRD_PARTY_NOTICES.md)。审核结论限于已核验版本。

## 运行路径

| 入口 | 本地调用与外部材料 | 访问条件与边界 |
| --- | --- | --- |
| 首页、曲库、编配、预览、和弦垫 | `assets/lab` → `score、player` → 乐理、排程、Web Audio，另用浏览器存储和本地 WebP、SVG | 无需手部模型。已有账号可能恢复会话 |
| 产品舞台 | [live.js](../assets/lab/live.js) → camera → tracking → MediaPipe Tasks Vision JS、WASM、Google 模型 → gestures → controls → mapping、player、visual、Ghost | 用户发起并获得摄像头后下载。默认按帧本机处理。未见向识别服务上传视频的路径。相机受阻可用和弦垫 |
| 本地实验页与测试 | [跟踪适配器](../src/engine/tracking/mediapipe.js)读本地 `node_modules`、`.gesture-models`，浏览器测试也可将外部 URL 路由到同版本本地文件 | `npm ci` 后用 `npm run model` 安装。两目录均不入库。实验录制与产品录制的接入范围见[来源复核](INDEPENDENT_ENGINE.md) |
| 产品录制和同步 | [capture.js](../assets/lab/capture.js) → MediaRecorder、Canvas、Web Audio、IndexedDB。账号功能经 [auth.js](../assets/lab/auth.js)、`cloud.js`、`sync.js` 使用 Supabase Auth、RPC 和对象存储 | 录入视频、混入麦克风、保存及同步媒体与关键点推理是不同的数据流。启用同步时可能传输录音和含人物的视频。测试使用替身，未读写线上账户 |
| 可选服务 | [config.js](../assets/lab/config.js) 含公开客户端配置，`aiUrl` 为空。Google 登录含品牌图形和跳转 | 空配置不代表已接入其他生成模型。公开客户端配置不能替代服务端授权。OAuth、CDN 和存储适用各自服务条款 |

## 视觉 SDK

- [npm 发布包](https://registry.npmjs.org/@mediapipe/tasks-vision/0.10.35) `@mediapipe/tasks-vision@0.10.35` 是唯一锁定的直接运行依赖。核过锁文件 SHA-512、安装目录及 [jsDelivr 公开清单](https://data.jsdelivr.com/v1/package/npm/@mediapipe/tasks-vision@0.10.35/flat)，13 个文件大小和摘要均一致。另从 [产品 CDN 目录](https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/) 下载以下 7 个运行候选文件，内容均与 npm 包一致。运行时依据 Worker 和 SIMD 能力选择，不会每次加载全部变体。
- [版本源码许可](https://github.com/google-ai-edge/mediapipe/blob/v0.10.35/LICENSE) 与 npm 声明为 Apache-2.0。该 LICENSE 另列文本语言检测目录中的 Lucent 条款，未证实其被链接进 Vision。发布包无单独的 LICENSE / NOTICE 文件。声明文件和源映射中可见 MediaPipe、Google 与 Closure Library 署名。需向发布者核实 WASM 内部链接清单、随附许可和 NOTICE。外层 npm 清单不能证明原生库依赖已穷尽。
- 产品按固定版本动态导入，尚未在运行时对 JS 和 WASM 逐文件强制校验。下表为核查日快照。建议发布流水线用允许清单比对，必要时在许可和通知完备后自托管，验证跨域、缓存更新及降级。

| SDK 相对路径 | 字节 | SHA-256 |
| --- | ---: | --- |
| `vision_bundle.mjs` | 136993 | `55d7ab624fbb70dcc5adc4ae6d7ea9cfcb569139d3dbfbf2b1deafcb966bc0fe` |
| `wasm/vision_wasm_internal.js` | 322044 | `e7fd9858e8e8f221d9b96eddc11f8e077f263e0b7bbd79d3cbe882b134274f8c` |
| `wasm/vision_wasm_internal.wasm` | 11153617 | `6a5c64584c2ab61c763b6e204afbdbc7ce1caf7f5216187322bca8df94f646bc` |
| `wasm/vision_wasm_module_internal.js` | 322082 | `1f1d6215324a1fe62f6742d49a3db911170987ca18ad8c1b75f1a1c82acf2b44` |
| `wasm/vision_wasm_module_internal.wasm` | 11153641 | `617b8e0248dbd27e9d7ece4218004eae4cefb499196d1bb4fa0e3fef21708756` |
| `wasm/vision_wasm_nosimd_internal.js` | 321847 | `438d1fe8ff7f4d946025bc211c291543c037d8a3785ed4eee60f1f521b236296` |
| `wasm/vision_wasm_nosimd_internal.wasm` | 10481398 | `8a3092d34c79d3f57e6ba8592105e8a90f6b07c27891ffecd14cca428bfd3e31` |

## 独立核验的手部模型

[Google Hand Landmarker 文档](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker)指向 [Full 模型卡](https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full)。该卡及 [Google 模型 PDF 第 2 页](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Hand%20Tracking%20%28Lite_Full%29%20with%20Fairness%20Oct%202021.pdf#page=2)列出 Apache-2.0。以[公开文件摘要](https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full/blob/main/hand_landmarker.task)关联[实际下载的 float16/1](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task)和[运行时校验](../src/engine/tracking/model.js)。核查时 latest 同摘要，未来仍须固定版本。

| 材料 | 字节 | SHA-256 |
| --- | ---: | --- |
| `hand_landmarker.task` | 7,819,105 | `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1` |
| `hand_detector.tflite`，附 palm 标签 | 2,339,878 | `945f713bc23570bd4ed60f848c401dc8eaf95713183d43ba14cf12e467d27a7d` |
| `hand_landmarks_detector.tflite`，附 Left、Right 标签 | 5,478,949 | `6acda74af3fbf40e68265c20c7394b2bad81a16a481dcd79ad7a081887c3d6b9` |

两份 TFLite 元数据均标为 MediaPipe、版本 1，license 字段为空，包中没有独立许可文件。应归档卡片、下载来源、摘要和 Apache 文本。模型卡的适用范围与限制也需保留，避免身份识别、监视或把弱光、遮挡下的预测作为可靠判定。未发现其他随站点发布的机器学习模型。

## 账号与云服务

[登录加载器](../assets/lab/auth.js)固定 [jsDelivr](https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/dist/umd/supabase.js) 及备用 [unpkg](https://unpkg.com/@supabase/supabase-js@2.120.1/dist/umd/supabase.js) 的 UMD 文件，均为 223,362 字节，SHA-256 为 `cd6b2c20154d569a06b18f3e73493db0e2d59b2ae44dd8317a046a8613ca5246`。两者与 [npm 包](https://registry.npmjs.org/@supabase/supabase-js/2.120.1)内容、代码中的 SHA-384 SRI 一致。该 SDK 未经本仓库 npm 安装。

| 父项 | 直接依赖 | 条款 |
| --- | --- | --- |
| `@supabase/supabase-js` 2.120.1 | 同作用域、同版本的 auth-js、functions-js、postgrest-js、realtime-js、storage-js | 六个包均带 [MIT](https://github.com/supabase/supabase-js/blob/v2.120.1/LICENSE) |
| 五个子包 | tslib 2.8.1 | [0BSD](https://github.com/microsoft/tslib/blob/v2.8.1/LICENSE.txt) |
| realtime-js | @supabase/phoenix 0.4.5 | [MIT](https://github.com/supabase/phoenix/blob/94ab442e74f5939cd277444cce94a56f1897f5d8/LICENSE.md) |
| storage-js | iceberg-js ^0.8.1，[上游锁文件](https://github.com/supabase/supabase-js/blob/v2.120.1/pnpm-lock.yaml)对应 0.8.1 | [MIT](https://github.com/supabase/iceberg-js/blob/a4069ae211af5dc6d30019dfc57677d83f4605c7/LICENSE) |

已校验这九个 npm 归档的完整性和许可文件。依赖图说明构建可能用到哪些包，不能单靠它识别 UMD 中每段压缩代码或推断实际启用的服务。保留所有 MIT 声明，另核对托管合同和后台策略。

## 开发依赖

[项目清单](../package.json)指定 Node ≥22。除视觉包外，锁文件仅有下列三项。

| 组件 | 关系 | 许可和依据 |
| --- | --- | --- |
| playwright 1.62.1 → playwright-core 1.62.1 | 浏览器自动化，开发专用 | [Apache-2.0](https://github.com/microsoft/playwright/blob/v1.62.1/LICENSE)。两包各有 LICENSE、含 Puppeteer 出处的 NOTICE 和 ThirdPartyNotices.txt |
| fsevents 2.3.2 | playwright 的 macOS 可选依赖 | [MIT](https://github.com/fsevents/fsevents/blob/v2.3.2/LICENSE) |

Node、npm、系统 Chrome、Playwright 的 Firefox 和 WebKit 浏览器、Python 审查工具均未打入站点。若交付开发环境或容器，须按实物另审。第一阶段 D 开发树的 PGlite、后端、旧字体与旧压缩包未进入 E。过去的归档若单独分发仍需按[原审计](PROVENANCE_AUDIT.md)核查。

## 素材逐项记录

- **字体**。`apple.css`、`stage.css` 等调用本机 system-ui、Helvetica Neue、Segoe UI 等。未发现随附字体二进制或线上字体请求。系统可显示某字体不授予抽取和再分发字库的权利。
- **图标**。[icons.js](../assets/lab/icons.js)有 56 个路径组。[本地声明](../assets/lab/LUCIDE-LICENSE.txt)与 [lucide-static 1.94.0](https://registry.npmjs.org/lucide-static/1.94.0) 的 LICENSE 逐字节一致。解析 SVG 子元素、保留元素顺序与属性值、忽略属性顺序和根样式后，43 组与该包图形精确匹配。再核对 [0.577.0](https://registry.npmjs.org/lucide-static/0.577.0) 和 [1.0.0](https://registry.npmjs.org/lucide-static/1.0.0)，两版均匹配 55 组。剩余 List 将包内六条路径合并为一条，按序拼接的 d 数据在三版中均相同。较早两版的声明相同，与当前仓库的版权行和 Feather 范围说明有别，全文已附入新声明。这些版本仅作对照，原导入版本未锁定。按 [Lucide ISC](https://lucide.dev/license) 和 [Feather MIT](https://github.com/feathericons/feather/blob/main/LICENSE) 保留声明。
- **其他图形**。入口搜索、`stage.js` 内嵌图标、`apple-stage.css` 数据 SVG、`favicon.svg`、`cues.js` 的绘制路径分别登记。前述图标匹配不覆盖这些文件。`auth.js` 注释指向 Google 登录资源包，仍需与[品牌规范](https://developers.google.com/identity/branding-guidelines)及原件对照。
- **封面**。五张 WebP 均沿用 M。[本库生成说明](ARTWORK.md)覆盖 moon、day、night。[D 分支记录](https://github.com/alanesnape/gesture-music-lab/blob/75d3e90a91b8003416a5e4fc9925b4186f989ece/docs/ARTWORK.md)补充 collection 和原名 remember-me 的 acoustic。下列哈希标识当前文件，不能证明所有权。

| 文件 | SHA-256 |
| --- | --- |
| `favicon.svg` | `ecee57d59e0f73c1c7a3f13ce1fc5737c0a4e8adc09dde25eee611a3d79970f5` |
| `assets/lab/art/acoustic.webp` | `bfd2307555d7c270bfa110916475ba02dae665da833c1b684bd90703bb29b34f` |
| `assets/lab/art/collection.webp` | `ff62fb9a6af03a509e4b8cf79a2ae3af94a2030b10d295190e6b1a18895c1901` |
| `assets/lab/art/day.webp` | `44a2d0c605376cdfbe163599f11d28dace1aed7694ab0f908a1451bb719e23db` |
| `assets/lab/art/moon.webp` | `23180eb224d7c8baa007c6cf7a8e45e92764c57234a228ec995b152917d4e443` |
| `assets/lab/art/night.webp` | `9ea9446cb1f41cefc10a63fc02b80b39dde7c1b091e90ee2b7ac2586ba0abe37` |

- **音色及音频**。[合成表](../src/engine/audio/presets.js)含 Soft Piano、Warm Synth、Bright Synth、Dream Pad、Deep Cello、Nylon Guitar、Retro Synth、Electric Piano、Ambient Bells、Plucked Strings、Sub Bass。乐器名描述合成近似。混响脉冲由[混音器](../src/engine/audio/mixer.js)生成。未发现打包的录音、SoundFont、采样库、外部脉冲响应或商业母带。产品[兼容表](../assets/lab/score.js)公开其中五个旧音色名及 ID。相同参数见[音色复核](INDEPENDENT_ENGINE.md)。录入的用户声音、影像和第三方表演另行授权。
- **曲库**。[catalog.js](../assets/lab/catalog.js)含 Sunroom、Blue Hour、Night Drive、After Rain、Sunday Coffee、Paper Moons、Tidal Glass、Electric Bloom，合计 60 步。`original` 与 `authored` 是库内标签。应留存逐曲创作证据。未带 D 的 remember-me 曲目。封面与歌曲需分别审查。

## 更新时复查

1. 从固定提交导出干净目录，执行 `npm ci --ignore-scripts`、`npm run model`、`npm ls --all`，核对锁文件、模型、外部 URL 和新增二进制。记录发行日期、下载者、原始条款快照、版本和 SHA-256。
2. 比较 npm 归档与实际 CDN 字节，检查构建后的 JS、WASM、图标、字体和声音。检查开发工具是否意外进入发布包。保留适用的版权与许可全文及变更说明。
3. 分别测试未授权、已授权和已登录时的网络行为，检查发布包内能否访问完整声明。服务条款与隐私检查见[商业准备评估](COMMERCIAL_READINESS.md)。
