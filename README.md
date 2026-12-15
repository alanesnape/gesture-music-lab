# Gesture Music Lab

Your voice. Your hands. Your music.

Fanqi Zhu’s adaptation of [Eric Wei’s Gesture Synth](https://github.com/ericwei97-cloud/gesture-synth). The [original license](LICENSE) permits personal, educational and non-commercial use with attribution. Commercial use requires permission from Eric Wei. [Lucide icon license](assets/lab/LUCIDE-LICENSE.txt).

## Local development

Run `python3 -m http.server 8000 --bind 127.0.0.1` in the checkout and open [localhost](http://127.0.0.1:8000/). No build step or API keys are needed. Use localhost or HTTPS for camera access. The original MediaPipe runtime and model are fetched when tracking starts. Device access is optional. Click a chord to play without a camera.

The [production site](https://alanesnape.github.io/gesture-music-lab/) remains separate. This branch is for development only. Confirm before changing production. See the [deployment audit and rollback procedure](docs/AUDIT.md).

## Project record

- [完整产品需求](docs/PRODUCT.md) · [技术要求](docs/TECHNICAL-REQUIREMENTS.md) · [执行约束](docs/DELIVERY.md)
- [架构及设计系统](docs/ARCHITECTURE.md) · [数据库、权限、验证](docs/DATABASE.md) · [开发路线与验收](docs/ROADMAP.md)
