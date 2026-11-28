# Content generation recipe (for Claude Code)

The app never calls an AI at runtime. All content is pre-generated JSON, written by Claude Code from your subscription.

## Command

Say to Claude Code, in this folder:

```
generate <lang>, <12-week | 3-week sprint | trip on YYYY-MM-DD>, [variant <code>]
generate nl week 2          ← next batch for an existing language
```

## What Claude does

1. **Frequency list:** downloads *only* `<lang>_50k.txt` from
   `github.com/hermitdave/FrequencyWords/content/2018/<lang>/` into `tools/data/<lang>/`. It asks you first.
2. **Language scaffold:** creates `content/<lang>/meta.json` (copy `nl/meta.json`: names, variants, scenarios, the 12 week titles with `file: null`).
   It also writes `placement.json` (12 bands × 5 questions) and adds the language to `content/languages.json`.
3. **One batch = one template week:** writes `content/<lang>/weekNN.json` with:
   - **Items** (about 50–65): phrases first, then survival listening (`kind: "listen"` with `variants`), then words.
     Every item has `target, en, phon, pos, tags, ex{t,en}, register`, and `slots` for frames.
     Also `formal`/`informal` alternatives, `note`, `cognate` (Dutch: German + English), and `sprint: true` for sprint-plan items.
     Sounds and grammar go in as `kind: "sound" | "note"` with `srs: false`.
   - **Dialogues** (about 6): ~95% known words, with 3–4 multiple-choice questions (option 0 correct; the app shuffles).
   - **Role-plays** (about 4): branching node graphs, 2–3 natural variants per local line, `random` branches, `keys` for matching.
   - **Translations** (about 25): `en`, accepted `nl[]`, `keys`, and linked `items`.
4. **Update meta:** sets that week's `file` in `meta.json`.
5. **Validate:** runs `python -I tools/build.py <lang>`. This builds `freq.json`, fills `freq` ranks, checks the role-play graphs,
   ids and links, and reports how much of each dialogue is known vocabulary. Errors get fixed before finishing.
6. **Self-review:** checks accuracy, naturalness and regional variant, and appends doubtful items to `content/<lang>/review.md`.

## Language-specific rules
- **French:** extra listening and pronunciation notes (liaison, silent letters, nasal vowels); more `listen` items.
- **Dutch:** flag cognates with German and English (`cognate`).
- **Spanish / German:** spoken idiom and fast-speech reductions over textbook forms.
- **All:** present tense of top verbs, one spoken past tense, near future, questions, politeness (which form to use with locals), articles/gender only as needed. No school-topic padding.

## Cost
£0. Each weekly batch uses roughly 35–50k output tokens of your Claude Code allowance.
