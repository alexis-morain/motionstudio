---
titre: Start from a source
description: A website, a brief, an article or a PDF, a brand, a reference film, a talking-head take, a screen recording.
---

Good material makes a good film. This is everything MotionStudio can read. On this page, `ms` is short for `bun scripts/ms.ts`.

## A website

```bash
ms film https://example.com films/example --brief "The angle, the audience, the ending"
```

The study reads the page you give it, not the whole site. If the film is about one feature, give the address of its page rather than the home page. `--exemple <address>` adds a second page to study, such as a piece of your work.

A page that blocks bots, sits behind a login or stays empty until you click will give a poor study. Use a brief and images instead.

## A brief

```bash
ms film --sans-site films/open-day --format 1:1 --duree 15 \
  --brief "Fermette Brewery. Open day on Saturday 13 March, 10 am to 6 pm. Tour of the vats at 11 and 3. Free entry."
```

`--sans-site` means without a website. Put your photos in `images/` and they become scenes. The model picks a look that suits the subject. All the facts come from the brief, so a figure you forgot can't appear in the film.

## An article or a PDF

```bash
ms film --sans-site films/article --article article.txt --brief "The angle to keep"
```

Up to 20,000 characters are read, and the text becomes a source for the checks. PDFs open from the studio, with "An article or a PDF". The file is read on your machine.

## A film template

| `--modele` | Target duration | Format | Specifics |
| --- | --- | --- | --- |
| `lancement` (launch) | 20 to 30 s | 16:9 | |
| `explainer` | 35 to 60 s | 16:9 | voice-over |
| `entreprise` (company) | 25 to 35 s | 16:9 | |
| `social` | 12 to 18 s | 9:16 | hook in the first second |
| `temoignage` (testimonial) | 15 to 25 s | 4:5 | word-for-word quote |
| `annonce` (announcement) | 12 to 20 s | 1:1 | date and place |

`--duree` and `--format` always win. In the studio, "Keep as a template" saves the structure of a film you like: scene order, durations and transitions, with no text or images.

## A brand

Once a site has been studied, keep its look for the next films:

```bash
ms marque enregistrer films/example example
ms marque fait example "120 projects since 2015" --source https://example.com/about
ms film --marque example films/example-2 --brief "The new offer"
```

`marque` is brand, `enregistrer` saves it, `fait` adds a fact. Approved facts count as sources. This is the right way to use a figure that isn't on your page.

## A reference film

```bash
ms reference films/example reference.mp4
```

The engine finds the cuts and durations, your model reads the key frames, and a sheet describes the order of the shots. The next storyboard follows that rhythm. It borrows a structure, not pictures. A link works too if `yt-dlp` is installed. The model has to be able to read images.

## A talking-head take

```bash
ms facecam films/example take.mov --insert captures/desktop.png
```

Silences and hesitations are cut. Keywords appear as you say them, and the screenshot goes full frame when you talk about the screen. The scene goes just before the ending.

## A screen recording

```bash
ms visite https://example.com films/example --secondes 12   # the page scrolls by itself
ms ecran films/example --secondes 15                        # your screen, on Mac
```

The video becomes a `video` scene, inside a browser window. The frame zooms on clicks when they were recorded.

## A generated image or clip

```bash
ms generer films/example 4 image --intention "a carpenter's workshop, morning light"
ms choisir films/example 4 <path of the candidate>
```

Three candidates per request, capped at €0.50 per film. You need a generation service connected. A photo of your real workshop is better.
