# Trip Trainer

Offline, installable phrase trainer for talking with locals on trips. Plain HTML/CSS/JS, no build step, no paid services.

- **Content:** `content/<lang>/` (pre-generated JSON). How to add more: [tools/GENERATE.md](tools/GENERATE.md).
- **Validate content:** `python -I tools/build.py nl`
- **Run locally:** `python -m http.server 5174` in this folder, then open http://localhost:5174

Deployment steps (GitHub Pages) come in phase 5.

## Credits
Word frequencies: [FrequencyWords](https://github.com/hermitdave/FrequencyWords) by Hermit Dave (MIT; content CC BY-SA 4.0),
from [OpenSubtitles](https://www.opensubtitles.org) data. The derived `content/*/freq.json` is shared under CC BY-SA 4.0.
