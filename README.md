<img src="docs/icon.png" width="64" alt="">

# First Pass

Title and abstract screening for systematic reviews, inside Zotero. For Windows, macOS and Linux, Zotero 8 to 11.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/reading-dark.png">
  <img src="docs/screenshots/reading-light.png" alt="Reading a paper in First Pass. The decision buttons are below the abstract, the reasons why this paper is next are on the right.">
</picture>

Right-click the collection that holds your search results and choose **Screen for a Review…**

## What it does

- **Shows the most likely papers first.** It learns from every include and exclude, on your computer, without an AI account or key.
- **One key per decision.** I include, M maybe, E exclude, 1 to 9 exclude with a reason, D duplicate, L later, U undo.
- **Says why a paper is next**, and marks those words in the text.
- **Read enough?** A published statistical test (Callaghan and Müller-Hansen, 2020) tells you whether what you read supports that 90, 95 or 99% of the relevant papers have been found, or how many more papers without a hit it would take.
- **All papers in one list** to search, sort and correct.
- **Full-text step** with reasons, attached PDFs one key away.
- **Report:** PRISMA 2020 flow diagram (SVG, PNG), all decisions as CSV, a methods paragraph, and subcollections by result.
- **Takes over decisions** made with Zotero Review Assistant (its standard tags).

It never decides for you. Decisions are ordinary Zotero tags such as `Screening: include`, so they sync and stay with your papers when the plugin is gone. Nothing is sent anywhere.

| | |
|---|---|
| ![The list of all papers](docs/screenshots/list-light.png) | ![The report with the flow diagram](docs/screenshots/report-light.png) |

## Install

**Version 1.0.0 is not released yet.** It comes out once the checks on macOS have passed.

Then: download `first-pass-1.0.0.xpi` from the releases page. In Zotero: Tools > Plugins, then drag the file onto that window. In Firefox, right-click the link and choose Save Link As.

## How well does the order work?

Replayed on 24 published reviews from the open SYNERGY dataset, starting only from the review's title. Eight were used to choose the settings, the other 16 were not looked at before.

| 16 untouched reviews | Average | Best | Worst |
|---|---|---|---|
| Read before 95% of the relevant papers were found | 28% | 2% | 87% |
| Read when the 95% test said "enough" | 77% | 49% | nearly 100% |

After the test said "enough", at least 95% of the relevant papers had been found in all 16. It is careful, so with few relevant papers it asks you to read almost everything. Your review may behave like the worst one: use the test, not the average.

## Limits

- One reviewer per tag name. Two people who screen the same papers independently need two names, and there is no comparison of their decisions yet.
- The order of decisions is stored on this computer (`first-pass` in the Zotero data folder). On a second computer the decisions arrive by sync, but the test treats them as "order unknown".
- English stop words and plurals. Other languages work, less precisely. Chinese, Japanese and Korean text is cut into pairs of characters.
- The interface is in English.

## Systems

One file for all systems: it contains no compiled code. It follows the light or dark theme and the text size set in Zotero, uses Cmd instead of Ctrl on a Mac, and its keys work on keyboards that are not English.

| | Checked in |
|---|---|
| Windows 11 | Zotero 8.0.4, 9.0.6, 10.0.10 and 11.0 |
| Windows Server 2025 | Zotero 8.0.4 and 11.0, also with real keys and the system's dialogs |
| Ubuntu 24.04, x86-64 and ARM | Zotero 8.0.4 and 11.0, also with real keys and the system's dialogs |
| macOS, Intel | not finished yet |
| macOS, Apple | not run yet |

The checks run on GitHub's computers with every change: `.github/workflows/check.yml` and `mac.yml`.

## Tested

- 16 tests of the calculations (`node --test test/engine.test.mjs`). The learner gives the same scores as scikit-learn's LinearSVC (difference below 0.0000001), the stopping test the same probabilities as scipy.
- 91 checks in real Zotero, in a separate profile without network: `python tools/zotero-check/run.py <folder with Zotero> <work folder> tour`, then `switch`, `edge` and `slow`. They cover a whole review from setup to report, a slow computer, changes that arrive from elsewhere while you type, a failed save, a damaged file, a read-only group, titles with markup, German and Chinese Zotero, and folders with accents and Chinese characters.
- 5,214 real papers in Zotero 11 on Windows: ready in 2 seconds, 12 ms per decision (median), 20 ms at worst.
- The review replay: `python tools/fetch_synergy.py <folder>`, then `node test/bench.mjs <folder> --stop Hall_2012`.

**Not tested:** a screen reader, a real group library shared by several people, Zotero sync itself, and a whole review by a real reviewer.

## Build

`python tools/build.py` writes `dist/first-pass-1.0.0.xpi` and `updates.json`. There are no dependencies.

## Licence

AGPL-3.0, like Zotero. The reading font is Source Serif 4 by Adobe (SIL Open Font License). First Pass is not made by or connected with Zotero. Made by MaxStudio, maxstudio.plugins@gmail.com.
