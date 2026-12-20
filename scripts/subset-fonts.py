#!/usr/bin/env python3
"""Build-time font subsetting for DentalLife (see docs/PERFORMANCE.md).

measured usage (2026-12-20 audit of src/ + rendered-DOM census on
prod Today/Patients/Calendar):
- Weights rendered: Manrope 400/500/600 (hundreds of nodes), Outfit
  500/600 (headings). 700 (font-bold) appears in source only inside
  dialogs/badges that are not open on first paint and as a one-off
  account-menu label; it renders via the variable extended face.
- Features in use: tnum/pnum (tabular numerals on clocks, counts,
  tables), liga/locl (default), kern (default). Nothing else is
  referenced anywhere; frac/dnom/numr/mark/mkmk/ccmp/calt/rvrn are
  never exercised by app CSS/content and are dropped from the
  extended files too (the core keeps everything, see below).
- Scripts in use: Latin + Latin Extended (names, places, currency
  glyphs). Tamil text exists (staff-entered clinical notes, lang="ta"
  paths) but neither family ships Tamil glyphs — Tamil already falls
  back to system fonts (Noto Sans Tamil / Tamil Sangam MN), and this
  script preserves that exactly: it does not add or remove Tamil.

Split per family:
- CORE (preloaded): latin subset instantiated at the rendered
  weights only (Manrope 400/500/600, Outfit 500/600) as static
  fonts. Visually identical to the variable originals at those
  weights (same outlines).
- EXTENDED (unicode-range gated, lazy): the latin variable file
  (full axis — serves 700 and anything uninstantiated) + latin-ext
  + remaining shipped subsets minus the three unused language
  files (manrope cyrillic / cyrillic-ext / greek — zero
  occurrences in app content; if internationalised copy ever
  lands, regenerate). Extended faces keep the full variable axis
  so any weight renders identically to today.

font-display and fallback stacks are NOT touched: the emitted
@font-face blocks copy the fontsource declarations verbatim,
changing only src paths and the (already existing) unicode-range
gating. Tamil/Gurmukhi etc. continue to hit the fallback stack.
"""
import json
import pathlib
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
FAM = {
    "manrope": {"axis": (200.0, 800.0), "weights": [400, 500, 600]},
    "outfit": {"axis": (100.0, 900.0), "weights": [500, 600]},
}
DROP_SUBSETS = {("manrope", "cyrillic"), ("manrope", "cyrillic-ext"), ("manrope", "greek")}
OUT = ROOT / "src" / "shared" / "fonts"
CORE_UCR = "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+2074, U+20AC, U+2122, U+2191, U+2193, U+2194, U+2212, U+2215, U+FEFF, U+FFFD"


def run(*args: str) -> None:
    r = subprocess.run(args, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stdout[-2000:], r.stderr[-2000:], file=sys.stderr)
        raise SystemExit(f"command failed: {' '.join(args[:3])}…")


def pyftsubset(args: list[str]) -> None:
    run(sys.executable, "-m", "fontTools.subset", *args)


def instantiate(src: pathlib.Path, wght: int, out: pathlib.Path) -> None:
    """Variable -> static instance at one weight (instancer), then subset."""
    tmpdir = out.parent / ".tmp-inst"
    tmpdir.mkdir(exist_ok=True)
    inst = tmpdir / f"{src.stem}-{wght}.ttf"
    run(sys.executable, "-m", "fontTools.varLib.instancer", "--static",
        "-o", str(inst), str(src), f"wght={wght}")
    pyftsubset([
        str(inst), f"--output-file={out}", f"--unicodes={CORE_UCR}",
        "--flavor=woff2",
        "--layout-features=kern,liga,locl,pnum,tnum",
        "--desubroutinize",
        "--notdef-glyph=*",
        "--recommended-glyphs",
        "--name-IDs=*",
    ])


def subset_passthrough(src: pathlib.Path, out: pathlib.Path, unicodes: str) -> None:
    pyftsubset([
        str(src), f"--output-file={out}", f"--unicodes={unicodes}",
        "--flavor=woff2",
        "--layout-features=kern,liga,locl,pnum,tnum",
        "--desubroutinize",
        "--notdef-glyph=*",
        "--recommended-glyphs",
        "--name-IDs=*",
    ])


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    faces: list[str] = []
    for fam, cfg in FAM.items():
        srcdir = ROOT / "node_modules" / "@fontsource-variable" / fam / "files"
        latin = srcdir / f"{fam}-latin-wght-normal.woff2"
        # --- core: static instances at each used weight (latin only)
        for w in cfg["weights"]:
            out = OUT / f"{fam}-core-{w}.woff2"
            instantiate(latin, w, out)
            faces.append(
                "@font-face {\n"
                f"  font-family: '{fam.capitalize()} Variable';\n"
                "  font-style: normal;\n"
                f"  font-display: swap;\n"
                f"  font-weight: {w};\n"
                f"  src: url('./{out.name}') format('woff2');\n"
                f"  unicode-range: {CORE_UCR};\n"
                "}"
            )
        # --- extended: remaining shipped subsets (variable, full axis)
        keep = []
        for f in sorted(srcdir.glob(f"{fam}-*-wght-normal.woff2")):
            subset = f.name.removeprefix(f"{fam}-").removesuffix("-wght-normal.woff2")
            if (fam, subset) in DROP_SUBSETS:
                continue
            keep.append((subset, f))
        unicode_map = json.loads(
            (ROOT / "node_modules" / "@fontsource-variable" / fam / "unicode.json").read_text()
        )
        for subset, f in keep:
            out = OUT / f"{fam}-ext-{subset}.woff2"
            subset_passthrough(f, out, unicode_map[subset])
            lo, hi = cfg["axis"]
            # (latin-ext/vietnamese ranges keep fontsource's own unicode-range)
            lo_i, hi_i = int(lo), int(hi)
            faces.append(
                "@font-face {\n"
                f"  font-family: '{fam.capitalize()} Variable';\n"
                "  font-style: normal;\n"
                f"  font-display: swap;\n"
                f"  font-weight: {lo_i} {hi_i};\n"
                f"  src: url('./{out.name}') format('woff2');\n"
                f"  unicode-range: {unicode_map[subset]};\n"
                "}"
            )
        print(f"{fam}: core x{len(cfg['weights'])} + extended {[s for s, _ in keep]}")
    (OUT / "fonts.css").write_text("\n\n".join(faces) + "\n")
    shutil.rmtree(OUT / ".tmp-inst", ignore_errors=True)
    sizes = {p.name: p.stat().st_size for p in sorted(OUT.glob("*.woff2"))}
    for name, size in sizes.items():
        print(f"  {name}: {size}")
    print(f"  TOTAL: {sum(sizes.values())} bytes in {len(sizes)} files -> src/shared/fonts/fonts.css")


if __name__ == "__main__":
    main()
