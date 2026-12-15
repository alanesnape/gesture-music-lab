# Phase 2 · 辅助创作与私人录制

2026 年 12 月 15 日。开发分支 `dev/phase-2-assisted-creation` 从 [Phase 1 验证版 a0431da](https://github.com/alanesnape/gesture-music-lab/commit/a0431da31bd73df91edb2372bfc2f818f4e1b88a) 切出。沿用[正式站基线和回退流程](AUDIT.md)。当前可在本机试用，真人边唱边演奏和跨设备验收仍待完成。

## 试用一遍

在仓库根目录运行 `python3 -m http.server 4178 --bind 127.0.0.1`，用 Chrome 打开 [Explore](http://127.0.0.1:4178/)。演奏、录制和本机保存无需登录或密钥。首次启用识别需要联网加载 MediaPipe。

1. 选 Remember Me，点 Use Template。用 Higher / Lower 改音高，试听音色，点 Start Playing。第一步是 C，左手张开，右手只伸食指。预告的 Fm 会提示左手变化。它是用户提供的简化伴奏，没有可信原曲时间轴。
2. 要用手势，点 Start camera & audio 并允许摄像头，双手入镜。Self-paced 在目标手势和发声都匹配后前进。选 Blue Hour 等带创作节拍的原创练习可用 Guided，跟随提示开始或暂停。Free 关闭手势提示。上方背景供练习监看，下方录制选项决定最终文件。
3. 选 Starfield、Camera 或 Audio only。摄像录制要等画面和识别器就绪。想唱歌就先戴耳机，打开 Mic，再按 Record 同意访问。Mix 可分别调乐器和人声。重录时麦克风会重新关闭。无摄像头时选星空或纯音频，按 Record 后逐个点击和弦垫即可录入实际声音。仅打开模板或开始录制不会播放整首歌。
4. 按 Stop 回看。录制默认进入本浏览器的 Recording Drafts。Save to My Studio 将其保留在 Recordings。Export 下载，支持文件分享时才显示 Share。Trim & Adjust 可以预听选区和音量，用 Save Edited Copy 另存。Retake 恢复起录时的编配，保留原件。My Studio 可以回放、改名、删除和导出。

**保留副本**　录制只存在于当前浏览器、用户配置和站点来源中。换端口、换浏览器、清除网站数据或退出无痕模式可能找不到作品。同一浏览器配置的其他使用者也可能打开本地文件。重要作品请及时导出。当前没有云端账户、自动上传、公共发布或加密保险库。

## 实现与约束

- `stage.js` 和 `ghost.js` 使用上层透明画布。根据镜像视频的实际显示范围换算手腕位置，以掌宽和掌长缩放，跟踪双手并单独标亮指尖、显示手腕方向和纠错。轮廓位置只用于引导。判断使用新检测帧、左右手目标指形、实际和弦、八度、音量和合成器振荡器频率。自定速度需持续匹配 120 毫秒。连续重复的和弦需先松开。手动点按、静音、旧帧或原版的手势触发自动进行均不计入手势通过。
- Guided 只接受 `timing=authored` 且时长有效的模板。八份原创练习提供编写的节拍。时钟只推动提示和统计，不生成伴奏。Remember Me 与自填和弦均不使用试听节奏预测原曲时间。源代码保留了原乐器的手势触发 I–V–vi–IV 功能。
- `instrument.js` 向录制模块提供当前舞台的限幅输出和新帧。音源、可视化和全屏原模块保持不变。曲库试听使用独立音频实例。录制在 Web Audio 中分开调节乐器与可选麦克风，混合成一条音轨。麦克风不回放到扬声器。录完后的音量调整作用于混合结果。
- `capture.js` 和 `recording-stars.js` 只读取原始视频或绘制对现场声音响应的星空。画面由独立 Canvas 输出，不读取网页、手势层或操作控件。相机按比例镜像适配，必要时用同帧虚化填充空白。目标为 1280×720、720×1280 或 960×960。纯音频无视频轨。根据浏览器实际能力试建 MediaRecorder，优先 MP4/M4A，再尝试 WebM 等可用格式。
- `recording.js`、`take-store.js` 和 `takes.js` 将元数据、片段、完成文件分开存到 IndexedDB。约每秒请求刷新，编码器不一定立即输出可解码片段。完成后原子替换片段。切换标签页或离开舞台会结束录制并尝试保留中断稿。硬退出可能丢失尾部或整个很短的片段。持久化失败时明确提示尽快导出。长录制仍受内存和站点存储配额限制。
- `trim.js` 对短音频解码裁剪并写 WAV。视频或较长录制用干净文件按所选区间实时重编码。编辑期间保持页面可见。浏览器编码和关键帧可能产生时长误差。分享只在系统报告支持对应文件时提供，仍由用户选择接收方。

## 本轮验证

| 检查 | 实测结果与限制 |
| --- | --- |
| 拟真输入与真实识别 | Chrome 使用两份镜像的 [Google MediaPipe 手部测试图](https://storage.googleapis.com/mediapipe-assets/pointing_up.jpg) 作为隔离视频输入。真实双手模型和原合成器工作。目标 D 时，Dm 保持在第 1 步，旋转左手图像后 D 推进到 A。开启 Camera 录制后导出的音轨可解码且非零。图像没有随仓库或交付样片分发。 |
| 完整本地流程 | Blue Hour 降一半音，尼龙吉他，逐个点击 6 个和弦，导出约 8.1 秒的 1280×720 星空视频。下载字节数与预览一致，点按未冒充手势成功。保存、刷新、从 My Studio 重开、重录、移动视口纯音频波形、中途切页恢复草稿均通过。 |
| 隔离录制 | 使用测试色块、测试音源和实际合成器，验证无输入时静音、音量分离、混合、拒绝授权、重复停止、延迟授权释放、画面无界面像素。两轮起点偏差分别约 46 和 18 毫秒。后一轮竖屏、横屏、方形的音视频时长差分别约 5、0、28 毫秒。一次约 3.9 秒的录制在停止前可恢复约 2.33 秒。数字只反映相应用例。 |
| 编辑及兼容路径 | Chrome 对 0.3 到 1.5 秒选区进行音量调整和另存。WAV 解码约 1.200 秒，MP4 约 1.194 秒，强制 WebM 路径约 1.200 秒。验证原文件保留、改名、取消、删除、损坏恢复提示和静音提示。没有将文件实际分享给第三方。 |
| 回归 | 21 项 Node 测试与 65 项隔离数据库断言通过。9 份模板共 71 个和弦步骤通过开发校验。9 个页面或状态 × 14 种宽度，320 至 1536 像素，未发现横向溢出。移动截图是 Chrome 视口模拟。 |
| 发布检查 | `--release` 如预期返回 1。Remember Me 音乐授权仍待核实。商业使用还需确认原乐器的[许可证](../LICENSE)。未改主分支或 Pages，未接入付费服务。 |

## 重跑

沿用 [Phase 0–1 测试环境](VERIFICATION.md) 和[数据库说明](DATABASE.md)。以下命令在仓库根目录执行，带端口的测试需要先启动本机服务。浏览器测试新建隔离上下文，均无需真实摄像头或麦克风。视觉集成用例需另行准备上方链接的测试图，并联网加载原识别器，程序会核对图片 SHA-256。

```sh
node --test tests/music-engine.mjs tests/factory-cli.mjs tests/stage.mjs tests/ghost.mjs
node tools/validate-templates.mjs
node tests/library-browser.mjs 4178
STAGE_CHECK_TRACKER=1 node tests/stage-browser.mjs
node tests/ghost-browser.mjs 4178
node tests/capture-browser.mjs
node tests/takes-browser.mjs
TAKE_WEBM=1 node tests/takes-browser.mjs
node tests/recording-flow.mjs 4178
HAND_TEST_IMAGE=/path/to/pointing_up.jpg node tests/vision-browser.mjs 4178
```

## 仍需验收

- 在用户授权的设备上完成真人边唱边做手势录制，测试不同手型、左右手、速度、光照、遮挡、耳机延迟、长录制和设备断开。复核 iPhone Safari、Android Chrome、桌面 Safari 和实际系统分享。逐项检查导出文件，不用模拟输入替代真机结论。
- Phase 3 接通真实账号、可选游客迁移、私有云存储、跨设备同步和受校验的自然语言编配。按[架构说明](ARCHITECTURE.md)准备独立开发项目，密钥只在服务端配置。本阶段无需创建账户或购买服务。
- Phase 4 需真实用户在明确确认后公开发布、授权模板复用并验证互动及私聊。Phase 5 保留授权曲库、音频分析、音域检测与合作。所有未完成项目继续按[完整路线](ROADMAP.md)验收。
