---
name: bug-jager
description: Hunt for bugs in the Boekuna app like a picky user and write a report with a screenshot per finding. Use when asked to test the app, do a QA round, find small UI bugs, scheve knoppen, afgesneden tekst, swipe/scroll glitches, or to "dogfood" Boekuna.
---

# Bug-jager (Boekuna)

Explore the Boekuna app the way a picky zzp'er on an iPhone would, find what is wrong, and prove every finding with a
screenshot. Based on the `dogfood` skill from [vercel-labs/agent-browser](https://github.com/vercel-labs/agent-browser)
(Apache-2.0; `references/issue-taxonomy.md` is taken from it), adapted to Boekuna: it drives Playwright, which this repo
already uses, against the real built app with fictional data, so it needs no login, no network and no extra install.

## What runs automatically, and what this skill adds

- `tests/ui-guard-phone-browser.test.mjs` runs in CI on every app PR: automatic UI checks + axe + a pixel comparison
  with the approved iPhone screenshots in `tests/visual-baselines/phone/`. It catches what is measurable.
- `tests/kleurvast-browser.test.mjs` (CI) walks every page with its fold-outs open, every sheet, the menu and the login
  and sign-up screen on phone and desktop, light and dark, and fails on look drift: any colour outside titanium (an old
  green, an amber, a purple), a Boekuna wordmark that is not the real logo with the blue dot, a + that is not exactly in
  the middle of the tab bar (320/390/430 px, also scrolled) and unreadable text (axe contrast). The sweep below runs the
  same checks (`kleur`, `logo`, `plus`). Fix a leftover in `kwinest/app-assets/kleurvast.css` with a token.
- This skill is for what a test cannot know yet: a flow that feels wrong, a label that says the same thing twice, a
  sheet that jumps, a swipe that lands half-way. Do it before a release and after a big look change.

## Workflow

1. **Set up** (repo root). The tests folder holds a tracked symlink `tests/node_modules`; `npm ci` replaces it, so
   restore it with `git checkout tests/node_modules` before you commit.
   ```bash
   npm ci --prefix tests --ignore-scripts
   ln -sfn "$(npm root -g)/playwright" tests/node_modules/playwright   # or: npm install --prefix tests --no-save playwright@1.56.1
   mkdir -p bug-jager-uitvoer && cp .claude/skills/bug-jager/templates/rapport.md bug-jager-uitvoer/rapport.md
   ```
2. **Sweep.** `node .claude/skills/bug-jager/scripts/sweep.mjs bug-jager-uitvoer` opens all 15 pages and 9 sheets on
   phone and desktop, light and dark, runs the automatic checks and saves a picture of each. Add `--webkit` when the
   machine can run WebKit (closest to the iPhone app, which is Safari's engine).
3. **Look at every picture yourself** (Read the PNGs). Automatic checks miss most of what Kwin notices. Look for:
   text that wraps into an odd second line, the same word twice (title and subtitle), icons of different sizes in one
   row, buttons with different heights or corner radius, colours outside the one blue + greys, cards not lined up on the
   same left edge, empty tiles, numbers without `,00`, English words, anything under the tab bar or the round +.
3b. **Tap everything.** `node .claude/skills/bug-jager/scripts/klik-alles.mjs bug-jager-uitvoer --only=phone --scheme=light --no-build`
   taps every button, link, tab, switch, checkbox, select and summary on all 16 pages and in the Nieuw, account and
   search sheets, each on a fresh app, and goes one level deeper into every sheet a tap opens (`--depth=2`). Per tap it
   reports JavaScript errors, dead buttons (nothing changed at all), taps that cannot land (something on top), raw
   NaN/undefined and new UI-audit findings, with a screenshot each. Build once (`node scripts/build-app.mjs`) and run
   the four combinations (phone/desktop x light/dark) as four processes; together about 1,5 hour on 4 cores. Do not
   rebuild `dist/` while it runs (it serves the files from there): verify fixes in a copy of the repo.
3c. **Do the real tasks.** `node .claude/skills/bug-jager/scripts/flows.mjs bug-jager-uitvoer --no-build` (add
   `--scheme=dark --width=320`) makes and sends an invoice, registers a payment, books a cost with btw, removes one,
   adds a trip (heen en terug), a client, a service and a bank line and links it, searches, swipes, scrolls, opens every
   Instellingen page and switches to dark, and checks the result in the data. `ok`/`FOUT` per step plus screenshots.
   A FOUT can be the script (a changed label); look at the screenshot before you call it a bug.
4. **Explore by hand** with a short Playwright script per flow (phone 390x844, `hasTouch:true`, the fixture from
   `tests/lib/app-fixture.mjs`, URL flags `?gevoel=1&handig=1&klopt=1&motion=1&premium=1&vegen=1`, otherwise the app
   layers stay off in test mode). Do real tasks end to end: make and send an invoice, add a cost, scan a receipt, match
   a bank line, change a payment, delete something and undo it. Also: swipe between the tabs (touch events, slowly and
   fast), scroll a long list and switch tab (scroll position), open and close every sheet by dragging it down,
   rotate nothing but try 320 px and 430 px wide, try Dark Mode. Check `pageerror` and console errors after each step.
5. **Write each finding immediately** in `bug-jager-uitvoer/rapport.md`: one `### BUG-NNN` block per finding with
   severity, category, the screen, what is wrong and what you expected, numbered steps, and a screenshot (crop or
   mark the spot). Only report what you reproduced twice. Interactive bugs get a screenshot per step; static ones one.
6. **Wrap up.** Fix the summary counts. Tell Kwin in Dutch, short: how many, the worst 3, and offer to fix them in one
   PR. Copy the report and pictures to `/mnt/project-files/bug-jager/<date>/` when working in a Claude project.

Severity and categories: see `references/issue-taxonomy.md`. Aim for 5-15 well-proven findings, not 50 vague ones.

## Known false alarms (do not report)

- Closed `<details>` content, the page head hidden with `clip-path` on phone (`.r1d-moved`), `.sr-only` titles.
- Contrast on the glass band over the gradient: axe cannot compute a gradient background.
- Date inputs show US format in headless Chromium only; on the iPhone they are Dutch.
- "Testmodus · lokaal" badge: that is the fixture, not the real app.
- Swipe peek copies of the page are `#content.bk-peek` (same id on purpose, inert): select `#content:not(.bk-peek)`.
- "Factuurnummer bestaat al" in a test: the fixture has 2026-0001/0002 but `state.meta.nextInvoice` 1; set it to 3.
  Live numbers come from the server (`reserve_invoice_number`).
- Removing a cost in a closed btw quarter asks first and then has no "Ongedaan maken"; that is on purpose.
- klik-alles "dead" on a field label, a radio that is already chosen or a disabled-looking row: check the picture.

## After fixing bugs: approve the new look

When a fix changes how a screen looks on purpose, the UI guard in CI goes red with `diff-*.png` pictures. Text is
rasterised a little differently on every machine, so pictures made locally never match CI. Approve from CI: push the
fix, wait for the red run, download the artifact `ui-guard` of that run and copy its `chromium/actual-*.png` over
`tests/visual-baselines/phone/*.png` (drop the `actual-` prefix). Look at each new picture before you commit it: the
baseline is what "good" means.
```bash
id=$(gh api repos/kwinstudio/boekuna/actions/runs/<run-id>/artifacts --jq '.artifacts[]|select(.name=="ui-guard")|.id')
gh api repos/kwinstudio/boekuna/actions/artifacts/$id/zip > /tmp/ui-guard.zip && unzip -o -d /tmp/ui-guard /tmp/ui-guard.zip
for f in tests/visual-baselines/phone/*.png; do cp /tmp/ui-guard/chromium/actual-$(basename $f) $f; done
```
New screens: add them to `SCREENS` in the test; the first CI run reports "no approved screenshot yet" and its artifact
holds the picture to approve. Run local checks with `BOEKUNA_RELEASE_PROFILE=full`, like CI.
