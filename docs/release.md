# Release process — v1.0.0

## What ships

- Extension ZIPs (Chrome, Firefox) + the sources ZIP, built with
  `wxt zip` from the tagged commit.
- The Android APK follows from the first real Android build on a
  machine with the SDK (this machine has none) — the release notes
  say so plainly until it lands.
- The landing page deploys on Cloudflare Pages from the same tag.

## Steps

1. Bump the version to 1.0.0 in every package.json and in
   `apps/mobile/app.json`.
2. Write the CHANGELOG entry.
3. Run the full verification: core / extension / mobile tests,
   all tsc clean, WXT builds (Chrome + Firefox), Firefox smoke
   test, `wxt zip`.
4. Tag `v1.0.0` on main.
5. Create the GitHub Release from the tag and upload the ZIPs
   (the APK is added later, once built).
6. Deploy the site (commit 24).
7. External review: send the repo link to ChatGPT, Gemini and
   Claude with the brief in `~/workspace/framekeep/review-brief.md`
   and fix the blockers before calling v1.0 final.

## Rules

- Never tag a commit that has not passed the full verification.
- Never ship an APK or a ZIP that was not built from the tagged
  commit.
- The release notes list the known gaps, not just the features.
