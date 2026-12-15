# Gesture Music Lab

**Fanqi Zhu · An adaptation of Eric Wei’s Gesture Synth**

Choose a root with one hand and voice its chord with the other. The camera tracks both hands while a browser synthesizer turns the selected pitches into sound. Five timbres range from a slow cello-like swell to a decaying nylon-string pluck. A gesture can also play a four-chord phrase.

[Play the instrument](https://alanesnape.github.io/gesture-music-lab/) · [Interactive guided lesson](https://alanesnape.github.io/gesture-music-lab/#guide)

## Start playing

Select **Start Playing** for the five-step guide, or choose **Free play** to go straight to the instrument. Opening the guide leaves camera and audio off. **Preview chord** plays a 1.5-second audition using the selected key and timbre, without camera access.

1. Audition the default C chord with Warm Synth.
2. Select **Start camera & audio**, then allow the browser to use the camera. Wait for tracking to load. Both visual modes process camera frames locally.
3. Hold both palms upright. With thumbs tucked, raise just the left index to select C and the right index to sound it.
4. Keep the chord steady and move your right wrist higher for more volume, or tilt it sideways to sweep the filter.
5. Extend only the right index and little finger among the four fingers to play I–V–vi–IV. Let the phrase finish and relax the hand before triggering it again.

The guide supports Previous, Skip, Restart and Close. Revisited steps wait for an explicit Next step so a held gesture can be studied without advancing. Switching modes keeps the live session and its controls. Use **Stop playing** to end a combined session, or operate camera and audio separately. The **Starfield** and **Live camera** controls sit on the stage and keep the same camera stream. The key and expression meter are under **Advanced controls**. The **Gesture reference** beside the stage follows the selected key.

## Gallery index

Open **Index** from the header or the fullscreen stage. The current chapter is marked with an original ink contour. Tab and Shift+Tab move through the five chapters and source link. Escape and Close return focus to the opener. Selecting **Play guide** returns to the guide. The directory shares the existing camera and audio session.

## Generative score

The homepage pairs a two-line Inter Tight title with an original four-voice drawing. The variable Latin font is hosted with the site under the [SIL Open Font License](assets/fonts/Inter-Tight-OFL.txt). In the camera-free study it draws illustrative frequency ratios and labels them as a generative preview. A chord played by the synth replaces the study with the oscillator voices’ pitch ratios and note names. Each timbre has an illustrative line spread. This drawing observes discrete musical state without adding any nodes to the audio graph. It stops animating during live tracking, outside the viewport, in fullscreen, on a hidden page and when reduced motion is requested.

## Read the musical output

The readout beside or below the stage shows the sounding chord, the left-hand root and the right-hand voicing. Expand **Technical readout** for octave-specific oscillator notes, pitch classes and device status. For example, C major in Warm Synth’s root position uses C4, G4, C5 and E5, with pitch classes C, E and G. Deep Cello and Nylon Guitar sound an octave lower. Layer detuning colors a voice without adding another note label. A four-step indicator follows the live progression in the selected key.

## Fullscreen performance mode

Select **Fullscreen** in the top-right corner of the instrument. The camera view shows the entire mirrored frame at its original proportions. Starfield uses the full visual area. The performance deck keeps the sounding chord, progression, timbre and transport controls at hand. Open **Advanced controls** to change key or visual mode. Exiting restores the previous layout and keeps the session running. Press **Esc** or select **Exit Fullscreen** to return. Browsers that restrict native fullscreen expand the instrument inside the browser window.

## Gesture mapping

| Control | Action |
| --- | --- |
| Left hand, 1–5 extended fingers including the thumb | Select scale degrees I–V in the chosen key. |
| Left index + little finger, middle and ring folded | Select degree VI with the thumb tucked, or VII with the thumb extended. Degree VII sounds a semitone below the tonic. |
| Left-hand lateral tilt | Switch the chord between major and minor. |
| Right hand, 1 or 2 raised fingers excluding the thumb | Play a basic chord voicing or first inversion. Use index + middle for the inversion. |
| Right hand, 3 or 4 raised fingers excluding the thumb | With 3, play a major or minor seventh. With 4, play a dominant or diminished seventh, respectively, according to left-hand mode. |
| Right thumb, wrist height and lateral tilt | Lower the manual chord by one octave, control gain and sweep the low-pass filter, respectively. |
| Right index + little finger, middle and ring folded | Start I–V–vi–IV. This pose takes precedence over manual two-finger voicing. |

The root readout can be set with the left hand alone. In manual play, the right hand voices the selected root as a chord. Starfield displays particles and hand contours against a dark background. Live camera overlays the contours on a mirrored video feed.

## Implementation

- [Instrument runtime](assets/instrument.js) manages camera and audio activation, tracking state and rendering. MediaPipe Hand Landmarker processes video frames in the browser, returning landmark coordinates and handedness for up to two hands. The tracking runtime and model download when tracking starts.
- [Musical mapping and synthesis](assets/music.js) converts extended fingers and wrist position into a root, chord voicing and expression controls. A 100 ms hold stabilizes manual chord changes. The right-hand sequence gesture has its own 140 ms latch and advances through four degrees at 900 ms intervals. Web Audio synthesizes each chord tone from oscillators with preset envelopes and filtering.
- [Visuals](assets/visuals.js) draws the live camera or Starfield, then the tracked hand contours. Chord hue and wrist-controlled level link the visible response to the musical state.

## Credits and contributions

Eric Wei’s **Gesture Synth** established the MediaPipe integration, degree gestures, manual chord voicings, expression controls and Web Audio instrument. The original included Warm, Bright and Retro Synth settings. Fanqi Zhu’s adaptation added the gesture-triggered progression, layered Deep Cello and Nylon Guitar presets and a selectable reactive particle view. The portfolio interface, creative direction, generative score, guided mode, technical illustrations, playback readouts and test tooling were developed with AI assistance. [Original source](https://github.com/ericwei97-cloud/gesture-synth) · [Adaptation before the portfolio update](https://github.com/alanesnape/gesture-music-lab/tree/40ef3de)

The original license permits personal, educational and non-commercial use, copying, modification and sharing with attribution. Commercial use requires permission from Eric Wei. [License](LICENSE)

## Run locally

From the repository root, serve the static files with `python3 -m http.server 8000` and open [localhost:8000](http://localhost:8000/). Use HTTPS or localhost for camera access. A first session needs network access for the tracking model and runtime. The public site uses the existing GitHub Pages deployment.

## Performance recording

To enable the demo, add the approved performance recording and set the demo section’s `data-video-src` in `index.html` to its relative path or direct media URL. With a source configured, the homepage shows **Watch Demo — No Camera Required** alongside the independent chord audition and a native video player with controls. Playback starts when the visitor presses play. With the source empty, the player stays hidden and the homepage offers a live chord audition.
