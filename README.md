# Family Atlas

An interactive family tree covering 183 people, with a map, stories, historical documents and the source behind each connection.

**Live link:** https://greg-oyan.github.io/family-atlas/

![An ancestor’s profile and family tree in Family Atlas](docs/screenshot.png)

## What it does

- Explore the tree, fan chart and timeline, then open a profile to see family connections and evidence.
- Follow recorded places on a map and read historical stories with citations.
- View historical documents and keep personal notes and attachments in your browser.
- Download the published research as JSON or the tree as GEDCOM.

## Why it matters

family trees often present guesses as facts. This one shows which links rest on records, which rest on family memory, and which are still unproven.

## Status

The repository and live site are public. The Atlas lists 183 people, including provisional and candidate profiles. The tree, map, stories, document viewer and downloads are available now. Notes and attachments stay on the device where you add them; there is no account, sync or import feature.

## Run it locally

Use Node.js 20 or newer. No dependency installation is needed.

```sh
git clone https://github.com/greg-oyan/family-atlas.git
cd family-atlas
npm test
npm run build
node scripts/serve.mjs --dist
```

Open http://127.0.0.1:5178 to view the published build locally.

## Limits, credits and license

Candidate links are not proof of descent. The public repository contains research files that are not part of the Pages build. Do not treat the application as an access-control boundary.

The map outline is from [Natural Earth](https://www.naturalearthdata.com/) (public domain). Family research, photographs and third-party source images are not offered under an open-source or redistribution license. Keep source credits and check rights before sharing.

[Usage, research and technical details](docs/details.md) · [Portfolio](https://greg-oyan.github.io/)
