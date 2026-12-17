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
