# 架构选择与边界

## 浏览器和交付

沿用 GitHub Pages 与相对路径 ES modules。当前静态库、编配计算、Web Audio 和 Canvas 都能在浏览器直接运行，保留现有文件可避免二次初始化摄像头及音频图。以独立模块隔离视图、模板、编配、试听、现场舞台、游客持久化。浏览器前进后退使用 hash，直接访问子路径不要求服务器 rewrite。暂不引入 React、打包服务或运行时 UI 依赖。多会话实时订阅、登录态和异步缓存变复杂时，先为数据边界添加类型和契约测试，再评估将外壳迁到 TypeScript 和组件框架，保持乐器实例独立。禁止在每次帧更新时重建页面。

## 设计系统

桌面使用 macOS 风格左侧导航，窄屏改为 iOS 风格底栏，主操作用实心蓝色，正文和次要说明使用分级黑灰。相册式网格让用户直接看到可以试听的内容。浅色与深色跟随系统。控件关闭动画时可用，键盘焦点清晰。设计参考 Apple 官网及 HIG 的 sidebars.md 与 tab-bars.md 的 Best practices、collections.md 的 Best practices、typography.md 的 Using system fonts、buttons.md 的 Style 和 accessibility.md 的 Vision。项目自行选择断点、留白、摄影和配色。图标为本地 Lucide 路径及原创波形标识，许可见 assets/lab/LUCIDE-LICENSE.txt。

## 音乐与设备

1. 官方目录和用户和弦都通过相同的编译器。每条记录包含素材标识、版本、乐句、拍数、来源、音色、难度与时标类型。移调与伴奏八度分开，映射调不等于歌唱音域。没有可信旋律或原始时标时不给出精准推荐。
2. 试听与演奏用独立的 SynthEngine 实例，复用相同的音高、包络和音色。切换页面停止试听，退出舞台释放设备。只有用户主动开启设备才请求授权。现场只接受真实的稳定姿势与已发出频率，试听和自动进行不计为完成用户手势。
3. [Phase 2 录制模块](PHASE-2.md)将摄像画面或星空场景绘制到独立 canvas。舞台交互层单独绘制虚影。录制只接场景流与用户演奏总线，另将已授权麦克风经独立增益节点接入 MediaStreamDestination，禁止录入模板试听。用 [MediaRecorder 能力检测](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static) 后实际试录，处理最后一块、空片、音画偏移及中断，预览并重新解码导出文件。草稿媒体用 IndexedDB，压力和失败需提示。用户点击确认前不得上传或公开。

## Phase 3 运行边界

[账户模块](AUTH.md)按需载入固定版本 SDK。身份变化时关闭设备并重建页面。已验证的账号与访客使用不同的 localStorage 键和 IndexedDB 库。[同步模块](CLOUD.md)在明确操作后合并本地、上次同步与当前云端三个版本。媒体独立存放，使用 SHA-256 校验。开发库中所有表开启 RLS。浏览器独立运行音高检测与手势验证。[Node 网关](../server/README.md)只请求结构化编配意图，在服务器和浏览器分别重算并校验，采用前仍可试听或取消。没有配置的客户端只提供本机调节。

## 后端与其他服务的启用条件

- 优先用 Supabase Auth + PostgreSQL + [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) + [Storage](https://supabase.com/docs/guides/storage/security/access-control) + Realtime。数据库迁移与真实云部署相互独立。先在隔离开发项目验证跨账户权限和撤销。游客数据仅经明确选择后迁移，幂等写入，校验成功后再询问是否保留本地副本。公开主页绝不能查询私有 Studio。连接令牌由后端保管。
- [Railway 服务](https://docs.railway.com/services)是运行 Python 分析任务和服务端 LLM 网关的候选；仅当需要异步计算和密钥隔离时建立。先验 JWT、校验 JSON 和媒体字节、限制时长、速率和配额，再按用户和输入摘要排队。设置短期签名 URL、超时、重试上限、日志脱敏、临时音频清理和用量告警。不允许把服务密钥放到 Pages、公开分支或日志。
- 自然语言只生成受限结构化意图。Function Calling 可调用已有曲库检索、音域比较、手势验证或预览编译。严格 Schema 禁止额外字段，限制移调和速度范围，工具输出再按用户身份授权并重新编译。不可执行时保留原版本并解释原因。禁止模型伪造曲目、分析结果、授权、用户行为或参与发布确认。
- 分析候选为 librosa 的 chroma、beat tracking、pYIN 与 [Essentia](https://essentia.upf.edu/algorithms_reference.html) 的调性、和弦与主旋律分析。先用授权单声部、多声部、弱拍及转调样本比对和弦时长加权准确率、音分误差、节拍偏差、延迟和授权条件。人声与混合音轨分开测；可信阈值由标注集确定，低置信度退回建议编配、自定速度与人工编辑。本阶段未运行音频模型。
- Apple Music、Spotify、网易云音乐各自按官方授权范围评估曲库、OAuth、歌单、播放、分析、缓存与撤销。可读歌单不代表可下载或分析。只输入歌名时，无法验证的数据必须标为建议编配。

## 需要用户参与的节点

本地开发和本阶段测试无需新增账户。独立 Supabase 开发项目已连接。本机邮件链接登录使用获准的团队邮箱。数字验证码需配置发件服务与邮件模板，Google 登录需按控制台回调地址配置 Google OAuth。管理密钥只配置到服务端。分析或自然语言功能启用前，再选择有明确限额的托管及模型账户，把密钥配置到服务端环境并设置预算上限。音乐平台开发者申请须等到确认具体数据范围再启动。不代购、不代开付费套餐、不通过聊天索取密钥。
