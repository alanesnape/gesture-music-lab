# Gesture Music Lab · Practice, Explore and Create

This local interface for [Gesture Music Lab](https://github.com/alanesnape/gesture-music-lab/tree/ad8aa92180f423b03c48476a9707cc44106b3fc6) uses system fonts and [locally stored cover art](docs/ARTWORK.md). It follows your device appearance by default. Open the account button in the upper right to choose **Automatic**, **Light** or **Dark** under **Appearance**.

From this directory run `python3 -m http.server 8768 --bind 127.0.0.1` and open [Gesture Music Lab locally](http://127.0.0.1:8768/). No build step is required. Use the same browser, hostname and port to return to your locally saved takes. Camera hand tracking needs internet access to load its model.

- The [vector mark](favicon.svg) combines an open hand with a musical note. Select the mark to return home without a page reload.
- Opening a visible cover in the grid moves its artwork to the editor. Use the editor’s back link to return to the same place in the grid.
- Explore opens on Blue Hour. Tap a chord to hear the opening, or browse New Arrivals. Continue Creating shows recent projects and saved versions.
- Explore is the complete catalogue. Search all 20 templates, filter by style and level, switch views, preview a song or bookmark it. Your Music Profile can move matching styles and sounds up the list.
- Create lets you tap pads or type chords, audition your progression and open it in the editor. Its draft is kept in the current browser tab, separately from saved arrangements. The Free Play shortcut opens the instrument directly.
- On phones you can drag a panel down from its handle or title. The close button and Escape also dismiss it.
- The design respects the device’s reduced motion preference. Browsers with reduced transparency and increased contrast support also adjust the surfaces and controls.

## GestureLab V2 instrument

The V2 interface uses the independent recognition, mapping, Web Audio and Canvas modules in [src/engine](src/engine). Move your left palm over a chord tile and pinch your right thumb and index finger to play it. Release to play again. Use the pads without a camera. The original attribution, license texts and library notices are available to guests and signed-in users in **Settings → [About & licenses](credits.html)**.

### First chord and practice controls

On Explore, tap a chord on the record sleeve to hear it. Choose **Play Blue Hour** to open the instrument, or select the song title for details and **Remix**. In the instrument, tap the highlighted pad to hear your first chord. Camera access is optional. Choosing **Camera** enables instrument sound and starts hand tracking.

The mode picker offers **Guided**, **Self-paced**, **Assisted** and **Freestyle**. **Start rhythm** adds the beat and timing rail in Guided and Assisted. **Self-paced** waits for the matching chord. The stage settings panel keeps recording options near the top. Expand **Hand tracking** for calibration or **Guide options** for detailed timing, scores and the first-chord tip.

### Free Play and Ghost Gesture

Open [Free Play](https://alanesnape.github.io/gesture-music-lab/#create/free) and type `C F G`, paste your chords or choose **Try guide**. **Now** and **Next** show the two hand poses for each chord. The guide waits until you play the current chord. Use **Hide guide** to improvise. Clearing the field restores the seven pads in your selected key. There is no click track, countdown or automatic accompaniment.

Choose **Record** to start the camera and instrument audio together, or **Start camera** to practise first. The microphone is off by default. The camera video excludes the guides and controls. **Stop** opens the recording review. To play without a camera, tap or slide across the pads and choose **Audio only** in Settings to record. Template performances retain rhythm guidance.

## Original project

[Open Gesture Music Lab](https://alanesnape.github.io/gesture-music-lab/) · [Development source](https://github.com/alanesnape/gesture-music-lab/tree/dev/phase-3-personalization) · [Project roadmap](https://github.com/alanesnape/gesture-music-lab/blob/dev/phase-3-personalization/docs/ROADMAP.md)

Play one of 20 original arrangements, change the key and sound, and record camera video or audio only. Try **My Studio → Music Profile** and listen to two versions side by side. You can use the chord pads without camera access.

Guest recordings stay in the current browser. Export a copy before clearing site data. Email access is limited to project team members during testing. Open the latest sign-in link in the same browser on the same device. Cloud transfers require **Sync Now**. Public posts, chat and online AI arrangement are not enabled.

This branch contains the static GitHub Pages release. See the [release procedure](https://github.com/alanesnape/gesture-music-lab/blob/dev/phase-3-personalization/docs/PAGES.md) for checks and rollback.

Adapted by Fanqi Zhu from [Gesture Synth by Eric Wei](https://github.com/ericwei97-cloud/gesture-synth). The [license](LICENSE) covers personal, educational and non-commercial use with attribution. Commercial use requires the original author's permission. [Lucide icon license](assets/lab/LUCIDE-LICENSE.txt).
