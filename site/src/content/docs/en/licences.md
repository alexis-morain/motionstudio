---
titre: Licences
description: What the AGPL lets you do, why Remotion changes things for a company, and the credits to include in your videos.
---

## Your films

They are yours. MotionStudio claims nothing on what you make and adds no watermark. Two things require a credit: the tracks in the music catalogue and the free French voice, all under CC BY 4.0. The exact wording is in each film's `CREDITS.txt`.

## MotionStudio

The code is under [AGPL-3.0-or-later](https://github.com/alexis-morain/motionstudio/blob/main/LICENSE). You can use it, including for a client, modify it and redistribute it. If you distribute a modified version, or offer it to others over a network, you have to give them access to its source code under the same licence.

## Remotion is not open source

Rendering goes through [Remotion](https://www.remotion.dev), whose licence has its own terms:

| You are | Remotion |
| --- | --- |
| An individual | free |
| A non-profit | free |
| A company of up to three people | free |
| A larger company | paid licence, to get from Remotion before use |

Check the [current terms](https://www.remotion.dev/license): they can change without this page knowing.

This is the project's biggest departure from open source, and a deliberate one. There is no open source equivalent as complete for rendering React components to video.

## Claude Agent SDK and Claude Code

The "Claude subscription" path uses two proprietary programs from Anthropic, under [its terms](https://code.claude.com/docs/en/legal-and-compliance). MotionStudio works without them, with an API key, a local model or an MCP assistant.

## Why an extra permission

The AGPL normally forbids distributing a program linked to proprietary components. The [`NOTICE.md`](https://github.com/alexis-morain/motionstudio/blob/main/NOTICE.md) file adds a permission, allowed by section 7 of the licence, for Remotion and the Claude Agent SDK. It gives you no rights to those two products.

## Everything else

| Item | Licence |
| --- | --- |
| French voice `fr_FR-siwis-medium` | CC BY 4.0, credit required |
| English voice `en_US-john-medium` | public domain |
| Piper | MIT |
| espeak-ng, in Piper's phonemiser | GPL-3.0 or later |
| Music by Kevin MacLeod | CC BY 4.0, credit required |

The full list is in [`LICENCES-TIERCES.md`](https://github.com/alexis-morain/motionstudio/blob/main/LICENCES-TIERCES.md).

MotionStudio is an independent project with no ties to Anthropic, OpenAI or Remotion.
