# Gesture Music Lab

Your voice. Your hands. Your music.

Fanqi Zhu’s adaptation of [Eric Wei’s Gesture Synth](https://github.com/ericwei97-cloud/gesture-synth). The [original license](LICENSE) permits personal, educational and non-commercial use with attribution. Commercial use requires permission from Eric Wei. [Lucide icon license](assets/lab/LUCIDE-LICENSE.txt).

## Local development

Run `python3 tools/serve.py --open` from the repository root. The [loopback preview](http://127.0.0.1:4178/) serves the app without exposing backend files or logging sign-in callback codes. Guest mode requires no build or credentials. Use localhost or HTTPS for camera access. The original MediaPipe runtime and model are fetched when tracking starts. Device access is optional. Click a chord to play without a camera.

The [production site](https://alanesnape.github.io/gesture-music-lab/) uses a [separate static build](docs/PAGES.md). This branch is for development. Confirm before changing production. See the [deployment audit and rollback procedure](docs/AUDIT.md).

## Project record

- [完整产品需求](docs/PRODUCT.md) · [技术要求](docs/TECHNICAL-REQUIREMENTS.md) · [执行约束](docs/DELIVERY.md)
- [架构及设计系统](docs/ARCHITECTURE.md) · [数据库、权限、验证](docs/DATABASE.md) · [开发路线与验收](docs/ROADMAP.md)
- [音乐引擎与模板质量校验](docs/MUSIC.md) · [美术来源及生成记录](docs/ARTWORK.md) · [Phase 0–1 验证与待办](docs/VERIFICATION.md)
- [Phase 2 辅助演奏、录制与验证](docs/PHASE-2.md)
- [Phase 3 个性化与验收](docs/PHASE-3.md) · [登录](docs/AUTH.md) · [私人同步](docs/CLOUD.md) · [编配服务](server/README.md)

## Try the development build

Start in **Home** to play a recommendation or continue your most recent arrangement. **Explore** remembers your grid or list preference. Preview a template or choose **Use Template** to change pitch, sound and accompaniment register. Select a chord to hear it and see the hands. **Start Playing** opens self-paced practice. **Save Version** keeps the arrangement in this browser. **Create** also accepts a chord chart and opens Free Play. The first collection contains eight original studies and the supplied simplified Remember Me accompaniment, pending rights review. Its preview pulse is not a song timeline.

Follow the dashed hand guides in **Self-paced**, or try **Guided** on Blue Hour. Choose **Free** to turn the hints off. Record Starfield, Camera or Audio only. Press **Record** and play with your hands or tap individual chords without a camera. Microphone input is opt-in. Preview, trim, save a private copy, export or retake. Important recordings should also be downloaded. Clearing site data removes local drafts and saved recordings.

Open **My Studio → Music Profile** to try a different sound, register, hand preference or speed on a song. In **Blue Hour**, choose **Soft & slow**, listen to both versions, apply the change and restore a previous version from **Version History**. These local controls also work offline once the app is loaded.

[Configure a development project](docs/AUTH.md) for accounts. Copying guest data is opt-in. **Sync Studio → Sync Now** transfers private changes on each device. The optional [arrangement gateway](server/README.md) needs separate server configuration and a verified account. See [Phase 3 verification](docs/PHASE-3.md) for outstanding live checks. Public posting and real-time chat remain future work. Messages supports a local draft and device sharing.

To run the offline music tests with Node 24 use `node --test tests/music-engine.mjs tests/factory-cli.mjs tests/stage.mjs tests/ghost.mjs`. For browser and database tests see [verification](docs/VERIFICATION.md). Review licensing before any public rollout. The old portfolio assets remain in the source history and are not loaded by the new entry point.
