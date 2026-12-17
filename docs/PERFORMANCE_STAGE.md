# 独立演奏舞台 · Phase 4

本阶段从独立分支的 `c16e685` 开始，依据[功能规格](./ENGINE_ARCHITECTURE.md)、[手势契约](./GESTURE_ENGINE.md)和[音乐接口](./MUSIC_ENGINE.md)实现。舞台使用新的 Canvas 绘制代码，没有查看或复用继承的渲染实现。手势模拟沿用第二阶段独立的合成关键点生成器。音乐来自第三阶段 Web Audio 合成器。没有新增第三方包、图像、字体、采样或视频素材。

## 运行与演奏

用 Node.js 22 或更高版本，在根目录运行 `npm run stage` 或 `node tools/gestures-serve.mjs stage`，打开[本地舞台](http://127.0.0.1:4390/playground/stage/)。可通过环境变量 `PORT` 修改端口。开发服务器只监听 127.0.0.1。麦克风仅在舞台页面的权限策略中启用。需要真实相机时先运行 `npm ci` 和 `npm run model` 安装、校验视觉依赖。使用键盘、触屏和模拟捏合无需模型。

1. 选择乐器和视觉主题。按住和弦垫或数字键 1–9 演奏对应和弦，松开释放。长按 Hold to pinch 或在页面主体按住空格模拟捏合。Esc 停音。演奏或开始练习时才启动声音。
2. 点 Start camera 启动双手识别。默认右手先松开再捏合，左手用 1–5 根伸展手指选择第 1–5 个和弦。选择手稳定约 100 ms 才改变候选，收拳保持选择。勾选 Left-handed 交换双手。超过五步时还可点选和弦垫，较长列表可水平滚动。
3. 选择 Pinch practice 或 Mixed hand poses，后者依次示范捏合、握拳、张掌、捏合。选好和弦后点 Start practice。Guided 有半透明示范、指尖方向和下一动作。Assisted 只保留重点提示和预告。Freestyle 移除教学。可暂停、恢复、重置，或在 0.5–1.5 倍调整速度。Reduce motion 默认跟随系统设置。
4. 选择 Visualizer、Camera 或 Audio。Camera 需先开启相机，录制镜像裁切后的取景画面。Visualizer 只录可视化和真实输入产生的反馈，不含相机像素。Audio 只建音轨。录制前可选择 16:9、9:16、1:1，分别输出 1280×720、720×1280、900×900。麦克风默认关闭，每次录制独立申请所选设备。混音面板分别调节乐器和人声的录制电平，麦克风不会送回扬声器。
5. Record take 开始，Stop recording 完成编码并进入预览。Retake 开始另一条录制，上一条仍在当前页面的 My takes。Save 写入本机浏览器 IndexedDB。Export media 另存当前媒体，Events 单独下载事件 JSON。未保存的录制仅存在于当前页面内存。关闭页面前先停止并保存或导出。
6. Replay 可按原始音色与主题变换重播，也可替换为新的乐器和主题。可调播放速度。Render new video 以选定比例和速度实时重绘并新建视频，不覆盖原件。重绘只用事件和合成器，不复制原来的相机或人声。原始混音要用媒体预览。中途停止的未完成重绘予以丢弃。
7. Practice this take 把演奏变为当前练习，Export template 导出可复用的 `.practice.json`。Ghost Gesture 标题右侧导入按钮可在另一个会话加载练习。模板会校验版本、大小、音高、拍数和动作，限制 2048 步。事件 JSON 留作交换和后续 MIDI 转换，当前页面导入的是练习模板。

## 数据流与时钟

| 路径 | 责任与验证边界 |
| --- | --- |
| [visual](../src/engine/visual/index.js) | 只读当前手势、起音时刻、MIDI 音高、力度、分析器 RMS 和分数拍位。按时间连续更新手骨、指尖、轨迹、识别状态与粒子。背景缓存，每个渲染器独立拥有历史。响应容器尺寸，预览像素倍率上限 2.5 |
| [ghost](../src/engine/ghost/index.js) | `observe` 更新动作相似度和单指修正。`strike` 核对输入来源、唯一演奏号、演奏手、动作和全部实际音高。演奏宿主仅在新相机起音被音频引擎接受后调用。操作系统静音和听众实际听到的音量无法由网页确认 |
| [performance](../src/engine/performance/index.js) | `TakeBuilder` 用录制开始时的 AudioContext 秒数作为零点，分别保存音乐、手势和主题变化。`EventPlayer` 每 20 ms 检查未来 85 ms 的音符。视觉快照、手势和参数只消费已到达的事件。中断释放该次回放的声部，晚到的时钟跳过已经结束的音 |
| [recording](../src/engine/recording/index.js) | 独立录制总线从限幅后的乐器输出取信号，可并入所选麦克风，经录制压缩保护后进入 MediaStreamDestination。视频仅取独立画布。等待最后的媒体片段和 stop 事件后生成 Blob |
| [舞台组合](../playground/stage/stage.js) | 预览、Ghost 透明层、导出 Canvas 和播放器分离。录制器没有访问教学画布或界面 DOM 的引用。切后台时暂停教学、停止采集并停音。相机断开会结束相机模式录制 |

自定速度下只有新匹配的现场动作能推进进度。按住不重复计分，键盘、模拟演示和回放不能获得命中。位置和屈伸用于纠错，不能独立计分。节拍模式按起始拍包含、结束拍不包含的区间判定。每步最多命中一次，错过的步骤继续走时但不得分。速度修改保存当前拍位。缺少可靠时值的练习回退到自定速度。练习速度只影响提示节拍，实时演奏不强制量化。

六套主题从本地数学图形生成。Minimal 使用低干扰线条，Galaxy 使用星系，Aurora 使用光带，Ink 使用水墨山景，Neon 使用透视网格，Ocean 使用水下光束。音符控制粒子位置、颜色和能量，音乐信号及拍位改变动态反馈。减少动态效果时冻结背景并关闭轨迹和运动粒子，保留静态手势及音高反馈。相机模式的本地监看可以叠加骨架，成片只取相机画面。

## 事件格式与隐私

`version: 1`，`unit: seconds`。`duration` 为录制时长。`instrument`、`theme`、`bpm` 和 `details` 说明初始设置。各数组的 `time` 都相对同一音频时钟零点。

- `music` 的 `noteOn` 含数字 id、音高、力度、声像、来源、音色、和弦符号与可用的动作标签。`noteOff` 用同一 id 配对，录制结束时补齐仍被按住的释放。可用 `time × bpm / 60` 换算拍位，以后可再转换为 MIDI tick。此版尚未生成标准 MIDI 文件。
- `gestures` 记录手势开始、结束、出现、丢失、重置和精简观测。动态样本约每秒最多 24 次，边沿和手数变化另存。默认保留中心、尺度、左右手、伸指数、腕转、捏合和姿势状态。没有关键点时用掌心光标重绘，不能恢复逐指轨迹。显式勾选 Include all 21 points per hand 后才保存详细归一化坐标。可视化视频可能显示骨架的渲染结果。两种事件格式均不包含原始相机图像。
- `scenes` 只在主题切换时写入。`retime` 复制时间轴，同时缩放音乐和手势时间、场景及 BPM。替换音色与主题不改源数据。重绘按事件重新计算特效，粒子、尾音及帧采样不保证逐像素或逐样本相同。
- 模板只含版本、BPM 和 `steps`。同一时刻、同一符号和动作的音符组成一个和弦。相邻起音间隔取最接近的四分之一拍，末尾按剩余时长估算，每步限制 0.25–32 拍。无动作标签的输入默认分配捏合。模板没有图像、人声、手坐标或用户标识。
- 独立数据库 `gml-independent-stage-v1` 不访问既有产品数据，无自动上传和云同步。站点数据受浏览器、来源和端口隔离。保存失败时保留内存副本并提示导出。当前实现将完整媒体片段保存在内存，适合短时录制，未实现崩溃后的分片恢复。导出文件由用户保管。

## 测试与浏览器差异

```sh
npm test
npm run test:stage
npm ci
npm run test:recording
npm run model
npm run test:recording -- --camera
```

Node 全部 130 项通过，其中新阶段 31 项。另用 Chrome 159 检查录制和媒体回放。`--camera` 为虚拟相机与真实 Hand Landmarker 模型，麦克风使用浏览器模拟输入。[浏览器验证](../tests/stage/browser.mjs)包含三种比例、三种媒体模式、模拟触发、换音色、变速重绘、手势明细开关、模板生成、IndexedDB 重载和轨道释放。在透明教学层注入洋红色标记，再从编码文件读取五个非空视频帧，检查标记没有进入录制。

[同步实验](../tests/stage/alignment.js)在相同音频时刻安排白色闪帧和 880 Hz 音调，解码导出文件的音频样本与视频帧时间戳。最后一次完整测试测得音频 713 ms、画面 708 ms，差值 −5 ms，测试门槛 ±150 ms。此结果只针对合成信号和本次 Chrome 环境，不能外推为真实镜头、人声、蓝牙设备或其他浏览器的端到端延迟保证。

- 摄像头与麦克风依赖[安全上下文与显式权限](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)。用户不回应授权时可取消本次操作，迟到的流会被释放。实际扬声器声音可能从空气进入已授权的麦克风，录人声时建议使用耳机。
- 媒体格式由浏览器决定。运行时通过 [MediaRecorder.isTypeSupported](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static) 探测并尝试启动。视频优先 WebM VP8/Opus，其次 VP9/Opus、MP4 和浏览器默认格式。音频尝试 WebM、MP4 或 Ogg，按实际 MIME 导出扩展名。Safari、Firefox、iOS 与 Android 未做实机验收，不保证同一容器可在所有设备播放或拖动定位。
- 视频需要 [Canvas captureStream](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/captureStream)，混音依赖 [MediaStreamDestination](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/createMediaStreamDestination)。缺少画布捕获时可尝试纯音频。30 fps 是请求值，浏览器调度、前后台切换和编码资源可能导致掉帧。事件时钟不依赖 [MediaRecorder 分片回调](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/dataavailable_event)。
- 浏览器[存储配额和清理策略](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)会影响本地作品。私密窗口或站点数据被清除后可能无法找回，重要资料请分别导出媒体和事件。
