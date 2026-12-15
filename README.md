# Gesture Music Lab

Your voice. Your hands. Your music.

Fanqi Zhu’s adaptation of [Eric Wei’s Gesture Synth](https://github.com/ericwei97-cloud/gesture-synth). The [original license](LICENSE) permits personal, educational and non-commercial use with attribution. Commercial use requires permission from Eric Wei. [Lucide icon license](assets/lab/LUCIDE-LICENSE.txt).

## Local development

Run `python3 -m http.server 8000 --bind 127.0.0.1` in the checkout and open [localhost](http://127.0.0.1:8000/). No build step or API keys are needed. Use localhost or HTTPS for camera access. The original MediaPipe runtime and model are fetched when tracking starts. Device access is optional. Click a chord to play without a camera.

The [production site](https://alanesnape.github.io/gesture-music-lab/) remains separate. This branch is for development only. Confirm before changing production. See the [deployment audit and rollback procedure](docs/AUDIT.md).

## Project record

- [完整产品需求](docs/PRODUCT.md) · [技术要求](docs/TECHNICAL-REQUIREMENTS.md) · [执行约束](docs/DELIVERY.md)
- [架构及设计系统](docs/ARCHITECTURE.md) · [数据库、权限、验证](docs/DATABASE.md) · [开发路线与验收](docs/ROADMAP.md)
- [音乐引擎与模板质量校验](docs/MUSIC.md) · [美术来源及生成记录](docs/ARTWORK.md) · [Phase 0–1 验证与待办](docs/VERIFICATION.md)
- [Phase 2 辅助演奏、录制与验证](docs/PHASE-2.md)

## Try the development build

Start in **Explore**. Preview a template or choose **Use Template** to change pitch, sound and accompaniment register. Select a chord to hear it and see the hands. **Start Playing** opens self-paced practice. **Save Version** keeps the arrangement in this browser. **Create** also accepts a chord chart and opens Free Play. The first collection contains eight original studies and the supplied simplified Remember Me accompaniment, pending rights review. Its preview pulse is not a song timeline.

Follow the dashed hand guides in **Self-paced**, or try **Guided** on Blue Hour. Choose **Free** to turn the hints off. Record Starfield, Camera or Audio only. Press **Record** and play with your hands or tap individual chords without a camera. Microphone input is opt-in. Preview, trim, save a private copy, export or retake. Important recordings should also be downloaded. Clearing site data removes local drafts and saved recordings.

Accounts, cloud storage, public posting, AI generation and live chat are future milestones. Messages currently supports writing a local draft and copying or sharing it through the device. No external account or API key is needed through Phase 2. See the [recording test guide and remaining device checks](docs/PHASE-2.md).

To run the offline music tests with Node 24 use `node --test tests/music-engine.mjs tests/factory-cli.mjs tests/stage.mjs tests/ghost.mjs`. For browser and database tests see [verification](docs/VERIFICATION.md). Review licensing before any public rollout. The old portfolio assets remain in the source history and are not loaded by the new entry point.
