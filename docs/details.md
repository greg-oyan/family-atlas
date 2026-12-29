# Family Atlas

A tree-first family history app for the Johnson, Hood, Oyan and Dittmer families. The home screen is an interactive pedigree, with connected person cards. Select a person to explore their life, relatives, document images, sources and personal research notes.

## Run it

Requires Node.js 20 or newer. There are no third-party runtime dependencies and no install step.

```sh
npm start
```

Open **http://127.0.0.1:5178**. The server listens only on your computer. On Windows, you can also double-click `Start-Family-Atlas.cmd`.

```sh
npm test
npm run build
```

The build produces a static `dist/` directory. Preview the build with `node scripts/serve.mjs --dist`. The source checkout contains research data not intended for the Pages build. This app does not provide server-side sign-in or access control.

## Explore

- **Tree:** drag the background to pan; use +/− to zoom; Ctrl/Command + scroll zooms around the pointer. Ordinary scrolling pans. Fit restores the current branch to the canvas. Arrow keys pan when the canvas is focused.
- **Branches:** jump to Johnson/Kranz, Hood/Duncan, Oyan/Card, Dittmer/Rick, Johnson/Cano, or Card/DeWolf/Brewster. Change the generation selector to reveal earlier ancestors.
- **Views:** *Tree* is the expandable pedigree; *Fan* shows every ancestor slot at once, with grey gaps for people not yet found and a completeness count per generation; *Timeline* lays out everyone with a known year from the 1500s to today. Clicking a person in any view opens their profile.
- **Keyboard:** with a person selected in the tree, ↑ moves to a parent, ↓ back toward you, ← → to the other parent.
- **GEDCOM:** the header button downloads the tree for other genealogy software; evidence labels travel as notes.
- **Rows and couples:** row names (Parents, 3× great-grandparents…) always count from Greg, including in branch views. A double line joins each couple; the tree holds direct ancestors only, so nobody in a row is a sibling.
- **People:** click a card or search all 183 entries by name, place or note text. Ctrl/Command + K opens search. Selecting a person highlights their line of descent down to you and dims the rest of the tree.
- **Profile:** Overview, Documents, Sources and Notes. Relatives in the profile are clickable. Historical document images open in a large viewer with attribution and an original-source link.
- **Research:** record requests, limitations and unresolved family links. Solid versus dashed connectors distinguish stronger relationships from provisional ones; a known historical person can still be incorrectly linked as an ancestor.
- **Add documents:** JPEG, PNG, WebP and PDF attachments up to 20 MB are saved in IndexedDB on this browser/device. Notes use localStorage. They are not synced to GitHub or another device. Clearing browser data removes these additions.
- **Export:** downloads the research dataset plus personal notes. User-added attachment bytes must be saved separately by opening each attachment. The exported JSON is a backup, not an upload or an import workflow.

## Research and source data

- `data/family.json`: canonical 183-person research dataset, relationships, sources and next-record tasks.
- `data/RESEARCH.md` — full research register and provenance.
- `data/documents.json` — document associations, captions and original-source IDs.
- `public/documents/` — historical document images, where available.
- `src/model.js` — validation, pedigree layout, evidence classification and relationship helpers.
- `src/app.js` — canvas interactions, profile panels, viewer, search, export.
- `src/storage.js` — browser-local notes and attachment storage.

The application preserves uncertainty from the research. The Duncan cousin lead is unlinked. The Anza chain and older Brewster extension require further original-record verification. The Brewster line is attached as a compiled genealogy; Mayflower descent is not proved because it depends on the unproved Card–DeWolf links. Candidate infant/sibling relationships remain labeled.

To extend the tree, edit the canonical JSON using stable unique person IDs. Add source references and captions for new evidence. `npm test` checks graph integrity, all-root layout, unlinked leads and search behavior; `npm run build` validates document associations/assets.

## Development and privacy

Plain HTML, CSS and browser JavaScript modules; Node’s built-in test runner and HTTP server. No analytics, remote fonts, third-party scripts or account service. External sources open only when selected; linked document previews may load the image host when images are not stored locally. Neither `robots` metadata nor a private GitHub repository protects a separately published static website.

The app is published with GitHub Pages at https://greg-oyan.github.io/family-atlas/ (`.github/workflows/pages.yml` builds `dist/` on every push to `main`). The site and repository are public. The published build retains the names of living profiles, but omits the marked living profiles’ dates, notes, facts and sources. Canonical data and research notes remain in the public repository. Family research, photographs and third-party source images are not offered under an open-source or redistribution license. Preserve the source credits and check rights before publishing externally.

## Stats, map and relationship confidence

- **Stats** and **Map** sit beside Tree, Fan and Timeline. Both read the structured `facts` on each person in `data/family.json` (`places`, `occupations`, `cause`) and the top-level `places` gazetteer. Lifespan averages use exact birth and death years only; estimated dates are left out. A cause of death appears only when a source states it.
- **Relationship confidence** (in each profile) is rule-based. Every parent-child link has one of four grades: named in a record, family testimony or obituary, compiled genealogy, candidate. A person's line is the chain of links back to Greg and is rated by its weakest link: *Documented* (every link is record- or family-backed), *Compiled* (at least one compiled link) or *Includes a candidate link*. The profile shows the count of each grade and names the weakest link. It is not a probability.
- The map outline is Natural Earth 1:110m (public domain), in `src/worldmap.js`.
