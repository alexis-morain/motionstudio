---
titre: Why MotionStudio
description: The idea behind it, the principles that settle decisions, and the cases where another tool will serve you better.
---

A small product needs a film for every launch, every big feature, every network. Making one by hand in editing software takes a day. Asking a generative model gives you beautiful pictures of a product that isn't yours.

Alexis Morain, a freelancer, had this problem with his own websites. MotionStudio started in December 2026 as a personal tool and became open source the same month. One person builds and maintains it.

## The idea

A launch film mostly shows things that already exist: your site, your colours, your figures, something a customer said. It is all on your page. What is missing is an order, a rhythm and some staging.

So MotionStudio splits the work. The AI model does what it is good at, choosing and writing. The engine does what a machine is good at, measuring and refusing. You decide whether the film is any good.

The model never draws pixels. It writes a [storyboard](/en/docs/storyboard/), a text file that templates turn into pictures. That is why your logo stays your logo, why a title can be fixed without redoing everything, and why one film comes out in four formats.

## The principles

### A film doesn't lie

Any figure on screen has to be on the page we studied or in your brief. A quote is copied word for word. A proper noun placed on a screenshot has to come from that site. If the model makes something up, the engine rejects the answer and tells it why. Details in [Checks](/en/docs/checks/).

### Checks are code

Politely asking a model to keep text inside the frame isn't enough. Every piece of text is measured in a real browser, at the moment it has to be readable. An instruction can be forgotten. A measurement can't.

### Your machine, your files

A film is a folder: JSON, images, sounds, an MP4. You can copy it, version it, open it in a text editor. If MotionStudio vanishes tomorrow, you keep your films and everything they were made from.

### Your model, your bill

MotionStudio doesn't resell AI. You pay your provider, or nothing with a local model. A [spending cap](/en/docs/data-and-costs/) of $2 per film guards against runaway loops when your key is billed per call.

### Nothing behind a wall

No account, no watermark, no credits, no paid version. A donation helps pay for the time spent and unlocks nothing.

### Say what doesn't work

A film that runs longer than you asked is reported, with the reason. A path nobody has verified is labelled that way in the interface. These docs follow the same rule.

## What you get

The six films in the gallery took between 49 seconds and 1 min 53 of computing each, on an Apple Silicon Mac with warm caches, review time not included. Two were kept as they came out, four were edited. The commands, failed attempts and costs are in [`docs/exemples.md`](https://github.com/alexis-morain/motionstudio/blob/main/docs/exemples.md) (in French).

## When to use something else

- You want realistic footage or characters: use a video generator. MotionStudio can include a generated clip, but that isn't its job.
- You are cutting rushes, an interview or a vlog: use editing software. The talking-head scene handles one short take, not a real edit.
- You want control over every frame: write [Remotion](https://www.remotion.dev) directly. It is the rendering engine MotionStudio uses.
- Your company has more than three people: you need a Remotion licence first. See [Licences](/en/docs/licences/).
- You are on Linux: the command line may work. Nobody has tested it.

## What is still fragile

MotionStudio is tuned for Claude. Other online models go through the same checks but have not been measured. Small local models can write a storyboard and fail most free scenes. The Windows app is unsigned and has not run on a real PC yet. The command line only speaks French.
