# Gesture Music Lab 第五阶段迁移报告

2026-12-17 · `refactor/independent-gesture-engine` · 仅供审查

**现有产品入口已经接入独立手势、音乐、映射和视觉引擎。** 审查基线为[第四阶段提交 26737a6](https://github.com/alanesnape/gesture-music-lab/tree/26737a688ad9039144fba8e69927366768ee5515)。未部署，未合并主分支，未访问真实用户库或向生产服务写入数据。

## 体验与接线

保留页面导航、封面、曲库、编辑器、音域测量、资料、音视频预览、保存版本、消息草稿和账号入口。界面改动集中在新动作的插图与文字、手机端现场提示避让，以及异常数据的恢复或确认提示。八首作品的 ID、版本、原谱和拍数未改。

| 产品入口 | 连接与边界 |
| --- | --- |
| Home、Explore、Create、Arrangement Editor | [arrange.js](../assets/lab/arrange.js) 用独立乐理库解析、移调和构造 MIDI 音高。[score.js](../assets/lab/score.js) 按实际音高分配目标，优化选项减少格子间的移动距离。[preview.js](../assets/lab/preview.js) 使用独立的 Web Audio 图和 Sequencer，停止时释放资源 |
| Perform、Free Play | [stage.js](../assets/lab/stage.js) 为每次挂载创建单独的舞台。[live.js](../assets/lab/live.js) 负责相机、显示和生命周期。[controls.js](../assets/lab/controls.js) 消费 GestureStream 与 GestureMapper。[player.js](../assets/lab/player.js) 将手势、按键和开头短句交给 PerformanceBus、Sequencer 和 InstrumentAudio |
| Ghost Gesture | [cues.js](../assets/lab/cues.js) 统一编辑器插图、位置说明和命中区域。[ghost.js](../assets/lab/ghost.js) 将演奏确认送入 GhostGuide。按键、试听、短句与保持动作不能得分。仅有正式拍点的模板可跟拍，支持暂停、恢复和重来。自由模式保留可演奏的键位，关闭教学 |
| 视觉和录制 | VisualEngine 将舞台的 Starfield 连接到 Galaxy，使用真实音高、力度、音量及节拍，也可显示镜像相机。保留独立的 [capture.js](../assets/lab/capture.js) 和录制专用星空画布，从限幅后的音频节点并联取音。成片不读取舞台或教学画布。麦克风默认关闭，重录也不会自动启用 |
| My Studio、Music Profile、保存版本 | 沿用原有比较、历史、资料、草稿和版本入口。将持久化的偏好转换成演奏计划。使用 [library.js](../assets/lab/library.js) 的兼容读取和恢复导出 |
| 登录与云端同步 | 保留现有身份流程、账号隔离、手动选择游客内容及主动同步。沿用 v1 数据库、快照和私有对象路径，客户端加入完整性和缺失项检验。没有服务端变更 |

### 操作变化

左掌在镜像画面左侧的和弦格停稳，右手拇指和食指捏合起音，分开释放。移动左掌只改变候选。右手高度控制音量，腕部旋转调节滤波器，速度影响力度。双拳保持约半秒切换开头短句，双手重新打开后才可再次触发。也可直接点按和弦或使用键盘激活按钮。

左右手中心与镜像画面使用同一裁剪变换。跟拍以采集时刻判断，仅接受当前目标、正确音高、有效双手和实际送入运行中音频图的新起音。此确认不能判断硬件扬声器是否静音。切调、离开路由、隐藏页面及迟到的设备授权分别处理，避免旧回调影响下一次演奏。

原来的五个音色键保持可读。真正的音色由新的振荡器、包络和滤波器合成，音色、声部排列和手势不保证与历史版本相同。Bright Synth 是本阶段新增的合成音色。没有引入采样包。

| 存档标识 | 当前合成音色 |
| --- | --- |
| `guitar` | Nylon Guitar |
| `cello` | Deep Cello |
| `warmSynth` | Warm Synth |
| `brightSynth` | Bright Synth |
| `retroSynth` | Retro Synth |

`shift`、`octave`、`rate`、`simplify` 沿用设置含义，`optimize` 和 `easy` 优化左掌移动。历史 `fixed-right` 表示固定右手动作，现为统一捏合，不因该偏好省略七和弦。音域、风格与音色偏好仍由原界面保存。第四阶段实验页的事件文件、重新配器和其他主题仍可独立使用。产品保留原有录制与回放界面，未自动向旧录音附加事件、手部坐标或新云端字段。

## 数据保护与回退

- 这是兼容读取，无整库转换。保留 `gesture-music-lab.studio.v1`、`gml.chords`、草稿、外观、布局、背景及原有账号后缀。读取时只为缺失的可选设置补默认值，显式无效值不会被猜测替换。进入 Perform 仍按产品原有行为更新最近使用记录。
- 未知版本、不可播放的和弦、重复条目和不支持的字段与可播放视图分离。My Studio 显示恢复入口并可导出 JSON。无法解析的库禁止覆盖。若另一标签页已修改底层内容或存储失败，停止写入，不用新的同步结果覆盖当前未保存编辑。恢复 JSON 不包含媒体文件，应另行导出媒体。
- 保留 IndexedDB `gesture-music-lab.media` 版本 1 及 `takes`、`files`、`chunks`。完成文件只新增，遇到已占用的 ID、孤立文件或分片时拒绝替换。重录与裁剪另存产生新 ID。旧谱无法核对时保留播放和导出，阻止依赖该谱的重录。
- 保留 `studio_snapshots`、`save_studio_snapshot`、`lab-private` 和共同基线。同步前核对已有媒体字节及摘要。两端已有共同记录却只有一端仍持有时须先确认，取消不会删除副本。选择缺失一侧会移除 Studio 中的对应记录。迁移期间客户端不自动物理清理云端对象，未引用 ID 留在 `pending`，可能增加占用。用户主动确认的删除功能仍在。
- 若发现异常，暂停同步，保留当前标签页，分别导出受影响账号的作品和录音。保留修订、ID、摘要和新增文件，在隔离副本比对同一来源下的旧库与新库。仅回退客户端不能还原已提交的云端修订。不要清空站点数据或强推旧快照。需恢复服务端数据时按[迁移计划](MIGRATION_PLAN.md)复核两端增量并单独授权。

## 退役范围与来源

在切断产品导入、静态引用查验和浏览器网络拦截测试后，从独立分支移除下列文件。随后在不含这些文件的目录重新运行回归。历史提交及[第一阶段审计](PROVENANCE_AUDIT.md)保留。

| 历史材料 | 处置 |
| --- | --- |
| `assets/music.js` | 继承和衍生的和声、姿态与音频实现已被独立乐理、控制与音频模块替换 |
| `assets/instrument.js` | 原设备、音频、页面与现场回调混合实现已由按挂载管理的模块替换 |
| `assets/visuals.js` | 原现场绘制实现已由独立视觉引擎替换 |
| `assets/guide/{1…7,sequence}.svg` | 旧动作图共八张，来源仍待核，随旧动作退役。新图使用独立绘制的矢量路径与当前格子坐标 |

三个退役脚本的历史署名原文保留如下，原路径相对各脚本。根 [LICENSE](../LICENSE)、页面页脚、[README](../README.md)、舞台历史署名与 [Lucide / Feather 声明](../assets/lab/LUCIDE-LICENSE.txt)均保留。

```text
// Gesture Music Lab, adapted from Gesture Synth by Eric Wei. See ../LICENSE.
```

本阶段使用第一阶段规格、第二至四阶段独立模块和既有产品界面及数据契约。集成需要查阅历史适配层，来源核对包括旧脚本署名。未将退役算法、映射表、音色参数或旧图转换为新实现。工程上的导入隔离不能证明全部权属。保留的界面、图形、编配、贡献和第三方材料仍需按来源审计复核，本次没有作出商用放行决定。

## Pages 与隐私

沿用 `.nojekyll`、相对模块 URL 和哈希路由，静态站点无需构建。发布候选必须同时包含 `src/engine/`、`assets/`、入口、图标及声明。旧发布脚本若只复制 assets，不能直接使用。上线前另行核对缓存更新和发布清单。

相机获准后才从 jsDelivr 请求 `@mediapipe/tasks-vision@0.10.35` 的模块和 WASM，并从 Google 请求 float16 v1 模型，按[模型清单](../src/engine/tracking/model.js)校验 SHA-256。初次加载需要网络，资源失败或拒绝权限仍可按键。开发实验页继续默认使用本地资源。版本、模型资料与许可来源见[手势引擎说明](GESTURE_ENGINE.md)。识别在浏览器执行，追踪不上传相机帧。用户另选相机录制并主动同步时，成片可包含画面和选择的声音。

## 验证记录

使用 Node 24.24.0、Playwright 1.62.1、Chrome 159.0.8154.59，在本机 `/gesture-music-lab/` 子路径和隔离浏览器上下文执行。浏览器测试使用合成数据及虚拟设备。未将生产账号、录音或令牌用于测试。

| 测试 | 结果与范围 |
| --- | --- |
| Node 自动化 | 150 项通过，0 失败、0 跳过。包括八首模板共 60 个目标、移调、音区、五种旧音色键、128 步自建曲谱、目标去抖、失踪与重入、采集时间、录制清理和静态依赖检查 |
| [产品流程](../tests/product/app.mjs) | 1440×900 浅色及 375×812 深色触控跑完整游客流程。1280×800 深色及 390×844 浅色检查页面和布局。覆盖首次与回访、试听非零输出、筛选、改谱、对比、资料、保存与恢复、自建草稿、上下台 |
| 外观基线 | 迁移前后在 1366 和 390 像素宽、减少动态效果下，对照 Home、Explore、Create、My Studio、资料、编辑、Perform、Free Play 共 16 组。视口、导航、主区、首标题、首个热身键、工作区、舞台、按键栏及页脚中存在的节点，取整后边界一致。新图、文案和动态画面有预期差异 |
| [舞台与设备](../tests/product/devices.mjs) | 本地映射与真实 CDN 两种资源路径均完成真实 SDK 虚拟视频帧推理。另在检测器出口注入独立合成双手，验证起音、保持、丢失、重新入镜、暂停、全屏、静音与按键接管。覆盖授权失败、模型失败、迟到授权、切调、手机窄屏和 30 次虚拟设备启停 |
| 产品录制 | 验证虚拟相机 9∶16、星空 1∶1 与 16∶9、纯音频、虚拟麦克风混音与拒绝、独立输出画布、解码播放、导出摘要一致、重录和裁剪另存保留原件 |
| [账号与同步](../tests/product/account.mjs) | 模拟邮件登录、登出、两个账号和两台客户端。覆盖游客选择性复制、草稿隔离、版本冲突、旧库恢复、配额异常、损坏文件、同 ID 冲突、媒体库丢失后取消与按摘要恢复。未调用实际 Supabase 项目 |
| 独立实验页 | 重跑手势、音频和录制浏览器套件。离线音频渲染 11 个音色均有非零输出。独立舞台对齐样本一次测得音画标记均为 713 ms，通过 150 ms 容差。另检查五帧不含引导层。该结果仅描述这次虚拟设备样本 |

### 复现

在仓库根目录运行，需 Node 22 以上及本机 Chrome。最后一条允许测试浏览器访问指定的 SDK、WASM 和模型资源。其余产品流程使用本地资源或模拟端点。

```sh
npm ci
npm run model
npm test
npm run test:product
npm run test:browser
npm run test:audio -- --camera
npm run test:recording -- --camera
node tests/product/devices.mjs --cdn
```

如已有同一模型文件，可用 `npm run model -- /path/to/hand_landmarker.task` 离线验证并安装。手势实验页的双手静态样本复核另用 `node tests/engine/browser.mjs /path/to/approved-two-hand-image.jpg`，样本未加入发布目录。

### 尚需真机与服务验收

- 在不同光线、肤色、左右手遮挡和实际手机视野中验证格子可达性、误触率、端到端延迟及长时间发热。大量不同和弦会使目标变密，仍可使用按键。模拟轨迹不能给出真人识别准确率。
- 实测内置及外接麦克风、耳机回授、声画延迟、相机方向切换和设备中断。移动布局使用 Chrome 模拟，尚未在 iOS Safari、Android 真机、桌面 Safari 或 Firefox 完成验收。媒体格式及全屏能力随浏览器而异。
- 使用获准的隔离后端核对真实邮件送达、授权策略、私有桶读写、跨设备恢复和容量边界。未在真实服务执行同步或恢复。部署、主分支合并和物理清理均需另行决定。
