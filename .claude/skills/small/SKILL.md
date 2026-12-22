---
name: small
description: A quick edit such as wording, a color, a label, a typo or one number. Use when the request is one small, clear change.
argument-hint: "[the change]"
---

# Small edit: $ARGUMENTS

1. Make the change, and fix the same mistake anywhere else it appears.
2. Run `node tests/run.mjs` once. If it changes a screen, take one screenshot of it and look. No critic, no
   new tests, no full playthrough unless you touched the engine, rules, data or saves.
3. Raise the version as CLAUDE.md says, commit and open the pull request.
4. Reply in two sentences: what changed, and anything you noticed but left alone.

If it turns out to be bigger than it looked, say so and switch to the `build` skill.
