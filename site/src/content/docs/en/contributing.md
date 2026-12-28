---
titre: Contributing
description: Set up the project, run the tests, propose a change, report a problem or a vulnerability.
---

One person maintains MotionStudio in their spare time. Replies can take a few days, and a precise issue moves faster than a large pull request.

## Without writing code

- Tell us how a model other than Claude does. Nobody has measured it.
- Try the app on a real Windows PC, or the command line on Linux.
- Point out a sentence in these docs that lost you.
- Show a film that went wrong, with its `storyboard.json`. That is how checks are born.

Everything goes through [issues](https://github.com/alexis-morain/motionstudio/issues), in French or English.

## Set up

You need Bun 1.3 or later, `ffmpeg` and `ffprobe`.

```bash
git clone https://github.com/alexis-morain/motionstudio && cd motionstudio
bun install
bun scripts/bruitages.ts
bun scripts/musiques.ts
bun scripts/ms.ts ui
```

## Test

```bash
bun test tests/typographie.test.ts    # one file, a few seconds
bun scripts/tests.ts --liste          # list the slices
bun scripts/tests.ts --de 1 --a 5     # a few slices
bun run test                          # everything, over 10 minutes
```

Don't run `bun test tests`: renders step on each other in a single process.

## Propose a change

For more than a few lines, open an issue first. Then:

- a test that fails without your change and passes with it;
- no added dependency without a written reason;
- a new or changed template passes `ms lint` in all four formats;
- interface text exists in French and English.

Code, comments and commit messages are in French. If you don't speak it, write in English. That is no reason to turn a contribution down.

Your contribution is published under the project's licence, with its permissions for Remotion and the Claude Agent SDK. See [Licences](/en/docs/licences/).

## What will be refused

- A check made optional because one model can't pass it.
- A sandbox rule relaxed for one scene.
- A feature reserved for people who pay, a mandatory account, a tracker.

## Improve the docs

Each page is a Markdown file, in `site/src/content/docs/fr/` and `site/src/content/docs/en/`. The link at the bottom of the page takes you there. If you only change one language, say so and the other will be brought in line.

## Report a vulnerability

The sandbox, downloads and API keys are the sensitive places. Write to alexis@morain.fr, not in a public issue.
