# 独立引擎与保留材料的来源复核

2026-12-17 · 第六阶段 · `refactor/independent-gesture-engine`

**现场引擎已替换，产品仍延续原改编项目。** 在下述范围内，未定位到可明确归为 Gesture Synth 的整段算法仍在新引擎中运行。舞台结构、控制语义、五个音色名称、旧产品代码和内容都有保留。另有一层振荡器参数及一段随机数计算相同，需保留复核记录。现有证据不足以认定整套产品完全独立、权利完整或已获商用许可。

## 与第一阶段逐项对照

沿用[第一阶段审计](PROVENANCE_AUDIT.md)的 [U 上游](https://github.com/ericwei97-cloud/gesture-synth/tree/7ee25ba8c30f0a0cf544835a2dae199e4b7b9484)、[M 发布版](https://github.com/alanesnape/gesture-music-lab/tree/3ae1be5a2fe11a557e0b9ba0b46610a8799b4f02)及 [D 开发版](https://github.com/alanesnape/gesture-music-lab/tree/75d3e90a91b8003416a5e4fc9925b4186f989ece)。本次固定在[第五阶段提交 E](https://github.com/alanesnape/gesture-music-lab/tree/e90328c411f82c9a8c52b939f55221f9c3ab6a99)，下列文件数不含后续审计文档。

| 第一阶段所见 | E 的处置和证据 |
| --- | --- |
| 第 2–3 节。首次发布含继承的入口和混合包，M 仍有三份混合来源脚本 | 复验首版 HTML 三段、M 音频三段、早期视觉一段，与 U 相应行仍逐字相同。E 已删除 `assets/{music,instrument,visuals}.js` 和八张旧教学 SVG，11 个文件对象均未换名留存。D 的压缩包、旧字体、设计研究、可选服务和数据库没有移入 E。Git 历史仍含旧材料 |
| 第 3–4 节。识别、发声和舞台互相调用 | [规格](ENGINE_ARCHITECTURE.md)入库于 `9ee7c80`。[第二阶段](GESTURE_ENGINE.md) `46df30c` 新增 13 个引擎脚本，分离相机、跟踪、手部几何、滤波、校准与事件。仍由 MediaPipe 提供关键点。掌尺度归一化、关节角与动作状态由本项目处理 |
| 第 3 节。旧指形直接决定级数、转位和音高 | [第三阶段](MUSIC_ENGINE.md) `c16e685` 新增 10 个脚本，分离乐理、映射、合成和排程。产品用[左掌选格与右手捏合](../assets/lab/controls.js)，双拳切换[当前乐谱前四步](../assets/lab/player.js)。保留右手高度控音量、转腕控滤波的体验。实验页另有左手伸指数选槽，与早期交互相似 |
| 第 3–4 节。原现场绘制与独立录制画布并存 | [第四阶段](PERFORMANCE_STAGE.md) `26737a6` 新增 9 个脚本，负责画面、Ghost、事件回放与录制。U 与 M 共用的七个级数色值与[新主题](../src/engine/visual/scenes.js)的 24 个色值逐个比较，RGB 全等为 0。产品仍使用 M 的 `capture.js` 与 `recording-stars.js`，录制接点已更新 |
| 第 4 节。23 个产品脚本中 13 个可达旧音乐模块 | [第五阶段](MIGRATION_REPORT.md)新增 `controls、cues、live、player、score` 五个产品脚本。E 从入口可达 29 个 assets 脚本和 28 个引擎脚本，指向旧音乐模块的路径为 0。引擎 `performance/` 与 `recording/` 下共 4 个脚本供独立实验页使用，未接入产品入口 |

第二至四阶段记录了按规格分目录开发的过程。第五阶段还修改了音色、Ghost 目标、模型加载与说明。第一阶段已接触继承代码，第五阶段查阅旧适配层，第六阶段为核查来源再次比对旧实现。提交顺序可验证，无法据此证明人员全程隔离或排除未入库参考材料。

## 远端 main 在复核期间的变化

2026-12-17 20:09（UTC+8），远端出现另一条以 M 为父提交的 [GestureLab V2 提交 52316cd](https://github.com/alanesnape/gesture-music-lab/commit/52316cd47044bd71ebe7a4c18f46da6fb12befad)。本次按文件状态和对象 ID 比较这条提交，未把它纳入 E。其 53 条变更中 34 条新增、19 条修改。与 M → E 同时改动的路径有 13 条。

- 三个旧脚本 `assets/music.js`、`instrument.js`、`visuals.js` 在 E 已删除，在 V2 又有修改，存在明确的修改与删除冲突。
- 其余十处为 `index.html` 和 `assets/lab/` 下的 `account.js`、`app.js`、`arrange.js`、`ghost.js`、`preview.js`、`recording.js`、`sections.css`、`stage.js`、`sync.js`。两端文件对象均不同。路径重叠不一定造成行级冲突。

以上结论不能证明最新主线完成了迁移。若要接入 V2，应先按新入口重新列出依赖、存档及录制协议，审查新增素材和代码，复核旧模块替代范围，再对拟交付的同一提交重跑测试。不要用任一侧整树覆盖另一侧。此次未合并这两条历史，未验证生产网站。

## 哪些材料仍有沿用

M 有 58 个文件，E 有 143 个。按路径统计，28 个原样保留、19 个修改、96 个新增、11 个删除。下表按同一口径拆分，末行已包含在首行。

| 范围 | 原样保留 | 修改 | 新增 | 删除 |
| --- | ---: | ---: | ---: | ---: |
| `assets/` 全部文件 | 24 | 17 | 5 | 11 |
| `src/engine/` | 0 | 0 | 32 | 0 |
| `assets/` 内的 JS | 10 | 14 | 5 | 3 |

- **上游痕迹。** U 七份文件与 E 全树跨路径比较，唯一相同对象为根 [LICENSE](../LICENSE)。[U 入口第 269–306 行](https://github.com/ericwei97-cloud/gesture-synth/blob/7ee25ba8c30f0a0cf544835a2dae199e4b7b9484/index.html#L269-L306)经 M 的舞台延续至 [E 舞台](../assets/lab/stage.js)第 25–103 行。八个 DOM 标识相同，仍有倒序八格音量表。结合历史署名，将这部分列为改编界面的延续。单个标识或一般控制方式不足以认定复制。
- **本项目既有代码。** 入口只改了应用脚本的版本参数。`assets/lab/` 中 `auth、capture、catalog、cloud、config、fluid、icons、recording-stars、takes、trim` 十个脚本与 M 完全相同。修改过的文件也保留原文，例见 `intent.js` 第 9–80 行的输入校验、`stage.js` 第 152–163 行的练习界面。`arrange、ghost、intent、preview、stage` 五处直接依赖已切换，旧存档、偏好、录音和云同步仍沿用产品协议。
- **图形与曲目。** M 的图标脚本、站点标志、五张 WebP、八首共 60 步的曲库原样保留。D 的 `remember-me.webp` 与 E 的 `acoustic.webp` 同一对象，曲库未收录该同名歌曲。旧教学图的 16 个 SVG 路径与[新提示图](../assets/lab/cues.js)的 5 个路径折叠空白后无完全相同项。此项未做图像相似度判断。须按原审计第 5–6 节补查[封面生成记录](ARTWORK.md)、曲目底稿、内嵌 SVG、品牌图形及贡献者授权。

### 音色名、参数与映射

[历史署名](https://github.com/alanesnape/gesture-music-lab/blob/07c6026fa07ca730c027055b36fad456cd73456f/README.md#L57-L61)将 Warm、Bright、Retro Synth 的早期设置归于 Eric Wei，将 Deep Cello、Nylon Guitar 的早期扩展归于 Fanqi Zhu。[兼容表](../assets/lab/score.js)沿用 M 的五个 ID 和名称。第三阶段实现十个合成音色，第五阶段加入 Bright Synth。E 未随库打包音源采样。

对照 [M 的音色表](https://github.com/alanesnape/gesture-music-lab/blob/3ae1be5a2fe11a557e0b9ba0b46610a8799b4f02/assets/music.js#L88-L153)和 [E 的音色表](../src/engine/audio/presets.js)，旧脚本两版的表相同。五个旧音色与十一个新音色交叉比较 55 对，比较双方均有的起音、衰减、保持、释放数值，无一对所有共有项相同。Warm、Bright 各自与同名旧音色有相同的保持值。新旧包络曲线及参数用途有差别。

**发现一处跨音色重合。** 旧 9 层与新 41 层逐对比较波形、有效频率比、失谐和增益。M 大提琴第三层与 E Warm Synth 第三层四项相同，见 M 第 90、101、348 行和 E 第 15 行。未发现整套同名预设照搬。第五阶段关于未移植参数的陈述属于开发记录。仅凭相同数值无法判断其形成过程，建议单独核对音色底稿。

## 可复核的比对方法

另附证据包中的 `prov.cjs` 和 `prov.json`。使用含 M、D、E 历史的完整仓库和 U 七文件快照，在证据目录运行。脚本只读 Git 对象和快照，不执行被审代码。两次输出逐字节相同。

```sh
node --expose-internals prov.cjs "$LAB_REPO" "$UPSTREAM_U" > replay.json
cmp prov.json replay.json
```

使用 Node 24.24.0 内置 Acorn 8.19.0，解析 E 的 104 个 JS/MJS 和一个 HTML 内联脚本。历史范围为 M、D 可达的 26 次提交、274 个不同对象，其中 108 个脚本对象，另提取 5 个非空内联脚本块。逐文件去注释、词间空白与分号，普通字符串和数字按解析值比较，保留名称、操作符及顺序。再把普通标识符统一为一个符号重测。用后缀自动机求最长连续相同词元数，不跨文件。表内目标仅为 E 的 32 个引擎脚本。

| 对照集 | 保留名称 | 合并名称 | 核查到的对应内容 |
| --- | ---: | ---: | --- |
| U 的 `main.js` | 11 | 20 | 数值限幅、Web Audio 低通节点初始化 |
| 三个旧脚本的 17 个历史对象 | 17 | 30 | 自然音半音位置、Canvas 两点连线 |
| M、D 全部历史脚本及内联块，含旧压缩包 | 22 | 30 | M 的 `recording-stars.js` 第 10–13 行与 E 的 `visual/scenes.js` 第 16–19 行使用相同的线性同余随机数计算，来源待核 |

同法保留名称比较 U 与 M 的旧核心，最长为 220 个词元，位于音阶数据。U 的 HTML 和 JS 与 E 的 HTML、CSS、SVG、JS/MJS 另做整行比较，去空行及首尾空白、压缩行内空白后，最长为 3 个非空行，包括 CSS 宽高设置等常见写法。结果文件列出每个目标的一个最长匹配及行号。长度不代表权属，也不能排除拆分、改写、语义借鉴或未取得的首版构建。

依赖统计合并版本查询串，跟随本地导入、再导出、字面量动态导入和 Worker 路径。计算出的 SDK URL、网络内容、安装目录、模型和未跟踪文件不计入本地源码比较。保留 [README](../README.md)、入口页脚、舞台和编配署名、[退役脚本署名记录](MIGRATION_REPORT.md)及 [Lucide / Feather 声明](../assets/lab/LUCIDE-LICENSE.txt)。正式分发前还需核对实际产物和第三方条款。
