# 独立手势识别引擎 · Phase 2

本次交付到手部观测、动作状态和事件为止。沿用[第一阶段独立功能规格](./ENGINE_ARCHITECTURE.md)中 F06–F09 的输入、追踪、释放、镜像与诊断约束。按键替代、和弦预选、起音仲裁、音频时钟、Ghost 计分、录制和同步由以后的消费端实现。生产页面没有接入这套引擎。

## 本地试用

在仓库根目录使用 Node.js 22 或以上版本。只体验合成手势时，直接运行 `node tools/gestures-serve.mjs`。无需安装 SDK、下载模型或授权相机。要使用相机，运行以下命令。

```sh
npm ci
npm run model
npm run playground
```

打开 [http://127.0.0.1:4388/playground/gestures/](http://127.0.0.1:4388/playground/gestures/)。可通过 `PORT` 环境变量改端口。服务器只绑定本机，只读提供实验页、新引擎及所需 SDK 和模型文件。按 Ctrl+C 退出。已取得同一模型文件时可用 `npm run model -- /path/to/hand_landmarker.task` 离线导入。

1. 先按 **Open palm**，等状态稳定后按 **Pinch**。持续捏合只产生一次开始事件。拖动滑块可观察连续强度、进入和退出边界。先松开再捏合，才会收到下一次开始事件。
2. **Fist** 演示握拳。**Tracking loss** 隐去右手约 600 ms，超过默认超时，检查结束、丢失和重新出现的顺序。合成数据经过与相机相同的识别和事件模块。更短的遮挡在单元测试中覆盖。
3. **Start camera** 请求视频权限。授权后可切换已枚举的相机，设备名称可能在授权前隐藏。**Mirror** 只影响预览。展开 **Joint & motion data** 查看逐指屈伸、掌面法向、速度、间距和捏合速率。
4. 暂停释放轨道和追踪器。恢复会重新请求同一设备。停止、拒绝权限、相机或模型不可用时回到合成输入，并显示原因。页面隐藏自动暂停，返回后需要手动恢复。

### 依赖与数据边界

| 依赖 | 固定版本与用途 |
| --- | --- |
| [@mediapipe/tasks-vision](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.35) | 0.10.35，Apache-2.0。`package-lock.json` 锁定 npm 包的 SHA-512。JS 和 WASM 来自同一包 |
| [Hand Landmarker Full](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) | float16 版本 1。[模型资料](https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full)标注 Apache-2.0。安装和加载均校验下述 SHA-256 |
| [Playwright](https://www.npmjs.com/package/playwright/v/1.62.1) | 1.62.1，仅开发测试，Apache-2.0。含同版本 playwright-core，可选 macOS 依赖 fsevents 2.3.2 为 MIT |

模型摘要为 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`。校验失败时拒绝启动。版本清单见 [model.js](../src/engine/tracking/model.js)。不提交模型二进制、浏览器或依赖安装目录。更新依赖时一并验证 Worker、主线程、CPU、GPU、双手和镜像样本，分发时复核各许可证、通知及 [MediaPipe 条款](https://developers.google.com/edge/mediapipe/legal/tos)。

安装时 npm 和模型下载会访问网络。运行时默认从同源加载，调试服务器限定脚本、连接和 Worker 为同源，禁用麦克风，只接受 GET 和 HEAD。引擎没有上传、录制或持久化相机帧的通道。推理只在浏览器内进行。事件含关键点，消费端应按瞬时数据处理，不要写进遥测、作品或账号。未来若需传输影像，须单独征得用户明确许可。集成时仅配置自己托管和审核的资源。

## 模块与算法

实现工作在独立目录进行。第一阶段的审计工作接触过旧实现。第二阶段算法开发只使用独立规格、公开接口、标准几何与统计方法及新生成的测试数据，没有在开发中查阅、复制、改写或对照运行继承代码。SDK 只提供手部检测与关键点，姿势判断和时序控制由本项目实现。此记录描述开发过程，不能代替商业发行前的权利审查。

| 模块 | 输入、处理和输出 |
| --- | --- |
| [camera](../src/engine/camera/index.js) | 独占一个视频元素。封装 `getUserMedia`、枚举、切换、权限错误、外部中断和迟到流回收。始终请求 `audio: false` |
| [tracking](../src/engine/tracking/index.js) | 官方 Hand Landmarker 用 VIDEO 模式追踪最多两只手。将结果转为普通对象。`identity.js` 以有限外推位置、尺度变化和标签可信度计算两手分配代价。分配相近或掌心重叠时暂停输出，短时保留原身份 |
| [gestures](../src/engine/gestures/geometry.js) | 优先用三维世界点计算骨段夹角、掌轴和法向。只有图像点时，将 y 乘高宽比以统一尺度。使用叉积长度和点积的 `atan2` 求角度。掌部三个跨度取中位数，拇指与食指尖距离除以该尺度。腕到各掌指关节的中点取平面几何中位数作为掌心 |
| [filters](../src/engine/filters/temporal.js) | 对坐标和速度分别做按时间间隔计算的指数平滑。用候选持续时间去抖。原始和滤波姿势一致才允许新动作。活动姿势使用更低的退出阈值 |
| [calibration](../src/engine/calibration/index.js) | 由松开和捏合时的相对距离样本估计个人范围。仅在调用方指定的会话内使用 |
| [events](../src/engine/events/index.js) | 统一输入镜像约定、会话和顺序，隔离同步订阅异常。只发送值，订阅者无需媒体对象或 SDK |
| [组合入口](../src/engine/index.js) | 管理相机会话、推理任务、页面可见性和独立的停帧超时检查。渲染只读取快照 |

掌轴由腕指向四个掌指关节的中心。法向用掌横轴和掌轴的叉积，并按左右手修正符号。指根与后两个关节的平均弯曲分别计分，取两者较大值除以直角并限幅。拇指的基准取自腕和拇指根。四个长指的平均屈曲或伸展决定拳掌。冲突时顺序为握拳、捏合、张掌。腕转角是掌轴在图像平面内的滚转，无法推断完整的前臂关节运动。

## 接口 v1

### 相机入口

```js
import { createGestureEngine } from './src/engine/index.js'

const engine = createGestureEngine({
  video: document.querySelector('video'),
  tracking: { preferWorker: true, maxFps: 30 },
  recognition: { debounceMs: 36, lostAfterMs: 220 },
  onState: ({ state, reason }) => console.info(state, reason),
  onStats: ({ fps, p95Ms }) => console.debug(fps, p95Ms),
})

const unsubscribe = engine.subscribe(event => {
  if (event.type === 'gesture' && event.gesture === 'pinch') {
    console.log(event.phase, event.session, event.id, event.observationId)
  }
})

document.querySelector('#start').onclick = () => engine.start()
document.querySelector('#pause').onclick = () =>
  engine.state === 'paused' ? engine.resume() : engine.pause()
document.querySelector('#stop').onclick = () => engine.stop()

// 宿主组件卸载时调用。先发出释放事件，再取消订阅。
function unmount() {
  engine.dispose()
  unsubscribe()
}
```

- 构造和 `list()` 不申请相机。`await engine.list()` 返回 `{ deviceId, label }[]`。`start(deviceId = '')` 启动或切换设备，默认倾向前置。`start` 和 `resume` 返回 `Promise<boolean>`，操作被取消、被替代、页面已隐藏或启动失败时返回 false。`pause()`、`stop()` 和最终的 `dispose()` 同步发起清理。销毁后不可重用。
- `state` 为 `idle / requesting / loading / running / paused / stopped / error`。`onState({ state, reason })` 报告变化。原因包括 `insecure-context`、`unsupported`、`permission-denied`、`device-unavailable`、`interrupted`、`playback-failed`、`capture-failed`、`model-unavailable` 和 `tracking-failed`。宿主应保留无需相机的控制方式。`onListenerError(error)` 接收同步观察者或清理异常。
- 若由打包器改变路径，传入 `tracking.assets = { module, wasm, model }`，分别为受信任的同源 SDK 模块 URL、WASM 目录 URL 与固定模型 URL。Worker 也需能解析这些地址。

### 无设备入口

```js
import { GestureStream } from './src/engine/index.js'
import { syntheticHand } from './playground/gestures/synthetic.js'

const stream = new GestureStream({ source: 'synthetic' })
const off = stream.subscribe(e => {
  if (e.type === 'gesture') console.log(e.gesture, e.phase)
})
const size = { width: 960, height: 600 }
for (let i = 0; i < 25; i++) {
  const hand = syntheticHand({ ...size, handedness: 'Right', pinch: i >= 8 ? 1 : 0 })
  stream.push({ ...size, timestamp: i * 33, hands: [hand] })
}
stream.reset('example-complete')
off()
stream.dispose()
```

`push({ timestamp, width, height, hands, inputMirrored = false })` 接受同一单调时钟上非负、严格递增的毫秒和正的图像宽高。非递增或无效时间返回 `null`，错误尺寸、非数组或超过两手抛出 `TypeError`。返回本帧值和 `changes`，完整事件元数据通过订阅取得。自供数据时要继续送空帧表示缺失，停流调用 `reset(reason)`。只有相机入口自带看门狗。还可直接使用 `GestureRecognizer.update(frame)` 处理已校正的输入，或用 `measureHand(hand, { width, height, calibration })` 做单帧测量。

每只手提供 `handedness`（`Left` 或 `Right`）、`score`（0–1）、`landmarks`（按 Google 顺序的 21 个 `{ x, y, z }`）以及可选的 `worldLandmarks`（同序的 21 个三维米制点）。图像 x、y 分别相对宽、高归一化，z 以腕为参考，尺度近似 x。缺点、非有限坐标、退化几何或低分观测不会激活动作。`score` 来自左右手分类，不能代表每个关节的精度。

**镜像约定**　默认输入是未经翻转的感光画面和对应的 Google 分类。仅当送给检测器的像素已水平翻转时设 `inputMirrored: true`。此时还原图像 x、手部局部世界 x 和左右标签。若上游已经完成校正就保持默认值。预览的翻转由渲染器同时应用在画面与关键点上。输出左右始终指人的左右手，运动方向使用未翻转图像坐标。

### 事件顺序与字段

`subscribe(listener)` 返回取消函数。同步、有序交付。所有事件都有 `version: 1`、`source`（相机为 `camera`，自供默认为 `landmarks`）、`session`（从 0 开始，重置后递增）、`sequence`（流内从 1 递增）、`observationId`（每代从 1 递增，重置产生的事件为 null）和 `timestamp`（毫秒）。消费方按只读数据使用，包括内部数组。每个流独立编号，跨流时另保留流标识。

| type | 载荷与使用方式 |
| --- | --- |
| `hand` | `phase` 为 `found / lost`，含临时数值 `id`、`handedness` 和可选 `reason`。身份丢失后重新分配 |
| `gesture` | `phase` 为 `start / end`。含 `id`、`handedness`、`gesture`（`pinch / openPalm / fist`）和可选 `reason`。同一手一次最多保持一个动作 |
| `frame` | 本次变化后发出。含 `width`、`height`、`hands`、`distance` 和 `ambiguous`。`hands` 只含本次可靠可见手，按 id 排序。`distance` 是两个掌心的平面距离，单位为画幅宽度，少于两手为 null |
| `reset` | 当前代结束，附带 `reason`。先结束持有动作，再报告该手 lost。所有手处理完才发布 reset。消费端清除暂存状态 |

每个可见手的字段如下。

| 字段 | 值与单位 |
| --- | --- |
| `id, handedness, score, landmarks` | 临时身份、稳定标签、本帧分类分数和平滑后的 21 个图像点 |
| `center, scale, space` | 归一化掌心 x、y，手尺度以画幅宽度计。`world / image` 表示手形测量来源。两手各有独立世界原点，不相减计算两手间距 |
| `fingers, fingerCount` | 拇、食、中、无名、小指各有 `name`、三段 `bends`（弧度）、`extension`、`flexion`（0–1）和 `extended`（伸展大于 0.5）。计数范围 0–5 |
| `pinchDistance, pinchStrength, pinchRate, pinchReady` | 指尖距离相对掌尺度的比值，闭合强度 0–1，强度每秒变化量（正值为收拢），是否完成松开准备 |
| `wristRotation, palmNormal, palmFacing` | 从图像正上方顺时针转角，范围 −π 至 π。外向单位法向量以 +z 远离相机。掌面为 `camera / edge / away` |
| `velocity, movement` | x 向右、y 向下，分量各用对应轴长每秒。`speed` 按宽高比校正，以画幅宽度每秒计。`horizontal` 为 `left / right / still`，`vertical` 为 `up / down / still` |
| `gestures` | `{ pinch, openPalm, fist }` 三个稳定状态布尔值。每帧可更新连续控制，单次触发仅消费 start 边沿 |

例如，音乐仲裁器可以用同一会话、手号和观测号将捏合开始与随后到达的帧配对，分配独立演奏编号，并在结束、超时或重置时释放。短时遮挡期间不要把空帧当作再次启动的许可。绘制可以合并帧，触发和释放事件应逐个消费。手势事件本身不证明已发声，不应直接计为练习命中。

## 调参和异常处理

以下为合成样本下选择的原型默认值，可传入 `recognition` 或直接传给 `GestureStream`，尚未经过人群标定。

| 参数 | 默认值 | 作用 |
| --- | --- | --- |
| `smoothingMs / velocitySmoothingMs` | 32 / 60 ms | 坐标和变化率时间常数。零关闭对应平滑 |
| `debounceMs / lostAfterMs` | 36 / 220 ms | 候选动作需稳定持续的时间，以及上次可信观测后的身份保留期限 |
| `minScore / movementThreshold` | 0.60 / 0.08 | 最低分类分数及每轴静止区间（画幅宽度每秒） |
| `pinchEnter / pinchExit` | 0.75 / 0.45 | 捏合强度滞回 |
| `openEnter / openExit` | 0.78 / 0.60 | 张掌伸展滞回 |
| `fistEnter / fistExit` | 0.76 / 0.58 | 握拳屈曲滞回 |
| `calibration` | `{ open: 0.9, closed: 0.1 }` | 松开和闭合的相对间距。强度为 `(open − pinchDistance) / (open − closed)` 限幅到 0–1 |

个人校准时，分别收集松开和轻捏两种姿势的 `hand.pinchDistance` 数组，每组至少五个有效样本。调用入口导出的 `calibratePinch(openDistances, closedDistances)`。结果用松开组第 25 百分位和闭合组第 75 百分位拟合。样本不足或两端不可分时返回 `null`，应重新采集。将有效结果传给新会话的 `recognition.calibration`。省略时用默认值，显式传 null 会拒绝测量。目前每个流共用一个范围，不存储个人样本。

- 入镜即闭合不会开始捏合。稳定松开后才可触发。握拳或缺失清除准备标记。张掌和握拳作为姿势状态允许在首次入镜稳定后开始。
- 短时遮挡保留已激活动作，取消未完成候选并中断速度差分。重现时不从预测点推导手势。超过期限会结束动作并撤销身份。相机停帧时按单调时钟检查，检查周期最长 40 ms，浏览器繁忙或冻结会推迟执行。
- 模型内部的检测、存在和追踪置信度下限均设为 0.55，独立于 `minScore`。极端角度、两手互遮、快速移动或起始标签误判仍可能导致漏检或错误身份。此版本面向一位演奏者的左右手。

## 推理、绘制与验证

`tracking` 默认使用 `preferWorker: true`、`cpuOnly: false`、`maxFps: 30` 和 `maxAgeMs: 180`。支持模块 Worker、ImageBitmap 和 OffscreenCanvas 时将帧所有权移交 Worker。GPU 初始化或推理失败时尝试 CPU，Worker 加载、传输或运行失败时回退到主线程并将频率限制到最多 20 Hz。恢复期间丢弃当前结果。每次只处理一帧，繁忙时跳过新帧，不积压待处理图像。

优先使用视频帧回调，无此能力时轮询视频播放时间去重。绘制循环只使用最近一次完整快照。`onStats` 提供 `execution`、`delegate`、本次检测耗时 `inferenceMs`、从帧回调到结果返回的 `latencyMs`、近 1.5 秒有效帧的 `fps` 和 `p95Ms`，以及累计接收、跳过、过期或恢复计数 `completed / skipped / stale`。合成模式只显示输入速率。延迟不含传感器曝光、动作防抖、屏幕刷新或音频输出。

单次开发测量使用 Chrome 159 无头浏览器，同一张 640 × 960 双手图片、CPU 后端、每次一帧，预热 5 次后取 40 次中位数。主线程直接调用耗时约 37.4 ms。Worker 返回结果约 39.1 ms，发起调用的同步部分低于 0.1 ms。两组均有 40 次双手结果。选用 Worker 的依据是为主线程保留交互和绘制时间，帧传输会引入额外耗时。该测量不代表手机、真实视频或硬件 GPU 表现。

```sh
npm test
npm run test:browser
# 可选，提供下文所列的 Google 示例图片
npm run test:browser -- /path/to/woman_hands.jpg
```

- `npm test` 用 Node 内置测试框架运行 [合成观测和模拟设备测试](../tests/engine/)。覆盖左右手、镜像、尺度、宽高比、角度、噪声、交叉、短时遮挡、超时、重复触发、校准、权限竞争、清理异常、后端降级、时序和事件。无需相机或模型。
- 浏览器测试需先安装依赖和模型，默认使用已安装的 Chrome。也可执行 `npx playwright install chromium` 后将 `BROWSER_CHANNEL` 设为 `chromium`。测试自行启动临时本地服务器，通过虚拟相机检查 1380 和 390 像素视口、模拟控制、真实模型启动、暂停、恢复、停止、拒绝授权、主线程 CPU 空白帧及同源 GET 请求。
- 额外检查可使用 [Google 示例笔记本](https://github.com/google-ai-edge/mediapipe-samples/blob/main/examples/hand_landmarker/python/hand_landmarker.ipynb)中的[双手图片](https://storage.googleapis.com/mediapipe-tasks/hand_landmarker/woman_hands.jpg)。测试分别输入原图和水平翻转图，验证每手 21 点、左右标签及复原后的掌心水平位置。仓库不包含该图片，测试不会自动下载它。
- 发布前仍需经同意的真人实测，按设备、左右手、肤色、照明、遮挡、速度和浏览器记录误触、漏检、身份切换及延迟分布。移动视口检查不能代替 iOS 和 Android 实机。未测真实相机权限弹窗、前后镜头硬件切换或持续运行的功耗。

### 公开参考

[Google Hand Landmarker Web 指南](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web) · [HandLandmarker API](https://developers.google.com/edge/api/mediapipe/js/tasks-vision.handlandmarker) · [HandLandmarkerResult](https://developers.google.com/edge/api/mediapipe/js/tasks-vision.handlandmarkerresult) · [FilesetResolver](https://developers.google.com/edge/api/mediapipe/js/tasks-vision.filesetresolver) · [getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) · [停止媒体轨道](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/stop) · [视频帧回调](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback)
