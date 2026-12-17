# GestureLab product architecture

## Audit and boundaries

The live static build at 3ae1be5 had five destinations. Home replayed the first or most recent song, Explore was a catalogue, Create held a chord draft, Studio mixed recents, recordings and versions, and Messages stored a private note. Several routes duplicated preview entry points. Opening Performance was recorded as playing. The browser owned templates, preferences and an IndexedDB recording library. Email access and explicit private sync were optional.

This branch starts at 46df30c on refactor/independent-gesture-engine. Its extra engine, tests, tools and playground are isolated from the shipped frontend. The local Flow baseline brings back original arranged accompaniment, direct improvisation, hand anticipation, audio-clock holds, dropout smoothing and media review. The earlier dev/phase-3-personalization tree is not the current browser build. There were no open pull requests at audit time.

Keep the live instrument and the new independent engine separate. The experimental recognizer does not yet replace the audio, recording and gesture contracts as a unit. No changes to src/engine, playground, production data or deployment are part of the product work. Preserve the licenses and attribution.

## Sitemap and ownership

- Explore opens For You, Performances and Templates. Details use one sheet. A single browsing player owns preview sound.
- Create opens a local generator, Free Play and Composer. A project owns an independent copy of a song, settings and a lineage ID. Edits never mutate the catalogue.
- My Studio separates Projects, Recordings, Published and Saved. Published describes the absence of a connected service. Profile, preferences, support and private synchronization are utilities.
- Editor, Performance and Review are focused routes. The performance adapter owns the current stage, includes camera-free input and releases resources on exit.
- The route controller owns the view lifetime and return position. Storage is partitioned by identity. Previously saved versions, preferences, local notes and recording chunks remain readable. Sharing uses an allowlist of musical fields.

## Implementation sequence

A. Audit the branches and document routes, features and integration boundaries.
B. Build the responsive shell, navigation, shared components and project persistence.
C. Implement discovery, filtering, performance previews and continuous playback.
D. Implement Create, Composer and contextual remix editing.
E. Focus the live instrument, integrate onboarding and simplify gesture guidance.
F. Separate private review and library functions.
G. Implement validated links and independent remix workflows.
H. Run user journeys, viewports, accessibility and regression checks. Record results and limitations.

The 30-second first sound and three-minute performance are usability targets. Timing synthetic tests does not establish human completion times.

## Implemented module boundaries

| Responsibility | Owning modules and interfaces |
| --- | --- |
| Shell | index.html and app.js initialize a verified identity, select its media store, render one route at a time and release the previous view. router.js handles legacy hashes and history entries. components.js, fluid.js and shell.css provide shared primitives. |
| Discover | discovery.js ranks by saved music preferences, renders the featured interactive piece, restores active projects, filters the catalogue and reuses performances.js for saved local media. File loading is deferred until near the viewport. |
| Playback | mini-player.js coordinates one createPreview instance from preview.js. A selected score and callback stream drive the displayed chord, controls and playhead. The audio clock freezes with Pause. Entering the instrument releases the browsing synth. |
| Create | creation.js uses a provider returning a plain song. generator.js interprets local rules, generated-backing.js supplies compatible accompaniment and arrange.js verifies the hand map. The separate Composer sketch supports undo, redo, loop and transposition. |
| Edit | editor.js owns its working copy, audition, comparisons and history. jam.js provides real-time melody input. workspace.js and projects.js isolate catalogue entries, draft changes, remixes and saved snapshots. |
| Perform | performance.js adapts projects and old recording sessions to mountStage. stage.js owns the instrument lifetime, stageCoach, ghost layer, change cue and beat clock. instrument.js remains the working audio and camera integration. |
| Record | recording.js and capture.js acquire the recording tap and requested tracks. take-store.js stores metadata, chunks and files. takes.js owns review, trim.js creates an edited copy. |
| Personal library | studio.js groups projects, takes and bookmarks. account.js, profile.js and notes.js own account utilities, preferences and private notes. auth.js, cloud.js and sync.js retain the existing explicit private sync path. |
| Share | sharing.js displays a disclosure sheet and guest landing page. share-codec.js converts a strictly checked musical subset to and from a versioned fragment. |

## Records and migration

- A Template has an ID and edition, source, phrases, per-chord beats, base tempo, tone and hand map. An Arrangement combines a song with shift, octave, tone, playback rate, simplification and hand-map optimization. A GestureMapping includes the compiled chord, hand poses, notes, beat length and optional accompaniment. The score is derived, so preview and performance use the same timing.
- A Project owns an independent song snapshot and settings, name, UID, kind, root and optional parent, guidance, theme and save time. A Remix carries the source relationship without writing into its parent. A version mirrors the compatible V1 representation under the same UID. Local V2 detail stays independent of the cloud schema.
- A Performance in discovery refers to either a labelled interactive original or a real local recording. A Recording owns its media ID and status, capture format, dimensions or aspect, duration, creation time and a restorable session. UserProfile combines a verified account or browser guest with the original settings for voice range, instrument, style, hand shapes and speed.
- V1 uses the existing gesture-music-lab.studio.v1 key, partitioned by account when signed in. The app backs up the previous library under .before-v2 before its first ordinary V2 write. The .projects.v2 extension keeps independent project, opened and played collections. A first sounding chord records a play. Simply visiting the stage only records a visit. The two activity lists keep up to 24 snapshots each.
- Browser media stays in the original identity-specific IndexedDB stores. The same V1 sync validator is used for server interaction. New local project data, richer timing and guidance, favorites and the note do not require database changes. The old chord session key and its .sketch.v1 extension remain readable. Local data is scoped to the browser profile and origin.
- Share V1 accepts up to 6,144 base64url characters. Strict canonical decoding checks the template edition, chords, hand map, beats, tempo, accompaniment, difficulty, sound and supported settings. Original attribution is resolved from the catalogue. Free text, private identity, file paths, recordings and device data are excluded. A share code is sufficient to rebuild the score without authentication.

## Integration boundaries

The experimental recognizer remains under src/engine. Its event model does not yet own the shipped instrument's audio, timing and capture behavior. The stage adapter is the point for a future parity-tested migration. The old instrument exposes additional sensitivity, wrist calibration and filter controls for this UI. This change leaves the independent engine, playground, engine tests and model tools intact.

Root and parent IDs allow future remix relationships. Future shared performance IDs, duet sources, challenges, follows and moderated comments require a reviewed service, authorization checks and visibility rules before they appear in the UI. No social records are fabricated. A future remote generation provider can implement the same structured return contract behind a server boundary.

## Parallel development check

The gesture branch advanced from the audited 46df30c baseline to 26737a6 during implementation. Commits c16e685 and 26737a6 add an independent Web Audio instrument, mappings, a visual stage, ghost guidance, recording and playgrounds. They stay on their own branch. The frontend still runs the existing instrument through performance.js. A future switch must verify stored projects, timing, hand shapes, timbre, capture and accessibility against the product workflows. The recognizer-only description above applies to the starting baseline.
