#!/usr/bin/env python3
"""
Builds public/ortografia/pt.json: old Portuguese spellings → today's
Brazilian spelling, for the reader's "Ortografia atualizada" option.

Old editions (Machado de Assis in 1899, Eça de Queirós in 1888…) are
written as they were printed: "elle", "póde", "succedeu", "sciencia",
"acção". Each word of a corpus of such books that today's pt-BR
dictionary rejects is tried against the spelling rules of the 1911,
1943, 1971 and 1990 reforms (double consonants, ph/th/y, silent letters,
accents…). It is only replaced by a word the dictionary accepts; when
several fit, the one most used in today's Portuguese wins (wordfreq).
Anything else — names, foreign words, words that are still valid — stays
exactly as printed.

Needs, once:
  apt-get install hunspell hunspell-en-us
  pip install wordfreq
  npm i --no-save dictionary-pt          # pt-BR Hunspell (LGPL-3.0/MPL-2.0)
  # corpus: plain-text Portuguese books, e.g. Project Gutenberg's pt titles
  PT_DICT=node_modules/dictionary-pt/index \
    python3 scripts/build-ortografia.py /path/to/corpus/*.txt
"""

from __future__ import annotations

import collections
import difflib
import json
import os
import re
import subprocess
import sys
import unicodedata

from wordfreq import zipf_frequency

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "ortografia", "pt.json")
PT_DICT = os.environ.get("PT_DICT", "node_modules/dictionary-pt/index")
EN_DICT = os.environ.get("EN_DICT", "/usr/share/hunspell/en_US")

WORD = re.compile(r"(?:[dDnN]['’])?[A-Za-zÀ-ÖØ-öø-ÿ]+")
VOWELS = "aeiou"
ACUTE = dict(zip("aeiou", "áéíóú"))
CIRC = dict(zip("aeo", "âêô"))
STRIP = str.maketrans("áéíóúâêôàü", "aeiouaeoau")

# Still words today, but in these old books nearly always the accented
# noun/adverb — or the pt-PT form of a Brazilian word.
PREFER = {
    "historia": "história", "historias": "histórias",
    "varias": "várias",
    "ultimo": "último", "ultima": "última", "ultimos": "últimos", "ultimas": "últimas",
    "publico": "público", "publicos": "públicos",
    "musica": "música", "musicas": "músicas",
    "numero": "número", "numeros": "números",
    "medico": "médico", "medicos": "médicos",
    "pagina": "página", "paginas": "páginas",
    "maquina": "máquina", "maquinas": "máquinas",
    "negocio": "negócio", "negocios": "negócios",
    "porem": "porém", "ate": "até",
    "facto": "fato", "factos": "fatos",
    "contacto": "contato", "contactos": "contatos",
    "á": "à", "ás": "às",
    "paes": "pais",
    "pateo": "pátio", "pateos": "pátios",
    "thomaz": "tomás",
    "comprimentou": "cumprimentou",
    "comprimentar": "cumprimentar",
    "comprimentei": "cumprimentei",
    "comprimentava": "cumprimentava",
    "comprimentaram": "cumprimentaram",
    "comprimentando": "cumprimentando",
    "tres": "três",
    "ha": "há",
    "cançado": "cansado",
    "cançada": "cansada",
    "cançados": "cansados",
    "cançadas": "cansadas",
    "marquez": "marquês", "marqueza": "marquesa", "marquezes": "marqueses",
}

# Meant as printed (archaic but valid, or too ambiguous to touch).
KEEP = {
    "cousa", "cousas", "dous", "doudo", "doudos", "assi", "so", "le", "les", "des", "di", "jos",
    "gír",
}

RULES = [
    (re.compile(p), r)
    for p, r in [
        (r"ph", "f"),
        (r"th", "t"),
        (r"rh", "r"),
        (r"y", "i"),
        (r"chr", "cr"),
        (r"ch(?=[ei])", "qu"),
        (r"ch(?=[aoulr])", "c"),
        (r"([bcdfglmnpt])\1", r"\1"),
        (r"cç", "ç"),
        (r"ç(?=[aou])", "s"),
        (r"ct", "t"),
        (r"pç", "ç"),
        (r"mpt", "nt"),
        (r"pt", "t"),
        (r"mn", "n"),
        (r"gm", "m"),
        (r"gn", "n"),
        (r"bt", "t"),
        (r"bd", "d"),
        (r"^sc(?=[eiéí])", "c"),
        (r"(?<=[aeiouáéíóúâêô])h", ""),
        (r"^h", ""),
        (r"^ext", "est"),
        (r"x(?=[cpt])", "s"),
        (r"(?<=[aeiou])s(?=[aeiou])", "z"),
        (r"z", "s"),
        (r"(?<=[eé])o$", "u"),
        (r"(?<=[eé])os$", "us"),
        (r"ae$", "ai"),
        (r"aes$", "ais"),
        (r"oe$", "oi"),
        (r"oes$", "ois"),
        (r"(?<=[^aeiou])i$", "e"),
        (r"(?<=[^aeiou])is$", "es"),
        (r"ãi$", "ãe"),
        (r"an$", "ã"),
        (r"ans$", "ãs"),
        (r"^eg(?=[ur])", "ig"),
        (r"éa$", "eia"),
        (r"éas$", "eias"),
        (r"ü", "u"),
        (r"^á(?=qu)", "à"),
    ]
]

MAX_DEPTH = 3
MAX_NODES = 300


def accent_variants(w: str):
    """`w` without its accents, and with one acute/circumflex on one of its
    last three vowels (old texts skip most of today's accents)."""
    base = w.translate(STRIP)
    out = [base] if base != w else []
    idx = [i for i, ch in enumerate(base) if ch in VOWELS][-3:]
    for i in idx:
        for table in (ACUTE, CIRC):
            ch = base[i]
            if ch in table:
                out.append(base[:i] + table[ch] + base[i + 1 :])
    return out


def candidates(w: str) -> dict[str, int]:
    """Every respelling reachable with up to MAX_DEPTH rules → its depth."""
    found: dict[str, int] = {}
    level = [w]
    seen = {w}
    for depth in range(MAX_DEPTH + 1):
        for cand in level:
            for a in [cand, *accent_variants(cand)]:
                if a != w:
                    cost = depth + (1 if a != cand else 0)
                    if cost <= MAX_DEPTH + 1 and found.get(a, 99) > cost:
                        found[a] = cost
        nxt = []
        for cand in level:
            for rx, rep in RULES:
                n = rx.sub(rep, cand)
                if n and n not in seen:
                    seen.add(n)
                    nxt.append(n)
        level = nxt[:MAX_NODES]
        if not level:
            break
    return found


def misspelled(words, dictionary: str) -> set[str]:
    """The words Hunspell rejects."""
    res = subprocess.run(
        ["hunspell", "-i", "utf-8", "-d", dictionary, "-l"],
        input="\n".join(words),
        capture_output=True,
        text=True,
        check=True,
    )
    return set(res.stdout.split("\n")) - {""}


def main() -> None:
    corpus = sys.argv[1:]
    freq: collections.Counter[str] = collections.Counter()
    caps: collections.Counter[str] = collections.Counter()
    contr: collections.Counter[str] = collections.Counter()
    for path in corpus:
        with open(path, encoding="utf-8", errors="ignore") as f:
            text = unicodedata.normalize("NFC", f.read())
        # Project Gutenberg's English header and licence aren't the book.
        start = re.search(r"\*\*\* ?START OF.*", text)
        end = re.search(r"\*\*\* ?END OF", text)
        text = text[start.end() if start else 0 : end.start() if end else len(text)]
        for t in WORD.findall(text):
            if len(t) > 2 and t[1] in "'’":
                contr["%s'%s" % (t[0].lower(), t[2:].lower())] += 1
                t = t[2:]
            freq[t.lower()] += 1
            if t[0].isupper():
                caps[t.lower()] += 1
    print(f"{len(freq):,} distinct words in {len(corpus)} books", file=sys.stderr)

    words = sorted(freq)
    # A word is fine as printed if the dictionary takes it in lower case or
    # as a name ("henrique" → Henrique, "londres" → Londres).
    bad = misspelled(words, PT_DICT) & {
        w.lower() for w in misspelled([w[:1].upper() + w[1:] for w in words], PT_DICT)
    }
    # Almost always capitalised in the books: a name.
    names = {w for w in words if caps[w] >= 0.8 * freq[w]}
    english = set() if not os.path.exists(EN_DICT + ".dic") else set(words) - misspelled(words, EN_DICT)
    todo = [w for w in bad if w not in english and w not in KEEP]
    print(f"{len(todo):,} words today's dictionary rejects", file=sys.stderr)

    cands = {w: candidates(w) for w in todo}
    pool = sorted({c for cs in cands.values() for c in cs})
    print(f"checking {len(pool):,} respellings", file=sys.stderr)
    wrong = misspelled(pool, PT_DICT)
    # Names only become names the dictionary knows ("thomaz" → Tomás).
    name_pool = sorted({c for w, cs in cands.items() if w in names for c in cs})
    cap_pool = [c[:1].upper() + c[1:] for c in name_pool]
    known_names = {c.lower() for c in set(cap_pool) - misspelled(cap_pool, PT_DICT)}

    zipf: dict[str, float] = {}

    def z(word: str) -> float:
        if word not in zipf:
            zipf[word] = zipf_frequency(word, "pt")
        return zipf[word]

    table: dict[str, str] = {}
    for w, cs in cands.items():
        best, best_score = None, -1e9
        is_name = w in names
        for c, depth in cs.items():
            if is_name:
                if c not in known_names or depth > 2:
                    continue
            elif c in wrong:
                continue
            f = z(c)
            if f == 0 and depth > 1 and not is_name:
                continue  # an obscure word several rules away: likely a false match
            sim = difflib.SequenceMatcher(None, w.translate(STRIP), c.translate(STRIP)).ratio()
            if sim < (0.7 if is_name else 0.6):
                continue
            score = f - 0.35 * depth + sim
            if score > best_score:
                best, best_score = c, score
        if best:
            table[w] = best
    for w, m in PREFER.items():
        table[w] = m

    # d'elle → dele, n'um → num, d'aquella → daquela (when that's a word).
    joined = {c: c[0] + table.get(c[2:], c[2:]) for c in contr}
    rejected = misspelled(sorted(set(joined.values())), PT_DICT)
    for c, j in joined.items():
        if j not in rejected:
            table[c] = j

    # Valid as printed, but nearly always today's accented word: "tres"
    # (três), "ha" (há). Only when the accented form is far more common.
    valid_plain = [
        w for w in words
        if w not in bad and w not in english and w not in KEEP and w not in names
        and w not in table and len(w) > 1
    ]
    accented = {w: [a for a in accent_variants(w) if a != w.translate(STRIP)] for w in valid_plain}
    apool = sorted({a for xs in accented.values() for a in xs})
    awrong = misspelled(apool, PT_DICT)
    swaps = []
    for w, xs in accented.items():
        ok = [a for a in xs if a not in awrong]
        if not ok:
            continue
        a = max(ok, key=z)
        if z(a) - z(w) >= 1.3 and freq[w] >= 3:
            table[w] = a
            swaps.append((freq[w], w, a))
    for n, w, a in sorted(swaps, reverse=True)[:60]:
        print(f"  accent: {w} → {a} ({n}x)", file=sys.stderr)

    changed = sum(freq[w] for w in table if w in freq)
    total = sum(freq.values())
    print(f"{len(table):,} spellings updated · {changed / total:.1%} of the words read", file=sys.stderr)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(dict(sorted(table.items())), f, ensure_ascii=False, separators=(",", ":"))
    review = os.environ.get("REVIEW")
    if review:
        with open(review, "w", encoding="utf-8") as f:
            for w in sorted(table, key=lambda w: -freq.get(w, 0))[:2000]:
                f.write(f"{freq.get(w, 0)}\t{w}\t{table[w]}\n")


if __name__ == "__main__":
    main()
