#!/usr/bin/env python3
"""Garde src/i18n/fr.json et en.json alignés.

  i18n-sync.py add FICHIER.json   fusionne {"clé": ["français", "english"]} dans les deux catalogues
  i18n-sync.py check              liste les clés t("…") utilisées mais absentes, les clés d'un seul côté et les clés mortes
"""
import json, os, re, sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), ".."))
CAT = {lang: os.path.join(ROOT, "src", "i18n", f"{lang}.json") for lang in ("fr", "en")}


def load(lang):
    try:
        with open(CAT[lang], encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


def save(lang, data):
    with open(CAT[lang], "w", encoding="utf-8") as f:
        json.dump(dict(sorted(data.items())), f, ensure_ascii=False, indent=2)
        f.write("\n")


def used_keys():
    keys = {}
    pat = re.compile(r"""\b(?:t|tr)\(\s*["'`]([a-z0-9_]+(?:\.[a-z0-9_]+)+)["'`]""")
    ref = re.compile(r"""["'`]((?:[a-z0-9_]+)(?:\.[a-z0-9_]+){1,5})["'`]""")
    for base, _, files in os.walk(os.path.join(ROOT, "src")):
        for name in files:
            if not name.endswith((".ts", ".tsx")):
                continue
            path = os.path.join(base, name)
            text = open(path, encoding="utf-8").read()
            for m in pat.finditer(text):
                keys.setdefault(m.group(1), path)
            # clés passées par des tables (labelKey: "x.y.z", nav, statuts…)
            for m in re.finditer(r"""(?:Key|key|labelKey|titleKey|textKey)\s*[:=]\s*["'`]([a-z0-9_]+(?:\.[a-z0-9_]+)+)["'`]""", text):
                keys.setdefault(m.group(1), path)
    return keys


if len(sys.argv) >= 3 and sys.argv[1] == "add":
    fr, en = load("fr"), load("en")
    for key, (f, e) in json.load(open(sys.argv[2], encoding="utf-8")).items():
        fr[key], en[key] = f, e
    save("fr", fr), save("en", en)
    print(f"{len(fr)} clés")
elif sys.argv[1:] == ["check"]:
    fr, en = load("fr"), load("en")
    used = used_keys()
    missing = sorted(k for k in used if k not in fr or k not in en)
    one_sided = sorted(set(fr) ^ set(en))
    dead = sorted(k for k in fr if k not in used and not k.startswith(("sso.error", "status.", "ui.", "theme_toggle")))
    print("manquantes:", *missing, sep="\n  ") if missing else print("manquantes: aucune")
    print("d'un seul côté:", *one_sided, sep="\n  ") if one_sided else print("d'un seul côté: aucune")
    print(f"clés non référencées littéralement: {len(dead)}")
    sys.exit(1 if missing or one_sided else 0)
else:
    sys.exit(__doc__)
