---
titre: Free scenes
description: When no template fits, the model writes the scene as code. How it is guided, reviewed and isolated.
---

<img src="/medias/docs/libre.jpg" width="640" height="360" alt="A free scene: an animated interface written as code by the model" />

Fifteen scene types are templates. The sixteenth, `libre` (free), is a blank page: you describe what should be seen and the model writes an animated React component, with a toolbox called [ms-kit](/en/docs/ms-kit/).

## Asking for one

```bash
bun scripts/ms.ts libre films/example 3 "A kanban board with three columns. The card 'Martin quote' slides from To do to Signed." --inserer
```

Without `--inserer` (insert), scene 3 is replaced. In the studio, add a free scene, describe it, then "Write the scene". Allow one to three minutes.

A good description says what moves and gives the exact text. "Something dynamic about productivity" will fail, or worse, succeed.

## The writing loop

1. The model writes the scene's code and its text, separately.
2. The compiler refuses any import or word outside the list.
3. The scene runs in the sandbox and its layout is measured.
4. If the model can read images, it looks at three frames of the scene and notes defects.
5. If the scene is rejected, it starts again with the reason.

It gets four attempts: two with the standard model, two with the strong one. From the third, it may simplify the description, and the log says what it removed. After four failures, a template takes over if the storyboard had planned one.

The scene is checked in the film's format. `--tous-formats` checks it in all four.

## The sandbox

A machine writes this code from a web page you may not control. A page can hide instructions meant for the model. So MotionStudio treats every free scene as hostile code.

- Allowed imports: `react`, `remotion`, `ms-kit`. Nothing else.
- Words refused everywhere, even inside a string: `fetch`, `window`, `document`, `eval`, `process`, `constructor` and their neighbours. The list is in [ms-kit](/en/docs/ms-kit/#what-is-refused).
- A content security policy: `unsafe-eval` is only there to compile, and is removed before the scene runs.
- A rendering browser behind a guard, which refuses any request outside the render's own port.
- Sixty seconds per frame at most, so an infinite loop gets killed.
- In the studio, the preview lives in an isolated frame.

If one of these protections can't be set up, the scene doesn't run. Vulnerabilities are reported privately, and the address is in [Contributing](/en/docs/contributing/#report-a-vulnerability).

## Reusing a scene

A scene that works can join your library. Its text becomes slots to fill, and another film's storyboard can use it without writing a line of code.

```bash
bun scripts/ms.ts bibliotheque ajouter films/example 3 --nom kanban
bun scripts/ms.ts bibliotheque valider kanban
```

`ajouter` adds, `valider` approves. Approval is yours to give. Until then, the model doesn't see the scene.

## Writing one yourself

The code is an ordinary file in `libres/`. Edit it and the studio preview follows. The sandbox rules apply to you too.
