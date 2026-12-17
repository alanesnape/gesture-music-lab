# 独立实时音乐引擎 · Phase 3

本阶段以[独立功能规格](./ENGINE_ARCHITECTURE.md)和[第二阶段手势事件契约](./GESTURE_ENGINE.md)为输入，在独立目录开发。乐理、声部、音色参数、映射和交互均由本阶段设计。开发时没有读取或改写继承的乐器、音色或映射实现。第一阶段审计曾接触旧代码，此处说明工程边界，不对项目整体的权利状态作担保。

## 先弹奏

在仓库根目录使用 Node.js 22 或更高版本，运行 `node tools/gestures-serve.mjs instrument` 或 `npm run instrument`，打开 [本机乐器](http://127.0.0.1:4389/playground/instrument/)。默认地址只监听本机，可设置环境变量 `PORT`。Ctrl+C 停止开发服务器。

- **不用摄像头**也可演奏。按键盘 A、S、D 或按住屏幕琴键，数字 1 至 9 演奏对应和弦垫。按住 **Hold to pinch**，模拟右手从张开过渡到捏合。该按钮送入合成的 21 点观测，经过第二阶段同一识别器和当前映射。改变了触发手势时，这个按钮仍模拟右手捏合。
- **音色与控制**。点击音色名或两侧箭头切换。新音使用新音色，已经按住的声音保持原音色。旋钮可上下或左右拖动，也可使用方向键，双击复位。弯音由手势或 MIDI 控制。开始时建议降低监听音量。
- **编排**。选择 Edit，输入 `Dm7:2 G7:2 | Cmaj7:4 Csus2/G:2`，以空格、逗号或竖线分隔，冒号后为拍数，默认 4 拍。小数拍可用。Apply 仅在整段合法时替换。Play loop 循环，BPM 可在播放中调整。Octave 和 Transpose 同时影响琴键和和弦。和弦垫保留书写的符号，悬停查看实际发声音高。应用新编排或调整音区会停止当前循环。
- **摄像头**。初次运行 `npm ci` 和 `npm run model` 后点 Start camera。默认先张开右手，捏合拇指与食指起音，松开结束。左手伸指数 0 到 5 对应第 1 到 6 个和弦，超过当前长度取最后一个。抬高右手增加音量。只选和弦不会起音。画面镜像和控制坐标遵循第二阶段约定。
- **MIDI**。在支持 Web MIDI 的浏览器主动按 MIDI 才请求输入端口。支持所有通道的按键、零力度松键、CC 7 音量、CC 120/123 通道释放及约 ±2 半音弯音。没有 SysEx 请求或硬件输出。端口移除释放该端口的音。音量和弯音是全局参数。
- **紧急停音**。点 All notes off 或按 Esc，撤销循环、待启动输入和当前声音，并立即切断回声与混响。页面隐藏会执行停音并暂停相机。页面退出时回收自己创建的上下文。正常松键走包络，紧急切断优先保证静音。

[原型页面](../playground/instrument/index.html)与现有网站没有入口连接。原型不读写 localStorage、IndexedDB、用户作品、登录信息或云端，曲序和映射仅在当前页面内存保留。无录音、摄像头上传或麦克风访问。未点相机时不加载相机适配器、MediaPipe SDK、WASM 或模型。

## 音色与素材来源

全部十种音色为本项目新编的 Web Audio 参数化合成音色。带乐器名称的声音为音色近似，没有录制或采样对应乐器。精确参数在 [presets.js](../src/engine/audio/presets.js)，依次为包络、滤波器和振荡器层。以下时间为配套 30 秒试听文件的起点，每种音色 3 秒。试听用同一组 A 小七和弦音，个别音色改变音的重叠时间，并按段平衡响度。

| 时间 | 音色 | 合成思路 |
| --- | --- | --- |
| 00:00 | Soft Piano | 三角波与轻微失谐正弦叠加，短暂高频敲击和缓慢衰减 |
| 00:03 | Warm Synth | 两个错开调音的锯齿波，加低八度正弦 |
| 00:06 | Dream Pad | 缓慢起音的双三角波，高八度与三次谐波，长释放 |
| 00:09 | Deep Cello | 低八度锯齿与三角波为主体，加弱高次谐波，模拟弓弦起音 |
| 00:12 | Nylon Guitar | 三角波为主体，二、三、五倍频各自快速消退 |
| 00:15 | Retro Synth | 方波和锯齿波轻度失谐，短释放 |
| 00:18 | Electric Piano | 正弦基音与短促的非整数倍频，模拟琴齿敲击 |
| 00:21 | Ambient Bells | 非整数频率比与长余音，模拟铃体共鸣 |
| 00:24 | Plucked Strings | 极短起音，锯齿和三角波，迅速收暗 |
| 00:27 | Sub Bass | 低八度正弦为主体，三角波补充轮廓 |

**外部素材清单**　本阶段外部音频采样、预设包、脉冲响应文件、字体、图标包和音乐片段均为零项，无新增第三方依赖。房间响应由本地算法生成。界面使用系统字体、手写 SVG 和 Canvas。试听音频由本次合成器离线生成，不是运行时素材。代码仓库未附第三方媒体文件，也未更改项目许可。

| 既有依赖 | 来源、许可和用途 |
| --- | --- |
| [@mediapipe/tasks-vision 0.10.35](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.35) | Apache-2.0。仅可选视觉输入，JS 与 WASM 同源 |
| [Hand Landmarker Full float16 v1](https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full) | 模型资料标注 Apache-2.0。沿用[第二阶段固定下载地址与摘要](../src/engine/tracking/model.js)，未随包分发 |
| [Playwright 1.62.1](https://www.npmjs.com/package/playwright/v/1.62.1) 与 playwright-core | Apache-2.0，仅开发测试。可选 fsevents 2.3.2 为 MIT。完整性记录见 [package-lock.json](../package-lock.json) |

宿主浏览器和系统 Web Audio 实现由用户环境提供。分发前仍应核对依赖许可和通知。

## 独立模块与事件

| 模块 | 责任 |
| --- | --- |
| [audio](../src/engine/audio/index.js) | 管理 Web Audio 上下文、发声、包络、效果、限幅和销毁。只接收定时音乐事件 |
| [music](../src/engine/music/index.js) | 音阶、和弦、转位、移调、声部连接和文本曲序。[PerformanceBus](../src/engine/music/performance.js)把多输入演奏动作分解为成组音符 |
| [mapping](../src/engine/mapping/index.js) | 接收带时间戳的普通对象，输出选槽、触发和连续控制。对追踪供应商和音色没有依赖 |
| [sequencer](../src/engine/sequencer/index.js) | 从音频时钟推导拍位，负责预排、循环、调速、追赶和停止，不依赖绘制 |
| [原型组合入口](../playground/instrument/instrument.js) | 组合音频和输入，维护临时曲序、选择与显示。[tracking.js](../playground/instrument/tracking.js) 是视觉输入适配器 |

### 最小演奏示例

```js
import { InstrumentAudio } from './src/engine/audio/index.js'
import { PerformanceBus } from './src/engine/music/performance.js'
import { chord, parseProgression } from './src/engine/music/index.js'
import { Sequencer } from './src/engine/sequencer/index.js'

const audio = new InstrumentAudio({ preset: 'Warm Synth' })
const clock = () => audio.currentTime
const send = event => audio.dispatch(event)
const live = new PerformanceBus({ clock, send })
const transport = new Sequencer({
  clock, send, bpm: 90,
  release: (source, at) => audio.releaseSource(source, at),
})

// 由用户点击调用
async function play() {
  await audio.start()
  transport.play(parseProgression('Dm7:2 G7:2 Cmaj7:4', { octave: 3 }))
}
function press() {
  live.handle({ type: 'press', source: 'pad', id: 'one', notes: chord('G7'), velocity: 0.63 })
}
function release() {
  live.handle({ type: 'release', source: 'pad', id: 'one' })
}
function stopNow() {
  transport.stop()
  live.releaseAll()
  audio.panic()
}
```

每台乐器使用一个实时演奏总线。`source` 和 `id` 是非空字符串，共同标识一次按住操作。`press` 接受 1–16 个 MIDI 音高和 0–1 力度，同键重复按住被忽略。`release` 结束当时锁定的整组音。`releaseSource` 只结束该来源的按键。不同设备同音互不干扰。`midiEvent(data, port)` 将支持的 MIDI 消息转换为这些事件或 `control`，不处理的消息返回 null。触屏、键盘、手势适配器均运行在宿主侧。

音频接收器 `dispatch(event)` 返回是否接受。`at` 以音频上下文秒为单位，省略表示现在。手势时间戳以毫秒表示，仅用于动作判定，不能直接当作音频时间传入。

| type | 参数 |
| --- | --- |
| `noteOn` | 单个音的独立字符串 `id`、`source`、`note` 0–127、`velocity` 0–1、可选 `preset`、`pan` −1 至 1 和 `at`。相同音高可以使用不同 id |
| `noteOff` | 与起音相同的 `id` 和 `source`，可选 `at`。释放后保留包络尾音 |
| `control` | `name`、`value`、可选 `at`。`volume / width / delay / reverb` 范围 0–1，`pan` 为 −1 至 1，`bend` 为 −12 到 12 半音，`cutoff` 为 80–18000 Hz，受采样率约束 |

`start()` 通过明确的用户操作创建或恢复上下文。测试可注入 `new InstrumentAudio({ context })`。`releaseSource(source, at)` 以约 18 ms 缩短当前声部释放并取消尚未开始的音，保留效果尾音。`panic()` 立即断开全部干湿信号，重建混音路径，保留实时控制值。停止时先撤销上游排程。`await audio.dispose()` 释放图和内部上下文，注入的上下文由调用方关闭。

### 发声与节奏

- 十二平均律以 A4 = 440 Hz 为基准。每个音由最多四个振荡器叠加，经动态低通、分段 ADSR 和声像进入总线。按时间计算提前松键时的包络值，重建被截断的斜坡。上限 20 个活动音，优先回收释放尾音，再回收最早开始的音。现场抢占允许约 8 ms 交叠。
- 主低通和声像之后并行接入直达声、285 ms 带阻尼反馈延迟、1.6 秒合成立体声卷积。总音量之后接双曲正切软限幅器和分析器。样本幅值上界低于 0.9，不保证扬声器实际响度。常规参数使用约 12 ms 指数时间常数。控制、预设和图的具体参数见 [mixer.js](../src/engine/audio/mixer.js) 和 [voice.js](../src/engine/audio/voice.js)。
- `scale(tonic, mode, octave)` 返回大调或自然小调七级音，`diatonic(tonic, mode, octave, sevenths)` 逐级叠置三度并保留调内拼写。`chord(symbol, octave, inversion)` 支持大小、增减、sus2、sus4、属七、大小七、减七、半减七及挂留七和弦。斜线低音限和弦内音，与数字转位二选一。`transpose(notes, semitones)` 按半音整体移动。
- `voiceLead(previous, notes)` 搜索紧密排列的转位和合法八度，最小化有序声部配对的半音移动平方和。声部数不同时先匹配两端，再按相对次序匹配中间声部。指定斜线低音时保持低音类别。逐和弦优化，暂未在循环连接处做全局优化。
- `parseProgression(text, { octave, beats, transpose, voiceLeading })` 输出 `{ symbol, notes, beats }[]`。`Sequencer.play(steps, { loop: false })` 播放一次，默认循环。步进可带力度和声像，空音符数组表示休止。引擎支持 20–400 BPM，原型限制 30–240。每 25 ms 补齐未来 100 ms 的事件。`position` 为当前音频时间对应的 `{ index, beat, beats, cycle }`，停止后为 null。`setBpm` 保持已交给音频图的边界，修改未排程时值。延迟恢复跳过过时的起音，停止调用 `release('sequence', now)`。

## 手势映射与学习

`new GestureMapper({ preset, send, onLearn, minScore: 0.6 })` 的 `handle(event)` 按序消费[手势事件 v1](./GESTURE_ENGINE.md)。`gesture.start` 只在同次有效 `frame` 到达后生效。先更新参数和选槽，再发送一次 `trigger`。短暂失踪不重新起音，结束、丢失、重置或修改映射释放持有音。手势丢失时弯音与声像居中，其他旋钮保留最后值。

| 输出动作 | 宿主行为 |
| --- | --- |
| `{ type: 'select', index }` | 零起始槽位，更新候选，保持已起音高 |
| `{ type: 'trigger', phase, id, velocity }` | start 锁定所选和弦并发送 press，end 以相同 id 释放 |
| `{ type: 'control', name, value }` | 更新全局连续控制。`dynamics` 留在映射器内决定下次起音力度 |

五个预设默认都用右手捏合触发、左手伸指数选择。预设只切换映射，可与任意音色组合。

| 预设 | 附加动作 |
| --- | --- |
| Beginner | 右手高度控制音量，较缓慢平滑 |
| Expressive | 右手高度、腕转和速度控制音量、弯音与力度，左手指尖间距控制截止频率，双手距离控制立体声宽度 |
| Free Play | 右手横移与速度控制声像和力度，左手高度控制滤波，双手间距控制混响 |
| Virtual Cello | 右手高度和速度控制音量与力度，左腕细调音高，左手捏合间距控制明暗。可配 Deep Cello |
| Electronic Performance | 右手高度、横移、腕转控制音量、声像、大范围弯音，左手控制截止频率、延迟、混响，双手控制宽度 |

`setPreset(name)` 加载完整预设，`routes` 返回副本，`setRoutes(array)` 先校验整组规则，再释放和替换。单条含 `hand / source / target`，可选 `sensitivity`、`deadZone`、`smoothingMs`、`invert` 和 `index`。高度用 1−y，腕转在 ±π/2 饱和。声像和弯音使用中心死区，其余连续参数在低端设置死区。按时间差指数平滑，截止频率采用指数映射，力度由手速映射到 0.25–1。选槽用持续时间抵抗抖动，起音时可直接提交同帧选择。

```js
mapper.setRoutes([
  { hand: 'Right', source: 'pinch', target: 'trigger' },
  { hand: 'Left', source: 'fingerPattern', target: 'select',
    patterns: { '01000': 0, '00100': 1, '01100': 2, '11111': 3 } },
  { hand: 'Right', source: 'wristRotation', target: 'bend',
    deadZone: 0.07, sensitivity: 0.25, smoothingMs: 45 },
])
```

在 **Mappings** 编辑器选择目标、输入和手，点 Apply mapping 替换对应目标。五位指形按拇指到小指排列，1 为伸展。界面使用从 1 开始的垫号，代码使用从 0 开始的下标。例如 `01000=1 00100=2` 区分只伸食指和只伸中指。没有对应规则时保持原选择。

**Gesture Learn** 在相机运行时启用。先保持稳定，再选目标并点学习。触发器捕捉下一次新动作，连续目标按相对基线的显著变化识别。手距要选择双手距离输入。指形模式将当前可用手形绑定到指定槽位。学习过程不会因示范发声。快速抬手可能同时产生速度信号，建议缓慢单独改变所需参数，或手动指定映射。`learn(target, options)` 可通过 `source` 限定信号，`cancelLearn()` 取消。学习只修改内存中的规则，没有采集或训练模型。

## 验证与限制

```sh
npm test
npm run test:music
npm ci
npm run test:audio
npm run model
npm run test:audio -- --camera
npm run test:browser
```

Node 测试不依赖浏览器。浏览器测试使用本机 Chrome，或先 `npx playwright install chromium` 再指定 `BROWSER_CHANNEL=chromium`。`--camera` 使用虚拟相机和本地真实模型。MIDI 使用模拟端口。实际相机、物理 MIDI、手机、不同声卡和长期运行负载均待实测。

本阶段提交前，Node 测试 99 项通过，包含原有 52 项和新增 47 项。另运行 Chrome 32 kHz 立体声 [OfflineAudioContext 检查](../tests/music/offline.js)，十个音色均有非零输出，堆叠峰值 0.881107，测试换音边界最大相邻样本差约 0.0052，急停后指定静音窗口 RMS 为 0。边界值只对应测试音符与时段。浏览器集成覆盖键盘、触屏、模拟 MIDI 拔出、模拟手势、曲序错误、变速、映射与相机释放。离线结果不能说明实际设备延迟、主观音质或所有平台换音表现。

公开接口参考包括 [Web Audio](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)、[音频时钟](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/currentTime)、[离线渲染](https://developer.mozilla.org/en-US/docs/Web/API/OfflineAudioContext/startRendering)、[Web MIDI 端口](https://developer.mozilla.org/en-US/docs/Web/API/MIDIAccess)和 [MIDI 消息](https://developer.mozilla.org/en-US/docs/Web/API/MIDIMessageEvent/data)。
