# GestureLab design system

The visual anchor is the original red music mark, the cover art and the hand positions drawn by the instrument. One strong action leads each task. Browsing uses album artwork. Editing keeps the score close to its sound controls. Performance reserves the center of the screen for the current gesture.

## Tokens and layout

| Area | Decision |
| --- | --- |
| Type | Local system fonts. Display type uses tight tracking. Labels and metadata use normal reading sizes. Use tabular numbers for elapsed time, beats and tempo. |
| Color | Semantic variables in apple.css include --bg, --bg-grouped, --surface, --label, --label-2, --accent-fill, --accent-text and --line. Light and dark palettes resolve before first paint. |
| Spacing | shell.css supplies --unit, --space, --shelf and --gutter. Content is centered and capped at 1360px on large displays. |
| Shape and depth | --curve frames a major artwork area. --art-radius frames a cover. --lift and --sheen distinguish persistent utilities. Section groupings rely on spacing. |
| Typography scale | --caption, --subhead and --headline complement fluid display sizes. Keep metadata subordinate to track names. |
| Layout thresholds | 62rem reduces grid density. 51rem moves global navigation below content. 48rem stacks discovery content. Narrow adjustments below 25rem preserve chord targets. Stage settings and media use their own container constraints. |
| Focus and motion | --focus defines the high-contrast outline. --ease applies to short transitions. Navigation motion follows fluid.js. Reduced motion removes springs and decorative transitions. |
| Persistent controls | --dock, --safe and --player-height reserve space for the mobile navigation, system inset and optional player. The stage and editor take over their own viewport. |

## Components

- **Navigation** uses three real links and aria-current. The secondary links live inside the current section. Route changes move keyboard focus to main. Skip to content bypasses utilities.
- **Music surfaces** share art(), subnav(), select() and empty() from components.js. Discovery cards expose Play This, Preview, Remix and Save. Performance cards distinguish interactive originals from private playable recordings.
- **Preview** has one owner and a compact transport. A continuous progress element stays synchronized with audio time. Volume remains available in the compact layout. Stage entry releases preview audio.
- **Sheets and menus** use a labeled native dialog and a single active content area. Details, contextual actions, share codes and confirmation screens reuse it. The instrument and review own separate local dialogs. Buttons with symbols expose their actions to assistive technology.
- **Feedback** pairs words with color. Ghost pose changes, hold progress, timing and tracking have distinct indicators. The preview button, next hand and recording state do not rely on sound alone.
- **Status and recovery** use live messages, disabled busy states, actionable empty views and explicit errors. Unsupported capabilities stay out of the primary controls. Account features reflect the actual configuration.

## Extension conventions

Add a new creation provider behind the structured song interface. Route generated music through the existing compiler before playback. Any future sequencer, MIDI import, effects or additional track model needs its own validation and playback contract. Keep unimplemented tools out of the interface.

The current accessibility checks cover selected automated rules, keyboard interactions, layout and reduced motion. Manual screen reader and physical device reviews remain necessary.
