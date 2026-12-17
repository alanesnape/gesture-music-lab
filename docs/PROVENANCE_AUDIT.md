# Gesture Music Lab 来源与架构审计

2026-12-17 · 第一阶段 · 供维护者、集成人员及权利复核人员使用

> 本文记录第一阶段的历史快照。下文的“当前”指当时的审计基线。独立分支已移除的脚本链接指向该基线。第五阶段改动见[迁移报告](MIGRATION_REPORT.md)。

**当前改编版仍含 Gesture Synth 代码。** 建议隔离整个现场引擎，先解除编配、教学、数据校验和录制对它的依赖。四个主页面、曲库、个人资料、媒体管理和账号同步有清晰的本项目演进记录，可以优先保留其产品行为。能否复用具体文件，须另看代码来源、素材许可和贡献者授权。

本报告包含源文件位置和比对证据。独立实现团队只接收经过审核的[功能规格与目标架构](ENGINE_ARCHITECTURE.md)。[迁移计划](MIGRATION_PLAN.md)供集成与验收人员使用。本次没有实现引擎或作出商用放行决定。

## 1. 审计范围和证据强度

| 证据基线 | 核查结果 |
| --- | --- |
| [发布基线 M](https://github.com/alanesnape/gesture-music-lab/tree/3ae1be5a2fe11a557e0b9ba0b46610a8799b4f02) | `main@3ae1be5a2fe11a557e0b9ba0b46610a8799b4f02`，树 `40a4999dd930d586289efe8ffabf6a7eaf924621`。58 个文件，19 个可达提交。下文无前缀的路径和行号均指此处。 |
| [开发基线 D](https://github.com/alanesnape/gesture-music-lab/tree/75d3e90a91b8003416a5e4fc9925b4186f989ece) | `dev/phase-3-personalization` 和 `dev/phase-3-ui-refresh` 同指 `75d3e90a91b8003416a5e4fc9925b4186f989ece`。117 个文件，22 个可达提交。含源码、开发文档、工具、测试、SQL 与可选服务。 |
| 分支和历史 | 新建审计分支前有 16 个远端分支。其归档、设计、产品和早期开发分支顶点都在 M 或 D 的历史中。两线合计 26 个不同提交，132 个历史路径、274 个不同文件对象。初始提交只含 README。未重写历史。 |
| [上游 U](https://github.com/ericwei97-cloud/gesture-synth/tree/7ee25ba8c30f0a0cf544835a2dae199e4b7b9484) | `ericwei97-cloud/gesture-synth@7ee25ba8c30f0a0cf544835a2dae199e4b7b9484`，核对 7 个文件和 14 条主线提交记录。上游最后一次主线提交早于本库首次发布。首次发布没有锁定导入 SHA，U 是比对基准。 |

**方法。** 枚举 Git 树，按对象 ID 比对同路径和更名文件，检查历史变更、署名、分支关系、构建名单和配置。对上游与本库的可读文本做连续整行比对，仅忽略换行符差异，再核对职责、调用链和新增时间。对脚本解析静态导入、再导出和字面量动态导入，另查动态 URL、DOM、事件、样式和数据协议。二进制按格式、摘要、来源记录核查。没有把代码行数、提交者、同名函数、音乐常识或使用同一 Web API 单独当成归属证据。

下列标记可以叠加，判断对象可以小到一个函数。**继承**有直接文本或对象证据。**衍生**有明确署名和对应行为或结构。**项目新增**有本库演进及功能证据，是独立开发候选。**第三方**另看其条款。**待核**表示证据不足。另标**耦合**的新增功能需要换接口，依赖关系本身不能证明代码复制。强度“高”描述来源证据，不能代替权利证明。

## 2. 从发布记录还原开发过程

| 提交或区间 | 观察与影响 |
| --- | --- |
| `bb0c9e4` → [40ef3de](https://github.com/alanesnape/gesture-music-lab/tree/40ef3de9606d7fe5bd1e8e066bddb4f76a7f8acf) | 2026-12-01 首次发布改编版，带 Eric Wei 许可、HTML、图标及混合压缩包 `assets/index-Dqsv4iTw.js`。首次入库时已有扩展，缺少改编前后的逐步提交、原构建清单和源码映射。 |
| [0c30f08](https://github.com/alanesnape/gesture-music-lab/blob/0c30f0879d1dcab99dd0436d0611057965333694/README.md#L36-L40) → `07c6026` | 12 月 13–15 日出现三个可读核心模块和手势图。`eafb98e` 加全屏，`2e6333a` 加试听，`80a77c1` 至 `5d248b1` 演进教学与读数。`fe83d90` 的三份设计研究内嵌带署名的合成代码。`129f53c`、`f2beffe`、`bf87bfa`、`07c6026` 演进乐谱、目录与外观。[历史署名](https://github.com/alanesnape/gesture-music-lab/blob/07c6026fa07ca730c027055b36fad456cd73456f/README.md#L57-L61)还记录了 AI 辅助工作。 |
| `07c6026` → D | 两线共同祖先为 `07c6026`。开发线 `ef0ecd1` 加舞台、编配和数据库，`a0431da` 接曲库和本地版本，`fa30015` 加教学与录制，`598b1d2` 加账号、同步、个人化与网关，`1d35807` 更新登录，`f53532d` 加静态发布工具，`75d3e90` 更新界面。 |
| `07c6026` → M | [2592a1c](https://github.com/alanesnape/gesture-music-lab/commit/2592a1cec3caae8ca80b781464b2cda8e49c7f96) 指明源为 `f53532d`，[ad8aa92](https://github.com/alanesnape/gesture-music-lab/commit/ad8aa92180f423b03c48476a9707cc44106b3fc6) 指明源为 D。两次均系静态快照，各有 44 个同路径文件与源完全相同。两者都只有一个父提交。`07e37cd` 再更新视觉，`3ae1be5` 分离 Home、Explore、Create。M 与 D 现有 39 个同路径对象一致。 |

**维护影响。** 仅查看发布线的 `git blame` 会把许多早期开发成果归给一次发布。直接运行 D 的[构建器](https://github.com/alanesnape/gesture-music-lab/blob/75d3e90a91b8003416a5e4fc9925b4186f989ece/tools/build-pages.mjs)会遗漏后来的脚本、样式、封面及页面改动。以后应以 M 的体验为基线，分项验证 D 的工具和服务。

## 3. 可以复核的核心来源

上游 [main.js](https://github.com/ericwei97-cloud/gesture-synth/blob/7ee25ba8c30f0a0cf544835a2dae199e4b7b9484/main.js) 的 Git 对象为 `acfcc38e680f5790c262077b2d2ed625acbc1a8e`。以下只列位置和证据类型，不提供用于移植的代码。

| 对象 | 证据 | 判断与处置 |
| --- | --- | --- |
| 历史入口和压缩包 | U 的 `index.html` 267–298、303–313、321–356 分别与 `40ef3de:index.html` 11–42、58–68、84–119 整段相同。压缩包对象 `08e9e9c6062c076800976174052867a92fd0385a` 在 D 仍存在，M 已无此文件。 | **继承 + 衍生，高**。当前入口已改版，不能把旧入口的匹配直接算到新入口。压缩包内部各片段版本待核，不将其用于新工程。 |
| [music.js](https://github.com/alanesnape/gesture-music-lab/blob/3ae1be5a2fe11a557e0b9ba0b46610a8799b4f02/assets/music.js) 的音频控制 | U 585–592、595–603、638–648 分别与 M 251–258、261–269、309–319 逐行相同，包括特征性注释。U 585–607 与 `0c30f08` 版 213–235 也相同。U 379–391 与 M 73–85 的音阶数据相同，单独证明力弱。 | **继承，高**。这是仍在使用的代码。音频初始化、表现控制、声部管理混有后续改动，整模块隔离。 |
| 手势、和声及音色 | U 26–127、229–331、413–575 与 M `music.js` 3–71、155–175 在判读、稳定、调性及发声语义上对应。历史署名将手动映射和三种合成音色归于 Eric Wei。M 88–153、198–242、243–404 混合了不同来源的音色、乐句和合成处理。 | **衍生 + 项目扩展，高**。历史署名将自动乐句、弦乐与拨弦音色扩展归于 Fanqi Zhu。`788c687` 增加音高读数与峰值控制。保留用途，重新设计手势词汇、配器与声音，不移植参数或时序。 |
| [instrument.js](https://github.com/alanesnape/gesture-music-lab/blob/3ae1be5a2fe11a557e0b9ba0b46610a8799b4f02/assets/instrument.js) | 文件首行署名。U 335–365、774–1119 对应 M 224–236、436–447、480–495、532–628 的运行职责与手势语义。M 170–196、295–309、575–588、646–675 还有本地试听、录制出口、练习反馈和挂载逻辑。 | **衍生 + 新增耦合，高**。此项依据是署名和行为沿革，未把整文件判为逐字继承。设备、事件、声音和 DOM 生命周期须分开。 |
| [visuals.js](https://github.com/alanesnape/gesture-music-lab/blob/3ae1be5a2fe11a557e0b9ba0b46610a8799b4f02/assets/visuals.js) | U 723–736 与 `0c30f08` 版 40–53 曾完全一致，该段后在 `eafb98e` 改动。U 129–226 与 M 10–42 存在特征性配色和能量绘制对应，M 439 仍会调用。M 61–378 包含粒子及轮廓扩展。 | **历史继承，当前混合衍生**。粒子模式有本项目署名，具体来源仍需复核。隔离现场渲染，保留相机和抽象场景的产品选择。录制专用画布另审。 |

上游还有未合并的 [PR #5](https://github.com/ericwei97-cloud/gesture-synth/pull/5/files)，涉及引导歌曲和手部图片。其文件清单与 M 没有相同 Git 对象。功能相近不足以证明复制，主线未收录也不足以证明本项目首创。当前没有证据能唯一确定首次改编所依据的构建。

## 4. 当前文件清单与保留边界

M 的 27 个 JS、11 个 CSS、9 个 SVG、5 个 WebP 和 6 个其他文件全部列在下表。除写明完整路径外，脚本、样式和 `art/` 均相对 `assets/lab/`。大括号表示逐个同后缀文件。新增判断为中等至高置信度，独立权利仍须查证。

| 文件 | 来源及定位 | 建议 |
| --- | --- | --- |
| `.nojekyll`、`README.md`、`index.html`、`LICENSE` | Pages 标记、本项目说明与入口、上游许可。入口 33–45 加载界面，62 保留改编署名 | 保留历史及声明。页面外壳可优先保留，复核内嵌图形 |
| `assets/{instrument,music,visuals}.js` | 继承、衍生及项目扩展并存，见第 3 节 | 整体隔离，不作为新实现依赖 |
| `assets/fullscreen.js` | `eafb98e` 项目新增，依赖页面节点、原生全屏及回退状态 | 保留交互，改成随舞台挂载和释放的外层能力 |
| `assets/guide/{1,2,3,4,5,6,7,sequence}.svg` | `0c30f08` 增，`bf87bfa`、`07c6026` 修订。历史记载 AI 辅助技术插图，逐图来源待核。承载旧教学语义 | 归档原图，新词汇重新设计图示 |
| `app.js`、`fluid.js` | 项目新增。前者连通 Home、Explore、Create、编辑、演奏、My Studio、消息草稿和路由。后者负责导航、转场、弹层。`app.js` 239、523–531、548–599 直接消费旧提示和舞台状态 | 保留信息结构、主题、交互与可访问性。替换提示、试听、重录接线 |
| `{base,library,personal,stage,recording,takes,auth,apple,apple-editor,apple-stage,sections}.css` | 项目视觉层，晚期 4 张样式表只见于发布线。舞台有旧 DOM 选择器，`apple-stage.css` 还内嵌 SVG | 以 M 做视觉回归，复核图形和选择器，避免把旧引擎节点当作新接口 |
| `catalog.js`、`arrange.js` | 项目曲目与编配功能。后者 1–21、40–76、118–159 把音乐、手势、音色和提示编在一起，明确引用 Eric Wei 实现 | 通过权利审核后保留曲目和编辑意图。解开和弦文本与控制方案，重做可演奏性判定 |
| `stage.js`、`ghost.js`、`preview.js` | 项目新增且深度耦合。舞台 1–57、289–304、331–382 通过旧音高与姿态判定。Ghost 8–24 重复旧几何语义。试听 2–35 直接操作合成器内部状态 | 保留练习、无相机试听和提示体验，重做判定、图示数据与声音出口 |
| `profile.js`、`preferences.js`、`intent.js` | `598b1d2` 新增。资料页手选或本机测音、偏好、对比与恢复可分离。`intent.js` 77–99 反向构造手形并调用旧识别 | 保留档案、偏好与确认流程。独立验证音乐范围与设备可行性，不移植旧判定样本 |
| `library.js`、`take-store.js`、`takes.js`、`trim.js` | 项目新增。库校验依赖编配。媒体元数据、分片、成品、回放和另存可单独运行或解耦 | 保留持久化与媒体格式，禁止通过新编配器过滤旧存档 |
| `recording.js`、`capture.js`、`recording-stars.js` | `fa30015` 新增。录制控制依赖现场音频节点，捕获与录制用星空有独立画布和频谱输入 | 保留干净输出、分轨电平、录制流程。换音频接入点，单独核查录制画布 |
| `account.js`、`auth.js`、`cloud.js`、`sync.js`、`config.js` | 项目新增和外部服务集成。配置为浏览器公开参数。登录、私有同步、冲突处理与媒体上传分层 | 保留账号边界。配置按环境注入，实测权限，不把凭据送入音乐事件 |
| `icons.js`、`LUCIDE-LICENSE.txt` | 第三方图标与声明 | 保留完整双来源声明，核对版本和变更 |
| `favicon.svg`、`art/{moon,day,night,collection,acoustic}.webp`、`docs/ARTWORK.md` | 项目标识与生成图记录。现有标识在 `07e37cd` 改版。旧封面需跨分支取证 | 视觉保留候选，逐项核对来源，见第 6 节 |

### 影响范围超出舞台

从 `index.html` 的模块入口沿导入图可到达全部 27 个本地脚本。按文件路径去掉查询串后，**23 个产品脚本中 13 个可到达旧音乐模块**。这是静态可达性，不能推断每条路径都在每次访问时执行。浏览器按 URL 区分模块，审计计数已合并版本查询串。

- 直接五个是 `arrange`、`ghost`、`intent`、`preview`、`stage`。舞台还动态加载 `instrument` 和 `fullscreen`。前者引入 `music` 与 `visuals`，协调设备、DOM、检测和音频。
- 间接八个是 `app`、`account`、`library`、`preferences`、`profile`、`recording`、`sync`、`takes`。例如 `sync → library → arrange → music` 和 `preferences → intent → music`。`takes` 只为转义文本导入 `library`，`recording` 又经 `takes` 取存储接口。这两条依赖可以先拆。
- 导入图之外，`instrument.js` 244–249、575–588 从声音内部读数，练习用直接回调，Ghost 订阅 `gesturelab:hands`，视觉订阅 `gesturelab:pitches`，录制按钮订阅 `gesturelab:session`。`recording.js` 128 从 `instrument.js` 297–309 获取内部节点，`capture.js` 120–190 依赖其上下文。只换入口或事件名会遗漏这些接点。
- `library.js` 17–49 在读取时重新编配并过滤失败条目。`app.js` 57–65 后续保存可能覆盖原始内容。`sync.js` 29–44 遇到丢行会拒绝同步。**迁移必须从未经过滤的原始记录开始。**

### 开发线和历史额外范围

| D 或历史位置 | 来源、用途及边界 |
| --- | --- |
| `db/001–006*.sql`、`db/test.mjs` | 项目新增数据库、访问策略、私有媒体、快照与权限修订和隔离测试。表中规划的社区功能不能证明线上开放。未查询生产数据库 |
| `server/{main,provider,budget}.mjs`、`Dockerfile`、`.env.example`、`README.md` | 可选编配服务，Node HTTP、SQLite 预算、Supabase 身份及 OpenAI Responses API。`main.mjs` 6、`provider.mjs` 3–4 依赖旧编配，容器还复制 `assets/music.js`。M 无网关，`aiUrl` 为空 |
| `tools/` 五项、`tests/` 22 项、`docs/` 15 项、`.gitignore` | 本项目的静态构建、登录配置、预览、模板准入、发布说明及测试资料。`validate-templates.mjs` 5–7、音乐和手势夹具调用旧实现。保留产品场景，隔离算法期望值。D 的本地配置加载器与 M 的生成配置不同 |
| D 的 `assets/` 历史项 | 旧打包文件、`gallery-index.{js,css}`、`score.{js,css}`、`site.css`、`lesson-hands.css`、`onboarding.js`、`studio.js`、`idle-hand-map.svg` 和字体。组合了项目展示层、旧教学语义和第三方材料。不能因静态入口未引用就随新包分发 |
| 仅旧提交 | `fe83d90:studies/` 的目录及 A/B/C 三个 HTML 是设计探索，三页均含许可和旧合成器。`bf87bfa` 的 Manrope 字体与 OFL 文件后来被替换。只保留为审计记录 |

## 5. 软件、模型与服务许可

### 项目本身

本库 [LICENSE](../LICENSE) 与 [U 的专用许可](https://github.com/ericwei97-cloud/gesture-synth/blob/7ee25ba8c30f0a0cf544835a2dae199e4b7b9484/LICENSE) 同为 `c5b5b535fb4fe6edc2644f188afaf9585f06cca0`，自 `40ef3de` 未变。许可列出个人、教育和非商业用途，分享改编须署名，商业用途需作者许可。上游 [package.json 第 13 行](https://github.com/ericwei97-cloud/gesture-synth/blob/7ee25ba8c30f0a0cf544835a2dae199e4b7b9484/package.json#L13) 和锁文件根条目写有 ISC。该字段早于 `405e2be` 增加专用许可和 `0daa8ff` 增加 [README 许可说明](https://github.com/ericwei97-cloud/gesture-synth/blob/7ee25ba8c30f0a0cf544835a2dae199e4b7b9484/README.md#L22-L24)。

**不能凭 ISC 字段放行现有改编版商用。** 若继续使用受限部分，先取得覆盖拟议用途的明确书面授权。若走独立路线，复核新交付物的完整依赖、保留模块的权属和可授权范围。仓库未见针对全部新增贡献的单独商业许可或完整权利转让记录。保留根许可、入口页脚、README、脚本头部、图标许可和历史通知。本报告是工程取证与风险分流，不构成法律意见。

### 运行时清单

M 和 D 均无本项目的 npm 清单、锁文件或自定义 Actions 工作流。M 是静态站点，依赖分散在 URL、动态加载、内嵌图形和平台服务中。

| 依赖和证据 | 许可与对策 |
| --- | --- |
| [MediaPipe Tasks Vision 0.10.35](https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/package.json) · `instrument.js` 15、224–236，jsDelivr 的 ESM 和 [WASM 文件集](https://data.jsdelivr.com/v1/package/npm/@mediapipe/tasks-vision@0.10.35/flat) | 包声明 [Apache-2.0](https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE)。实取 `vision_bundle.mjs` 136,993 字节，SHA-256 为 `55d7ab624fbb70dcc5adc4ae6d7ea9cfcb569139d3dbfbf2b1deafcb966bc0fe`。现入口按版本加载，未见本地逐件校验。发布时锁定实际使用的加载器、WASM 变体及其随附声明 |
| [Google 手部模型](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) · `instrument.js` 16，float16 第 1 版，内含检测和关键点两份 TFLite 文件 | 单独核对 [Google 文档](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker)链接的 [模型卡](https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full)，标注 Apache-2.0。实取 7,819,105 字节，[文件 SHA-256](https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full/blob/main/hand_landmarker.task) 一致，为 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1` |
| [Supabase JS 2.120.1](https://github.com/supabase/supabase-js/blob/v2.120.1/LICENSE) · `auth.js` 22–42、69–74，按需从 jsDelivr 或 unpkg 获取 UMD | MIT。两源实取均为 223,362 字节，与内置 SHA-384 完整性值匹配。[包依赖](https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/package.json)含同版 auth、functions、postgrest、storage、realtime JS，均 MIT。再下层有 tslib 2.8.1（0BSD）、@supabase/phoenix 0.4.5 和 iceberg-js 0.8.1（MIT）。包依赖不代表全部服务启用 |
| [Lucide 与 Feather](https://lucide.dev/license) · `icons.js` 本地图形路径 | [随库声明](../assets/lab/LUCIDE-LICENSE.txt)包含 Lucide ISC 和指定 Feather 图标 MIT。保留两份版权及许可文本。源版本未锁定，`stage.js` 60–68、入口搜索图标等内嵌 SVG 还需逐个确认 |
| `auth.js` 186 起的 Google 登录标志、`config.js`、`cloud.js` | Google 标志按[登录品牌规范](https://developers.google.com/identity/branding-guidelines)复核。Supabase 托管认证、REST、RPC 和对象存储适用独立服务条款。`teamEmailOnly` 控制部分文案，`auth.js` 334–375 还依据远端设置显示登录选项，不能据此前端标记证明团队限制已强制执行 |
| 浏览器 API 和设备字体 | Web Audio、Canvas 2D、MediaDevices、MediaRecorder、IndexedDB、Web Storage、Web Crypto、Fullscreen 等由浏览器提供。M 使用系统字体，未打包字体、录音、音源样本、模型或 WASM。媒体导出格式需按目标市场和分发方式评估 |

目前静态树中可见主许可和图标声明，未见单列的 MediaPipe、模型与 Supabase 分发许可包。按实际托管、打包和分发方式复核 [Apache-2.0 第 4 节](https://www.apache.org/licenses/LICENSE-2.0)的许可副本、适用 NOTICE、变更标注，以及 MIT 等版权与许可保留要求。检查 CDN 产物及内含依赖，记录具体字节，避免把项目根许可覆盖到其他组件。

**数据边界。** 本库代码在浏览器处理关键点。加载模型和 SDK 仍有网络请求，按 [MediaPipe 条款](https://developers.google.com/edge/mediapipe/legal/tos)和实际版本复测指标流量、告知及同意。显式录制可能包含影像或人声，登录并主动同步后可上传私人媒体及档案。本次仅核对代码和静态资源，未使用真实账号、录音或相机，也未抓取运行时流量。

### 开发、历史与上游专属依赖

- D 文档指定 Node 24、Chrome、[Playwright 1.62.1](https://registry.npmjs.org/playwright/1.62.1) 和 [PGlite 0.6.3](https://registry.npmjs.org/@electric-sql/pglite/0.6.3)，后两包均声明 Apache-2.0。PGlite 内含 PostgreSQL 组件，容器基底 `node:24-bookworm-slim` 含 Node 与系统包。若交付镜像，按实际摘要另审 MIT、PostgreSQL 和各系统包条款。Chrome、Python 预览服务与外部 API 并未打入 M。`tests/vision-browser.mjs` 引用的外供 `pointing_up.jpg` 未入库，图片使用权待核。
- 历史 Manrope 和 D 的 Inter Tight 各有 SIL OFL 1.1 文本。M 已无字体文件。旧压缩包引用 0.10.14 的 MediaPipe WASM 路径，其内嵌 JS 构建版本待核。
- U 的锁文件列出 Vite 8.1.3（MIT）、MediaPipe 0.10.35（Apache-2.0）、Vercel Analytics 2.0.1（MIT）、Speed Insights 2.0.0（Apache-2.0）。U 还有 Clarity 集成记录。M 没有检出对应的 Vite 构建配置或 Vercel、Clarity 运行入口，不将上游清单照搬为当前运行依赖。

## 6. 内容和未决权利

| 项目 | 已核实 | 仍需取得的证据 |
| --- | --- | --- |
| [八首伴奏练习](../assets/lab/catalog.js) | Sunroom、Blue Hour、Night Drive、After Rain、Sunday Coffee、Paper Moons、Tidal Glass、Electric Bloom。均为 v1，标注 `original` 和 `authored`，共 60 个步骤。按 ID 与 D 逐条深比较相同。无内附人声或商业唱片录音 | 逐曲的创作底稿、作者确认、授权范围。保留乐句、和弦和节拍，旧控制映射和音色引用另行转换 |
| D 的 `remember-me` | [开发目录](https://github.com/alanesnape/gesture-music-lab/blob/75d3e90a91b8003416a5e4fc9925b4186f989ece/assets/lab/catalog.js#L11-L29)标为提供者交付的简化伴奏，只有试听节拍。发布名单已排除。D 的 `tests/stage.mjs`、`tests/sync.mjs` 等仍以它为测试样本 | 保持发布排除，商业分发、改编及测试素材使用范围待证。不把用户提交或测试通过等同于授权 |
| `moon.webp`、`day.webp`、`night.webp` | `07e37cd` 引入，[当前美术记录](ARTWORK.md)有生成说明和提示。`apple.css` 103–128 等引用 | 保存原生成记录、工具适用条款和输入素材权利凭据 |
| `collection.webp`、`acoustic.webp` | [D 美术记录](https://github.com/alanesnape/gesture-music-lab/blob/75d3e90a91b8003416a5e4fc9925b4186f989ece/docs/ARTWORK.md)说明用 ImageGen 生成。前者对象 `e18ffb3b`，后者与 D 的 `remember-me.webp` 同为 `28d8a6bc`，构建时更名。`library.css` 13、39–41、66、160 仍引用 | 补齐跨分支的生成记录。文件名与歌曲的权利分开核查 |
| 标识、插图、舞台线条和文字 | 当前 `favicon.svg`、内嵌图形、技术插图有提交记录。部分旧内容注明 AI 辅助 | 按图核实作者、工具来源、品牌授权及允许的使用范围。无法证实时换成自行创作的素材，继续保存原始声明 |
| 个人创作和媒体 | 手输和弦、音域、录制文件与片段来自运行时，未随仓库入库 | 仅按用户选择处理和同步。公开传播、训练、样例展示需另有依据。不得抽取真实用户素材作新引擎测试集 |

## 7. 复核记录与限制

以下命令在有两条历史的完整克隆中只读复核。路径为 M，开发测试须在 D 的独立副本中执行。

```sh
git merge-base 3ae1be5 75d3e90
git rev-list --count 3ae1be5 75d3e90
git ls-tree -r 3ae1be5
git ls-tree -r 75d3e90
git diff --name-status --find-renames 75d3e90 3ae1be5
git log --oneline 3ae1be5 75d3e90 -- LICENSE assets/music.js assets/visuals.js assets/instrument.js
git blame 3ae1be5 -- assets/music.js
git show 40ef3de:README.md
git show 75d3e90:tools/build-pages.mjs
```

在 D 的隔离导出目录使用 Node 24.24.0 运行以下原有测试。共 52 项通过，0 项失败，含本机回环与模拟上游。另用 D 的 `tools/validate-templates.mjs --release -` 检查 M 目录导出的八首 JSON，结果 8 份素材、60 步、无待审项或校验错误。这只证明旧校验器接受这些数据。

```sh
node --test tests/music-engine.mjs tests/factory-cli.mjs tests/stage.mjs tests/ghost.mjs tests/intent.mjs tests/intent-gateway.mjs tests/profile.mjs tests/cloud.mjs tests/sync.mjs
```

未重跑浏览器、真机和数据库套件，未验证线上发信、注册限制、实际行级策略、生产部署内容或真实跨设备同步。已核查可达文件和历史，无法据此排除未入库来源、私有协议或第三方构建中未披露的材料。优先补证改编来源、贡献权利、曲目与图形，再对拟发行产物做一次独立复审。
