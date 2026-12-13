# Gesture Music Lab

**Fanqi Zhu · An adaptation of Eric Wei’s Gesture Synth**

Choose a root with one hand and voice its chord with the other. The camera tracks both hands while a browser synthesizer turns the selected pitches into sound. Five timbres range from a slow cello-like swell to a decaying nylon-string pluck. A gesture can also play a four-chord phrase.

[Play the instrument](https://alanesnape.github.io/gesture-music-lab/) · [Illustrated play guide](https://alanesnape.github.io/gesture-music-lab/#guide)

## First chord

Select **Preview chord** beneath the stage for a 1.5-second audition in the current key and timbre. Open the [first chord guide](https://alanesnape.github.io/gesture-music-lab/#lesson) to try the preview, connect your camera, and play with your index fingers. You can skip a step or close the guide while playing.

1. Select **Enable camera**, allow access, then choose **Enable audio**. Keep the device volume low to start. Both visual modes use the camera.
2. Choose **C** and **Warm Synth**. Hold up your left index finger to select C. Keep your palm upright and your thumb folded.
3. Raise your right index finger to sound the chord. Move your right wrist higher for more volume or tilt it to sweep the filter.
4. Try **Nylon Guitar**. To hear C → G → Am → F, briefly hold the right index and little fingers up together, with the middle and ring fingers folded. Let the phrase finish, then relax the gesture before playing it again.

## Fullscreen performance mode

Select **Fullscreen** in the top-right corner of the instrument. The camera view shows the entire mirrored frame at its original proportions. Starfield uses the full visual area. You can change timbre, key or visual mode, read the current chord, and operate the camera and audio while playing. Press **Esc** or select **Exit Fullscreen** to return. Browsers that restrict native fullscreen expand the instrument inside the browser window.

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

Eric Wei’s **Gesture Synth** established the MediaPipe integration, degree gestures, manual chord voicings, expression controls and Web Audio instrument. The original included Warm, Bright and Retro Synth settings. Fanqi Zhu’s adaptation added the gesture-triggered progression, layered Deep Cello and Nylon Guitar presets and a selectable reactive particle view. The play guide, technical illustrations and updated portfolio interface were developed with AI assistance. [Original source](https://github.com/ericwei97-cloud/gesture-synth) · [Adaptation before the portfolio update](https://github.com/alanesnape/gesture-music-lab/tree/40ef3de)

The original license permits personal, educational and non-commercial use, copying, modification and sharing with attribution. Commercial use requires permission from Eric Wei. [License](LICENSE)

## Run locally

From the repository root, serve the static files with `python3 -m http.server 8000` and open [localhost:8000](http://localhost:8000/). Use HTTPS or localhost for camera access. A first session needs network access for the tracking model and runtime. The public site uses the existing GitHub Pages deployment.
