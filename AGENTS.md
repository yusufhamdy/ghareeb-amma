# AGENTS.md: Ghareeb Al-Quran

Start here. The full guide is [`docs/PROJECT-HANDBOOK.md`](docs/PROJECT-HANDBOOK.md): architecture, data model, admin,
rules, CI/CD, backups, tests, runbooks and the decision log. Read the sections you need before changing anything.

`ghareeb-handoff/AGENTS.md` is the original rebuild brief from October 2026. Its content and design rules still
describe the site's intent, but its notes on the stack and workflow are out of date. Where they differ, this file and
the handbook describe what is deployed now.

## The project in five lines

- An Arabic (RTL) static site at https://ghareebalquran.com explaining rare Quranic words. Firebase project
  `ghareebalquran-d9ae5`, free plan, no Cloud Functions.
- Visitors read only the published `public/words.json` and `public/challenge.json`. No public page loads Firebase.
- One owner, and any admins the owner adds, edit in `/admin/`, which writes to Firestore with version history. Edits
  go live automatically (owner decision D-6): `.github/workflows/publish.yml` runs every 15 minutes, checks everything,
  commits "Publish: Firestore rev N" to `main` and deploys it through Release. Removals of more than 7 words, or by an
  import or a restore, wait in a PR the owner reviews and merges (handbook 4.2 and runbook 10.4). A delete in the
  admin removes the word from the challenge in the same save; a delete that would leave a challenge day with no words
  is blocked, and the build refuses an empty day.
- Firestore rules allow admins only (`firestore.rules`). Release (`.github/workflows/release.yml`) deploys Hosting
  when `main` changes, and when Publish calls it after an automatic publish.
- Daily encrypted backups go to a private repository (`.github/workflows/backup.yml`, `BACKUP-RESTORE.md`).
  `.github/workflows/keepalive.yml` re-enables Publish and Backup monthly, so GitHub's 60-day inactivity rule can't
  turn them off.

## Hard rules

1. Never change Quran text, meanings, tafsir, sources, headwords or the word list.
2. Nothing goes to `main` or production without the owner's explicit approval for that step. That covers merges,
   Hosting deploys, rules deploys, Firestore writes, IAM changes, and secrets or variables. The one standing approval:
   the scheduled Publish workflow publishes admin saves by itself, within the limits in handbook 4.2 (saving or
   confirming a delete in `/admin/` is the owner's approval). It never covers anything an agent does, including
   starting Publish (by hand or with `allow_removals`), merging a publish PR or changing those limits.
3. Use the preview channel only for testing, and never test writes there: it uses the **production** Firestore.
4. No attribution lines (such as `Co-Authored-By` or "Generated with") in commits or PRs.
5. Never print or commit secrets, keys or tokens. Secrets live only in GitHub secrets or on the owner's machine.
   Name them, never show their values.
6. Never print document content (Quran text, meanings, private notes) to a terminal, log or report.
7. Never commit or deploy `data/challenge-notes-private.json`. Its content must never reach any public file or
   document.
8. Screenshots: headless Playwright page screenshots only. Never capture real screen or desktop windows.
9. Don't stop mid-step during a release step. When blocked, report and wait.
10. Refer to people by role (owner, admin), not by name or e-mail address.
11. Drawings, permanent religious rule: Never depict or symbolise Allah, any prophet (including the Prophet (peace be upon him), not even as a
    light), the Companions, angels, Satan or the unseen (Paradise, Hell, sijjin, illiyyun...). No shape that reads as a
    cross. Such words use the watch-the-video card.
12. Reciters, permanent rule: Never add السديس, العفاسي or العجمي. A reciter is shown only when every needed ayah exists
    and has been checked (`shamsan` stays hidden until then). An ayah the reciter joins to its neighbour is never cut: its
    file holds the whole passage, from pause to pause (`JOINED` in `public/player.js`). Recitations are served from this site only, never
    hot-linked.

13. English version (`/en/`): ayat and headwords stay in Arabic. Its texts are in `shared/english.js`; an English meaning
    goes live only after the owner approves it (handbook 3.1a and 10.11).
14. Interface, permanent rules: every visual change follows handbook 3.1b. In short: a box inside a card has the same gap on
    every side and its radius is the card's radius minus the gap (tokens `--nr`, `--ng`, `--np`); things that look alike
    move and react alike; touch targets are at least 44 px; nothing jumps; contrast is WCAG AA.

## Challenge video links command

`node scripts/reel-links.mjs --day N` adds day N's video links (Instagram, TikTok, YouTube Shorts) from the owner's
profiles. It may touch only day N's **empty** link fields (`reelIg`, `reelTt`, `reelYt`) in Firestore
`public/challenge` (never a link that is already set, and nothing else), then starts one Publish run on `main`. The
owner running it is the owner's approval for that write and that Publish run. It is the owner's command: an agent never
runs it against production (tests use the emulator). Handbook 10.10.

## Before you open a PR

```
npm ci
npx playwright install chromium
npm test                          # about 11 minutes; needs Java 21 for the emulator suites
npm run rules:test
node scripts/csp-update.mjs --check
node scripts/ci/checks.mjs
```

- If you changed any inline `<script>` under `public/`, run `npm run csp:update` and commit `firebase.json`.
- Browser checks against the live site or the preview load `scripts/ci/no-analytics.cjs`
  (`node --require ./scripts/ci/no-analytics.cjs ...`), so they never count as visits in Cloudflare Web Analytics.
  `npm test` and CI load it already.
- A test that measures time or main-thread work (CPU throttling, long tasks, TBT, "within N ms") is declared with
  `timingTest()` from `scripts/ci/timing.cjs` (tag `[timing]`); `test/timing-tag.test.js` enforces it. Publish skips
  that category only for code CI already passed (handbook 7).
- A browser test waits for the change it checks before reading it: the first render (`appReady`), a CSS transition
  (`transitionsDone`), late fonts (`layoutStable`) from `scripts/ci/settle.cjs`, or `waitForURL` for a new tab.
  `test/race-guard.test.js` enforces the common cases (handbook 9).
- If you changed files the service worker caches, bump `CACHE_NAME` in `public/sw.js` and the version asserted in
  `test/public-isolation.test.js`.
- CI (`.github/workflows/ci.yml`) runs on every PR. Only the owner approves a merge to `main`.

## Where things are

| Need | Look at |
|---|---|
| How data flows, the service worker, the CSP | Handbook section 3 |
| Firestore documents and fields | Handbook section 4 |
| Admin save, conflicts, history | Handbook section 5, `public/admin/` |
| Rules in plain words | Handbook section 6 |
| Workflows, Workload Identity, service accounts | Handbook section 7 |
| Backups and disaster recovery | Handbook section 8, `BACKUP-RESTORE.md` |
| Tests and manual checks | Handbook section 9, `scripts/checks/README.md` |
| Step-by-step commands | Handbook section 10 |
| Open issues | Handbook section 13 |
