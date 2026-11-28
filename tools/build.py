"""Build-time content tool. No network, no paid services.

Usage:  python -I tools/build.py <lang>

1. Builds content/<lang>/freq.json (top-2000 spoken words with counts) from
   tools/data/<lang>/<lang>_50k.txt (FrequencyWords, OpenSubtitles 2018).
2. Validates every generated week file + placement.json (ids, required fields,
   role-play graph links, translation item links, question answers).
3. Fills each item's `freq` (word: its rank; phrase: rank of its rarest word).
4. Reports how many dialogue words are already known at that point (target ≈95%).
"""
import json, re, sys, unicodedata, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
REQ = {"chunk": ["target", "en", "tags", "ex"], "word": ["target", "en", "tags", "ex", "pos"],
       "listen": ["target", "en", "tags", "variants"], "sound": ["target", "en"], "note": ["target", "note"]}
ARTICLES = {"de", "het", "een"}


def norm(s):
    s = unicodedata.normalize("NFD", s.lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    s = re.sub(r"[’‘`]", "'", s)
    s = re.sub(r"[^\w' ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def toks(s):
    return [t for t in norm((s or "").replace("___", " ")).split() if t and not t.isdigit()]


def build_freq(lang, cdir):
    src = ROOT / "tools" / "data" / lang / f"{lang}_50k.txt"
    ranks, counts, total = {}, {}, 0
    with open(src, encoding="utf-8") as f:
        for i, line in enumerate(f, 1):
            p = line.split()
            if len(p) != 2:
                continue
            c = int(p[1]); total += c
            w = norm(p[0])
            if w and w not in ranks:
                ranks[w], counts[w] = i, c
    top = {w: counts[w] for w in ranks if ranks[w] <= 2000}
    out = {"source": "FrequencyWords (Hermit Dave), OpenSubtitles 2018, " + src.name, "licence": "MIT / CC BY-SA 4.0",
           "total": total, "words": top}
    (cdir / "freq.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"freq.json: {len(top)} words, corpus total {total:,}")
    return ranks


def main(lang):
    cdir = ROOT / "content" / lang
    meta = json.loads((cdir / "meta.json").read_text(encoding="utf-8"))
    ranks = build_freq(lang, cdir)
    errs, ids, known_by_week = [], {}, {}
    weeks = []
    for w in meta["weeks"]:
        if not w.get("file"):
            continue
        path = cdir / w["file"]
        data = json.loads(path.read_text(encoding="utf-8"))
        weeks.append((w["w"], path, data))
        for it in data["items"]:
            iid = it.get("id", "?")
            if iid in ids:
                errs.append(f"duplicate id {iid}")
            ids[iid] = it
            for f in REQ.get(it.get("kind"), ["?kind"]):
                if f not in it:
                    errs.append(f"{iid}: missing {f}")
            if it.get("kind") in ("chunk", "word", "listen"):
                for f in ("phon", "register", "pos"):
                    if f not in it:
                        errs.append(f"{iid}: missing {f}")
            if "___" in it.get("target", "") and not it.get("slots"):
                errs.append(f"{iid}: blank without slots")
            # frequency rank
            ws = [t for t in toks(it["target"]) if t not in ARTICLES] if it.get("kind") in ("chunk", "word", "listen") else []
            rs = [ranks.get(t) for t in ws]
            if ws:
                it["freq"] = (rs[0] if it["kind"] == "word" and len(ws) == 1 else max(r for r in rs if r) if any(rs) else None)
            unknown = [t for t, r in zip(ws, rs) if r is None]
            if unknown:
                print(f"  note: {iid} words not in 50k list: {unknown}")
        # known vocabulary up to and including this week
        prev = known_by_week.get(w["w"] - 1, set())
        cur = set(prev)
        for it in data["items"]:
            for t in [it.get("target"), it.get("formal"), it.get("informal"), (it.get("ex") or {}).get("t"), *it.get("slots", []), *it.get("variants", []), *it.get("examples", [])]:
                cur.update(toks(t))
        known_by_week[w["w"]] = cur

    for wk, path, data in weeks:
        known = known_by_week[wk]
        for d in data.get("dialogues", []):
            for q in d.get("q", []):
                if not 0 <= q["a"] < len(q["opts"]):
                    errs.append(f"{d['id']}: bad answer index")
            words = [t for ln in d["lines"] for t in toks(ln["t"])]
            miss = sorted({t for t in words if t not in known})
            pct = 100 * sum(t in known for t in words) / max(1, len(words))
            print(f"  dialogue {d['id']}: {pct:.0f}% known" + (f"  new: {miss}" if miss else ""))
        for rp in data.get("roleplays", []):
            nodes = rp["nodes"]
            if rp["start"] not in nodes:
                errs.append(f"{rp['id']}: bad start")
            for nid, n in nodes.items():
                targets = list(n.get("random", [])) + ([n["next"]] if "next" in n else []) + [e["next"] for e in n.get("expect", [])]
                for t in targets:
                    if t not in nodes:
                        errs.append(f"{rp['id']}.{nid}: link to missing node {t}")
                if not n.get("random") and not n.get("local"):
                    errs.append(f"{rp['id']}.{nid}: no local lines")
                if not n.get("random") and not n.get("end") and not n.get("expect") and "next" not in n:
                    errs.append(f"{rp['id']}.{nid}: dead end")
                for e in n.get("expect", []):
                    if not e.get("say"):
                        errs.append(f"{rp['id']}.{nid}: expect without say")
        for t in data.get("translations", []):
            for i in t.get("items", []):
                if i not in ids:
                    errs.append(f"translation '{t['en']}': unknown item {i}")
            if not t.get("nl") or not t.get("keys"):
                errs.append(f"translation '{t['en']}': needs nl + keys")
        path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    pl = cdir / "placement.json"
    if pl.exists():
        for b in json.loads(pl.read_text(encoding="utf-8"))["bands"]:
            for q in b["qs"]:
                if q["type"] == "listen" and not 0 <= q["a"] < len(q["opts"]):
                    errs.append(f"placement w{b['w']}: bad answer index")
                if q["type"] == "say" and not (q.get("nl") and q.get("keys")):
                    errs.append(f"placement w{b['w']}: say needs nl + keys")
    else:
        errs.append("placement.json missing")

    kinds = {}
    for it in ids.values():
        kinds[it["kind"]] = kinds.get(it["kind"], 0) + 1
    print("items:", len(ids), kinds)
    if errs:
        print("\nERRORS:\n  " + "\n  ".join(errs))
        sys.exit(1)
    print("OK")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "nl")
