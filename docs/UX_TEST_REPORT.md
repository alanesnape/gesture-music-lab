# UX regression report

Tested on 17 December 2026 against the local branch with Chrome 159.0.8154.59, Playwright 1.62.1 and Node 24.24.0. The test profiles used isolated browser storage. The live website, team account, production storage and database were outside these tests.

## Acceptance journeys

| Journey | Observed result |
| --- | --- |
| 1. First visit | Passed. The landing preview sounded. Play This released the preview context. The stage responded to sound activation and a first chord. A post-output audio probe detected a signal. |
| 2. Beginner | Passed in simulation. Guided Blue Hour completed six timed holds via keyboard. The resulting video decoded, played and was saved privately. A separate simulated two-hand run also passed all six holds. |
| 3. Returning player | Passed. A fresh tab restored the project, changed to cello and recorded a second take while the saved copy retained its original instrument. |
| 4. Composer | Passed. Pads, text input, undo, redo, loop transport, customization, stage and video download worked. The downloaded MP4 matched the stored media by SHA-256. |
| 5. Local generation | Passed. The brief produced a timed score that could be previewed and played. Variation, instrument choice and tempo were exercised. |
| 6. Remix | Passed. Changes to the working copy and saved version left the template intact. History and comparison were also tested. |
| 7. Camera-free | Passed with simulated permission denial. Touch input produced sound, the audio-only take played and its M4A download matched the stored media by SHA-256. |
| 8. Sharing | Passed. Copy Link opened in a new guest context. The tone, BPM and assisted mode survived. Remix made an independent copy. A malformed link failed safely. |
| 9. Existing data | Passed with fixtures and reopened browser recordings. V1 versions, bookmarks, preferences, sketch, note and attachment remained accessible. The original library was backed up on the first V2 library write. No personal production data was used. |
| 10. Responsive use | Passed. Six viewports covered 114 page and dialog states. Navigation, player, editor, stage, recording settings and review remained operable. |

## Coverage and observations

- 61 Node tests passed with zero failures across engine, arrangement, route and serialization tests. The generation matrix includes all supported moods, genres, difficulty levels and four variations.
- The final mixed-hand run used 567 synthetic frames. Deliberate wrong or short shapes scored three of six. The full run used 562 frames and scored six of six. Both used the actual app decoder and audio clock with synthetic camera input. In the full run, A was prepared at beat 3.305 and sounded at 4.003. These values describe one simulated run. They cannot establish physical camera latency.
- The cue, dropped-hand, audio release, stream release, guide completion and pause/resume checks passed. The mini player's timing was also exercised across a scheduled chord change, switching tracks and entering the stage.
- Additional review checks covered 720 × 1280 portrait Starfield, retry after a storage failure, interrupted-take recovery, trim to a separate copy, rename and deletion of a test copy. Recording tests used generated audio and visuals. No real camera or microphone was activated.
- The six layout profiles were 375 × 812, 390 × 844, 768 × 1024, 1024 × 768, 1440 × 900 and 1920 × 1080. Checks sampled 3,485 named controls, verified keyboard navigation, focus restoration, reduced motion, IDs, ARIA references, scroll width, dock clearance and control placement. No page errors were reported.
- 52 screenshots cover 13 screens in desktop and mobile layouts across light and dark themes. The gallery includes Explore, Player, Templates, Performances, Create, Generated, Composer, Editor, Performance, Settings, Review, Recordings and Studio. Automated axe-core 4.10.3 checks reported no violations for the selected WCAG 2.0 and 2.1 A/AA tags on these states. Manual inspection used the screenshots and contact sheets. This is partial accessibility coverage.
- Fixes during review included stable Explore tab placement, a sharper hand preview, clearing stale toasts on navigation, avoiding collisions between recording identifiers and route validation, keeping long chord sequences scrollable and reducing unused legacy CSS and carousel code.
- Chrome opened the standalone HTML with networking disabled. Preview, remix, stage sound, video capture, review, private save and code import passed. The test installed no new service or production schema.

## Reproduce

Use Node 22 or newer, the repository's locked dependencies and Chrome. Run `npm ci` in a development checkout. Serve this directory with `python3 -m http.server 57952 --bind 127.0.0.1`. In another terminal at the same directory run the following. The browser tests accept a local GML_URL override.

```sh
node --test tests/engine/*.test.mjs tests/ux/*.test.mjs
node tests/ux/journeys.cjs
node tests/ux/legacy.cjs
node tests/ux/sharing.cjs
node tests/ux/layout.cjs
node tests/ux/gesture.cjs
WIDTH=390 node tests/ux/gesture.cjs --perfect
python3 tools/pack-preview.py . ../GestureLab-V2.html
node tests/ux/standalone.cjs ../GestureLab-V2.html
node tests/ux/screens.cjs ../GestureLab-Screens
```

Set AXE_PATH to a local copy of axe.min.js to include the optional rules in screens.cjs. The generated gallery and result logs accompany the preview separately from the static site. Exact file sizes, frame counts and timing samples will vary between runs.

## Remaining validation

No physical camera, microphone, touch hardware, iOS Safari, Android browser, screen reader, real email sign-in, native share sheet or cloud round trip was tested. The new independent engine was preserved and its unit suite passed. Its separate model playground and a live recognizer migration were outside this frontend change. Publishing, public profiles, messaging, engagement counters and online AI have no connected provider in this build.

The five-second comprehension goal and the targets of first sound within 30 seconds and a first performance within three minutes need observed trials with new players. Automated results do not establish those usability outcomes.

## Independent engine compatibility check

During final verification the independent gesture branch advanced to 26737a6. Git computed a conflict-free combined tree with frontend 4ec48e6. A temporary archive of that tree passed all 139 Node tests across tests/engine, tests/music, tests/stage and tests/ux. This count includes the frontend branch's 61 tests. No merge or deployment occurred. The combined-tree check establishes source compatibility at those revisions. It does not validate running the shipping UI on the newer engine.
