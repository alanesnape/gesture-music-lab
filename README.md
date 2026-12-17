# Gesture Music Lab · Practice, Explore and Create

This local interface for [Gesture Music Lab](https://github.com/alanesnape/gesture-music-lab/tree/ad8aa92180f423b03c48476a9707cc44106b3fc6) uses system fonts and [locally stored cover art](docs/ARTWORK.md). It follows your device appearance by default. Open the account button in the upper right to choose **Automatic**, **Light** or **Dark** under **Appearance**.

From this directory run `python3 -m http.server 8768 --bind 127.0.0.1` and open [Gesture Music Lab locally](http://127.0.0.1:8768/). No build step is required. Use the same browser, hostname and port to return to your locally saved takes. Camera hand tracking needs internet access to load its model.

- The [vector mark](favicon.svg) combines a handwritten G with a musical note. Select the mark to return home without a page reload.
- Opening a visible cover in the grid moves its artwork to the editor. Use the editor’s back link to return to the same place in the grid.
- Home opens on Blue Hour for first-time visitors. Once you play a piece, Home shows your most recently played arrangement and its settings. Tap a chord to hear the opening or choose Play Again to start from the beginning.
- Explore is the complete catalogue. Search all eight templates, filter by style and level, switch views, preview a song or bookmark it. Your Music Profile can move matching styles and sounds up the list.
- Create lets you tap pads or type chords, audition your progression and open it in the editor. Its draft is kept in the current browser tab, separately from saved arrangements. The Free Play shortcut opens the instrument directly.
- On phones you can drag a panel down from its handle or title. The close button and Escape also dismiss it.
- The design respects the device’s reduced motion preference. Browsers with reduced transparency and increased contrast support also adjust the surfaces and controls.

## Independent engine review

The [migration report](docs/MIGRATION_REPORT.md) describes the integration and the checks still needed on physical devices. This branch is for review. It has not been deployed.

Hold your left palm over a chord tile. Pinch your right thumb and index finger to play, then release. On-screen pads work without camera access. Hold both fists for half a second to start or stop the opening phrase. Only fresh gesture attacks count toward practice.

The static app requests the pinned MediaPipe SDK, WASM and verified Hand Landmarker model after camera permission. The independent development playgrounds use local assets. For local regression tests with Node 22 or newer and Chrome installed, run `npm ci`, `npm run model`, `npm test` and `npm run test:product`. Product tests run on a local Pages-style subpath with virtual devices, isolated storage and simulated account services.

## Original project

[Open Gesture Music Lab](https://alanesnape.github.io/gesture-music-lab/) · [Development source](https://github.com/alanesnape/gesture-music-lab/tree/dev/phase-3-personalization) · [Project roadmap](https://github.com/alanesnape/gesture-music-lab/blob/dev/phase-3-personalization/docs/ROADMAP.md)

Play one of eight original arrangements, change the key and sound, and record with a camera, Starfield, or audio only. Try **My Studio → Music Profile** and listen to two versions side by side. You can use the chord pads without camera access.

Guest recordings stay in the current browser. Export a copy before clearing site data. Email access is limited to project team members during testing. Open the latest sign-in link in the same browser on the same device. Cloud transfers require **Sync Now**. Public posts, chat and online AI arrangement are not enabled.

The main branch contains the static GitHub Pages release. See the [release procedure](https://github.com/alanesnape/gesture-music-lab/blob/dev/phase-3-personalization/docs/PAGES.md) for checks and rollback.

Adapted by Fanqi Zhu from [Gesture Synth by Eric Wei](https://github.com/ericwei97-cloud/gesture-synth). The [license](LICENSE) covers personal, educational and non-commercial use with attribution. Commercial use requires the original author's permission. [Lucide icon license](assets/lab/LUCIDE-LICENSE.txt).
