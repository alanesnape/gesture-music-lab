# GestureLab

**Your hands are the instrument.** Explore a piece, play it with gestures or chord pads, record a private take and share either the music or the exported file.

This is the frontend preview on `refactor/product-architecture-v2`. [The live site](https://alanesnape.github.io/gesture-music-lab/) runs a separate release. This branch keeps the independent gesture engine and its playground in place.

## Start playing

From the repository root run `python3 -m http.server 57952 --bind 127.0.0.1`. Open [Explore](http://127.0.0.1:57952/#explore) in a current browser. The static app has no build step. Use the same browser profile and address when returning to local recordings.

- **Explore** opens on the Blue Hour interactive demo. Tap a chord or choose Preview. Play This opens the stage directly. The mini player follows you through browsing pages.
- **Create** offers a local arrangement generator, Free Play and Composer. Try “A nostalgic cello arrangement for walking home in the rain.” The generator recognizes a limited vocabulary. Open Music settings to choose an exact tempo, sound, mood, genre, duration or difficulty.
- **My Studio** separates projects, recordings, published work and saved items. Open the profile button for Music Preferences, appearance, account controls, help or a shared code.

For a standalone guest preview, run `python3 tools/pack-preview.py . ../GestureLab-V2.html` and open the resulting file. Its embedded assets support playback, creation and recording without a server in the tested Chrome build. Browser storage and media support can differ for local files. Use the local server for normal development. Camera tracking downloads MediaPipe and its model when requested. The standalone file disables account access and cloud sync.

## Play by ear

Choose Remix to create a separate project. Change the sound or speed and compare an alternative before applying it. Save Version creates a snapshot. On supported arrangements, open Play along, then tap or slide across the keys. A S D F G H work on a keyboard. Hold a key for a short phrase, use Lock to repeat a chord or Loop to let the accompaniment continue. Start Playing opens the recording stage.

Guided shows your current hand positions and the next two shapes. Gold highlights the hand that changes. The white line marks the beat. Blue Hour begins with D for four beats, A for two, G for two, Em for three, G for one and D for four. Match at least 70% of each chord's duration to earn the hold. Notes can ring through the transition as you prepare the next pose. Assisted reduces the hand prompts. Self-paced waits for you. Freestyle removes the targets.

For a camera-free rehearsal, use Play with pads, then hold the highlighted chord or Space. Release and press again for the next chord. Pause to change the practice speed. The stage has separate controls for sound, camera and recording. No hardware is requested on arrival.

## Record and share

Stage settings offer Starfield, camera video or audio where the browser supports them. Choose landscape, portrait or square for video. Camera monitoring and recording the camera are separate choices. The microphone starts off. The default Starfield recording excludes the timing guide, with an option to include it. Ghost hand targets stay off the exported media.

Stop opens a private preview. Review the actual media, rename it, retake, save, export or trim a copy where supported. Export important files before clearing site data. Public posting and community accounts are unavailable.

Share arrangement creates a link containing validated musical settings. Private titles, recordings, notes, account data and prompts stay out of the link. Anyone with a compatible build can play or remix the music. Localhost URLs work on the host computer. For the standalone preview use Copy Code and **Open shared arrangement** in the other copy. Sharing a recording is a separate, explicit file action.

Email sign-in remains limited by the existing team configuration. Use Cloud Sync → Sync Now for supported private data. New project drafts, detailed arrangement settings, private notes, local favorites and play history stay in the current browser. The service schema is unchanged. No online AI provider is enabled.

## Engineering

- [Architecture and development baseline](docs/PRODUCT_ARCHITECTURE_V2.md)
- [User flows](docs/USER_FLOWS.md) · [Routes](docs/ROUTE_MIGRATION.md) · [Design system](docs/DESIGN_SYSTEM.md)
- [Regression report and reproduction steps](docs/UX_TEST_REPORT.md)
- [Independent gesture engine](docs/GESTURE_ENGINE.md) · [Migration plan](docs/MIGRATION_PLAN.md) · [Artwork](docs/ARTWORK.md)

## Credits

Adapted by Fanqi Zhu from [Gesture Synth by Eric Wei](https://github.com/ericwei97-cloud/gesture-synth). The [license](LICENSE) covers personal, educational and non-commercial use with attribution. Commercial use requires the original author's permission. [Lucide icon license](assets/lab/LUCIDE-LICENSE.txt).
