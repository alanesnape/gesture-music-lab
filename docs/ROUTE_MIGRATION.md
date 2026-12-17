# Browser routes

All entry points are hash URLs. A static host needs no redirects. The landing route is Explore.

| Previous location | Destination | Intent |
|---|---|---|
| Empty, #home, #content | #explore | Featured music and recent work |
| #explore | #explore | For You |
| Catalogue and search | #explore/templates | Search and filters |
| Performances | #explore/performances | Original demos and available local performances |
| #create | #create | Local arrangement generator |
| #free | #create/free | Instant camera-free or gesture playing |
| Chord sketch | #create/composer | Continue entering a progression |
| #edit/id | #edit/id | Open a separate editable arrangement |
| #rhythm/id or #perform/id | #perform/id | One performance workspace |
| #take/id | #take/id | Private review |
| #studio | #studio | Projects |
| Media, publications, bookmarks | #studio/recordings, #studio/published, #studio/saved | Personal library |
| #messages | #studio | Keep legacy notes private, no public inbox |
| #profile and #cloud | Same | Music preferences and private sync |
| Arrangement links | #share/payload | Versioned musical information only |

Back returns to the prior browsing position. A direct link has a safe fallback even without browser history. No server writes are required to navigate.

## Link details

The creation entry uses the English label Generate because the current provider is local. A public profile and inbox have no backing services. The former message draft is available from My Studio → Projects → Private notes.

Open a template directly with #perform/blue-hour. The editor gives immutable template or version data its own draft identity. Recent project IDs and recording IDs belong to the current browser and account. To move an arrangement between browsers, use Share arrangement. For a guest preview saved as a local file, use Copy Code and Open shared arrangement. A localhost link needs the same running preview server.

Hash paths keep deep linking compatible with static GitHub Pages hosting. The route implementation accepts only the known destinations and bounded IDs. Validation of the musical fragment happens before a shared project can be played. No release or server redirect is required for this preview branch.
