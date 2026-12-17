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
