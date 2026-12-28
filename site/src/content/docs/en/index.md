---
titre: MotionStudio documentation
court: Introduction
description: MotionStudio makes short films from a website or a brief. Your AI model writes, the engine checks, your machine renders the MP4.
---

<video controls playsinline preload="none" poster="/medias/exemples/lancement-motionstudio.jpg" src="/medias/exemples/lancement-motionstudio.mp4" aria-label="MotionStudio launch film, 16:9, in French"></video>
<p class="legende">MotionStudio's launch film, made from its own website (in French): 28 seconds long, 1 min 41 of computing, three edits.</p>

You give it a web address. One or two minutes later you have a storyboard: scenes, their text, their timing, in the colours of the site. You fix what is wrong, start the render, and get a video file between 15 seconds and 2 minutes long.

<ol class="chaine">
<li><b>Study</b>Colours, typeface, logo, screenshots, figures on the page.</li>
<li><b>Storyboard</b>Your AI model picks the scenes and writes the text.</li>
<li><b>Checks</b>Sourced figures, exact quotes, text inside the frame.</li>
<li><b>Edits</b>By hand or in one sentence. You have the last word.</li>
<li><b>Render</b>An MP4 computed on your machine, no watermark.</li>
</ol>

The software is free and open source (AGPL-3.0-or-later). It has no user accounts and ships no AI model: you connect yours, whether that is a subscription, an API key or a local model.

## Where to start

- You want a film now: [Your first film](/en/docs/first-film/).
- You want to know if this is for you: [Why MotionStudio](/en/docs/why/). That page also says what it does badly.
- You want to know what happens between the address and the MP4: [How it works](/en/docs/how-it-works/).
- You want to drive it from Claude Code or another assistant: [MCP server](/en/docs/mcp/).
- You want to read or change the code: [Architecture](/en/docs/architecture/), then [Contributing](/en/docs/contributing/).

## Three ways to use it

| | For | AI model | Studies a website |
| --- | --- | --- | --- |
| Desktop app (Mac with Apple Silicon, Windows x64) | Most people | Claude or ChatGPT subscription, API key, local model, MCP | Yes |
| [Web studio](https://studio.motionstudio.morain.fr) | Trying it without installing | API key or local model | No: brief and images |
| Command line and MCP | Automation, scripts | Claude or ChatGPT subscription, API key, local model | Yes |

All three share the same engine and the same film format. A project exported from the studio is still a folder of readable files.

## What these docs assume

Nothing for the app and the web studio. For the command line, you should be able to open a terminal and set an environment variable. To write [free scenes](/en/docs/free-scenes/) by hand, some React.

MotionStudio is a French project. The app, the studio and these docs exist in English. The command line, field names and code comments are in French, and these pages translate them where it matters.
