# 正式版核查与回退

2026-12-15 在全新 Chrome 会话打开 [GitHub Pages](https://alanesnape.github.io/gesture-music-lab/)，响应 HTTP 200，标题 Gesture Music Lab · Fanqi Zhu。通过 Playwright 读取浏览器接收的响应体，与 [07c6026](https://github.com/alanesnape/gesture-music-lab/commit/07c6026fa07ca730c027055b36fad456cd73456f) 的 git 对象逐个比对。首页、8 个应用脚本（含依赖）、样式、字体和插图均以网络实际加载为准。首页 SHA-256 为 `4267b09b9c661b18f484127ec76a2cfe1d564e63e45bd46bad0a6858f3291ac4`。进入无相机试听后音频状态为 running，按钮变为 Stop preview，并在结束时恢复 Preview chord。此次未申请真实摄像头权限。

## 原有模块

- 旧入口将作品集首页、导航目录、乐器、教学、开发说明放在同一文档。仅有演奏者手动提供视频后才显示演示区。没有真实账号、云端媒体、模板库、录制保存或聊天服务。
- `assets/music.js` 是映射、稳定器和合成器的唯一依据。保留 100 ms 稳定窗口、140 ms 自动进行触发、900 ms 步进、七级音在主音下方、五种音色的独立音区与包络。左手食指加小指优先于普通计数，拇指决定 VI 或 VII。相同的右手组合会触发自动进行。
- `assets/instrument.js` 串联音频、摄像头、MediaPipe。原版按需下载模型。渲染模块 `assets/visuals.js` 初始化时绑定视频和画布，切页需正确释放设备和复用元素。全屏有原生及网页内回退。旧教学依赖整页 DOM，不应与新版演奏舞台重复绑定。
- 公开仓库无自定义 Actions 部署 workflow，正式站响应与 main 一致。不得将开发分支当作发布源。未改 Pages 设置、DNS、main 或现有其他分支。只有经产品负责人确认才启动发布。

## 可恢复版本

[只读基线分支](https://github.com/alanesnape/gesture-music-lab/tree/archive/pre-consumer-lab-07c6026) 和 [开发分支](https://github.com/alanesnape/gesture-music-lab/tree/dev/consumer-lab-phase-0-1) 分别建立于上述提交。基线仅用于恢复，不在其上开发。如开发验证失败，可在干净检出中执行以下命令独立运行基线，不重写历史。

```sh
git fetch origin
git switch --detach 07c6026fa07ca730c027055b36fad456cd73456f
python3 -m http.server 8000 --bind 127.0.0.1
```

如获准发布后需要回退，基于当时的正式分支新建修复分支，逐一 revert 对应发布提交，复测静态资源、试听、设备关闭与私有媒体权限，由负责人审核后再合并。禁止强推。数据库上线前独立做好快照和恢复演练，前端回退不能替代数据恢复。

## 上线门槛

保留 Fanqi Zhu 改编署名和 Eric Wei 的 Gesture Synth [原许可](../LICENSE)。该许可要求商业用途另获作者许可。公开音乐传播、模板再许可及用户视频分别核实授权范围，简化和弦不代表已获得曲目授权。没有发布 Remember Me 视频，也没有编造任何社区统计。
