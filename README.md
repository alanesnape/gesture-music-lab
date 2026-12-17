# Gesture Music Lab · Practice, Explore and Create

This local interface for [Gesture Music Lab](https://github.com/alanesnape/gesture-music-lab/tree/ad8aa92180f423b03c48476a9707cc44106b3fc6) uses system fonts and [locally stored cover art](docs/ARTWORK.md). It follows your device appearance by default. Open the account button in the upper right to choose **Automatic**, **Light** or **Dark** under **Appearance**.

From this directory run `python3 -m http.server 8768 --bind 127.0.0.1` and open [Gesture Music Lab locally](http://127.0.0.1:8768/). No build step is required. Use the same browser, hostname and port to return to your locally saved takes. Camera hand tracking needs internet access to load its model.

- The [vector mark](favicon.svg) combines a handwritten G with a musical note. Select the mark to return home without a page reload.
- Opening a visible cover in the grid moves its artwork to the editor. Use the editor’s back link to return to the same place in the grid.
- Home opens on Blue Hour for first-time visitors. Once you play a piece, Home shows your most recently played arrangement and its settings. Tap a chord to hear the opening or choose Gesture Rhythm for the performance view.
- Explore is the complete catalogue. Search all eight templates, filter by style and level, switch views, preview a song or bookmark it. Your Music Profile can move matching styles and sounds up the list.
- Create lets you tap pads or type chords, audition your progression and open it in the editor. Its draft is kept in the current browser tab, separately from saved arrangements. The Free Play shortcut opens the instrument directly.
- On phones you can drag a panel down from its handle or title. The close button and Escape also dismiss it.
- The design respects the device’s reduced motion preference. Browsers with reduced transparency and increased contrast support also adjust the surfaces and controls.

## Gesture Rhythm

Choose Gesture Rhythm from Home or an arrangement. Select Start camera & audio. Match the two hand diagrams, then choose Start rhythm. The four count-in clicks give you time to prepare. The chord at the white line is your target. The longer its coloured bar, the longer you hold the shape. Watch the beat marks and the remaining seconds. Above the hands, the large pair shows your next chord. Gold highlights the hand that moves. The small pair shows the chord after that. The circle counts the beats until you switch. Watch for amber and listen for the rising clicks over the final two beats. Once the current hold is earned, try the new shape a little early. Ready turns green when your hands match, and the chord begins on the beat if you are still in position. A correct match lights up in mint.

Blue Hour starts with D for four beats, A for two, G for two, Em for three, G for one and D for four. Aim to hold the full length. Each chord requires correct hands and audible notes for at least 70% of its own duration. Once you reach 70%, the last notes ring to the end of the bar as you change hands. Only detected playing adds to the percentage. Pause to change speed or try Self-paced to learn each shape. Switching to Free removes the prompts.

For a rehearsal without the camera, start the rhythm and hold the on-screen Hold button or Space. Release and press again for the next chord. The result counts these holds separately. The metronome button silences practice clicks after the count-in. Clicks are excluded from the instrument recording.

## Recording your performance

Gesture Rhythm has three separate recording choices. Starfield video shows the chord names and tones you play, with beat cues during Rhythm. Press Record to start a take and its count-in, then Stop to review and export the video. Camera video records the camera picture after you enable the camera, and Audio only records sound. You can use the camera for tracking while recording the stars. Check the record button before starting. Older Starfield videos contain only the original visuals. To include yourself, choose Retake with camera and record a new take.

## Play along

On Home, or in any of the eight templates in Explore, press a coloured key to bring in the band. You can also start with Preview and take over the melody without interrupting the bass. Play with A S D F G H, tap, or glide across the keys. Playing higher on a key gives a stronger attack. Hold one key to hear a short phrase in the rhythm of that song.

Select a chord name to jump to it. Lock repeats that chord until released. Loop starts the accompaniment on its own, and Stop or Escape ends the jam. Try Blue Hour for the descending bass or Sunday Coffee for a swung rhythm. The small hand-shape labels still show the basic chords. Play along shows the full harmony including colour tones and inversions.

The keyboard is for live playing. Recording remains available in the performance view for gestures and chord pads. Progressions entered under Create retain their original user-defined notes.

## Original project

[Open Gesture Music Lab](https://alanesnape.github.io/gesture-music-lab/) · [Development source](https://github.com/alanesnape/gesture-music-lab/tree/dev/phase-3-personalization) · [Project roadmap](https://github.com/alanesnape/gesture-music-lab/blob/dev/phase-3-personalization/docs/ROADMAP.md)

Play one of eight original arrangements, change the key and sound, and record with a camera, Starfield, or audio only. Try **My Studio → Music Profile** and listen to two versions side by side. You can use the chord pads without camera access.

Guest recordings stay in the current browser. Export a copy before clearing site data. Email access is limited to project team members during testing. Open the latest sign-in link in the same browser on the same device. Cloud transfers require **Sync Now**. Public posts, chat and online AI arrangement are not enabled.

This branch contains the static GitHub Pages release. See the [release procedure](https://github.com/alanesnape/gesture-music-lab/blob/dev/phase-3-personalization/docs/PAGES.md) for checks and rollback.

Adapted by Fanqi Zhu from [Gesture Synth by Eric Wei](https://github.com/ericwei97-cloud/gesture-synth). The [license](LICENSE) covers personal, educational and non-commercial use with attribution. Commercial use requires the original author's permission. [Lucide icon license](assets/lab/LUCIDE-LICENSE.txt).
