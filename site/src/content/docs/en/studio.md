---
titre: The studio
description: A tour of the editor, screen by screen, and what differs between the desktop app and the browser version.
---

The studio is the same interface everywhere: in the app, in the browser, or started from source with `bun scripts/ms.ts ui`, at `http://localhost:4317`.

## Home

Your films, one thumbnail each. A new film starts from a website, a brief, an article or a PDF, a brand or one of your templates. The first film guide takes you all the way to the MP4, and you can restart it from the help.

## The editor

The preview takes the centre. "Board" replaces it with one picture per scene, the right view for reading the film in one go. The timeline is at the bottom, with tracks for transitions, voice, subtitles, sound effects and music. Settings are on the right, in five tabs.

| Tab | What you set there |
| --- | --- |
| Scene | Text, transition, background, sound effects, voice-over sentence, change requests |
| Style | Colours, logo, flat or 3D devices, visual directions, strong backgrounds |
| Audio | Voice, subtitles, sound effects |
| Media | Images, videos, talking-head take, reference film |
| Export | Quality, music, render, four formats, single scene, launch pack, versions |

At the top: the format, the state of the layout and what the film has cost. Click the cost to see the cap and change it.

## Live layout

The "Layout checked" pill updates as you edit the film. It counts defects, and the timeline marks the scene at fault. See [Checks](/en/docs/checks/).

## App and browser: the differences

| | Desktop app | Web studio |
| --- | --- | --- |
| Study a website | yes | no |
| Claude or ChatGPT subscription | yes | no |
| API key, local model | yes | yes |
| Mac voices | yes, on Mac | no |
| Free voice, subtitles | yes | yes |
| Where films live | a folder on your disk, your choice | browser storage |
| Where keys live | macOS Keychain or Windows DPAPI | encrypted in the browser |

In the web studio, clearing the site's data deletes your films. Export the project as a `.zip` first, from the Export tab.

## Where the app keeps its files

On Mac, `~/Library/Application Support/MotionStudio`. On Windows, `%APPDATA%\MotionStudio`. You can change the films folder in the app's settings, for instance to put it on an external drive.

The interface exists in French and English. The film's language is separate: it follows the site or the brief.
