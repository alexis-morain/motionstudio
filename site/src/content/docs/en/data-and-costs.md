---
titre: Data and costs
description: What leaves your machine, who receives it, and what a film costs depending on the model you connected.
---

## What leaves your machine

| Recipient | What it receives | When |
| --- | --- | --- |
| Your model provider | The text and images the model reads: studied page, brief, screenshots | On every write or edit |
| The studied website | An ordinary visit, from your address | During the study |
| Remotion | Your IP address and a domain name | On every in-page render (app and web studio) |
| Google Fonts | Your IP address and a typeface name | If the look needs one |
| ElevenLabs | The voice-over text | If you added your key |

Model calls leave directly from your machine. No MotionStudio server sees them. With Ollama or LM Studio, they never leave the computer.

The software has no accounts and no analytics. The [privacy page](/en/privacy/) has the full version, including key storage and web studio hosting.

## What a film costs

MotionStudio charges nothing. You pay for your model. These are the six films in the gallery, made with a Claude subscription, and what they would have cost at the public API price:

| Film | Model calls | API equivalent |
| --- | --- | --- |
| 18 s social post, no edits | 1 | $0.17 |
| 50 s explainer with voice, no edits | 1 | $0.20 |
| Company film, one edit | 2 | $0.28 |
| Launch film, two edits by the model and one by hand | 3 | $0.38 |
| Testimonial, one free scene | 4 | $0.58 |
| Announcement, one free scene, one rejected storyboard | 5 | $0.74 |

A free scene costs more than the rest of the storyboard. Rendering, the free voice and subtitles only cost electricity.

## The caps

| Spending | Cap per film | Change it with |
| --- | --- | --- |
| Pay-per-call model | $2 | `MS_PLAFOND_FILM`, `plafondModele` in `projet.json`, the studio header, the Settings page |
| Generated images and clips | €0.50 | the Settings page |
| Generated music | $0.25 | the Settings page |

The model cap is checked before every call: a call that could exceed it isn't made. `0` removes a cap.

> The cap has two holes. If the model's price is unknown, it only counts what the provider reports, which may be nothing. And if `ANTHROPIC_API_KEY` is set, Claude Code uses it out of the cap's sight. A spending limit at your provider covers both.

Every call is itemised in `couts.json`, in the film folder.
