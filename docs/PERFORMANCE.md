# Performance record (2026-12-20, v1.10.0)

Measured production build, gzipped. “10×” claims were checked against
these numbers, not assumed.

## Initial JS (index.html assets)

| | Before | After | Δ |
| --- | --- | --- | --- |
| Entry JS (all `index.html` script/modulepreload assets, gz) | 336,961 B | 273,853 B | **−18.7%** |
| Entry CSS (gz) | 33,049 B | 29,786 B | −9.9% |
| First paint (warm, Ardia) | 212 / 36 / 36 ms | 656 cold / 48 / 32 ms | — |
| FCP (warm) | 2,096 / 756 / 464 ms | 924 cold / 376 / 364 ms | −28–56% warm routes |

Biggest chunks after: `patients` 61.8 KB gz (lazy route),
`vendor-supabase` 56.1, `vendor-react` 67.3, `usePageMeta` 65.1
(shared auth/providers graph), `auth` 55.9 (now lazy: login +
passkey subtrees split out), `posthog-sdk` 116.4 (lazy, deferred
init to idle/first interaction), `zxcvbn` 856 KB gz (lazy, excluded
from precache), `jszip` 28.1 (lazy export only).

Not changed by design: React/Supabase vendor weights (framework
cost), PostHog SDK (already lazy; init now deferred), route chunks
(already lazy with hover/focus prefetch in the shell).

## Fonts (per-file, bytes)

Before (Fontsource variable subsets shipped): Manrope latin 24,532 +
latin-ext 15,160 + cyrillic 14,352 + cyrillic-ext (dropped in pkg) +
greek 9,268 + vietnamese 8,388; Outfit latin 32,292 + latin-ext
14,808. **Total shipped ≈ 118,800 B; downloaded per page: 56,824 B**
(only the two latin variable files ever matched rendered text).

After (`scripts/subset-fonts.py`, regenerated files committed under
`src/shared/fonts/`): core static instances Manrope 400/500/600
(12,276 / 12,148 / 12,228) + Outfit 500/600 (12,332 / 12,956) =
**61,940 B preloaded**; extended variable subsets lazy behind
unicode-range: manrope latin 21,828, latin-ext 14,496, vietnamese
7,876; outfit latin 30,144, latin-ext 12,104. Cyrillic/Greek files
dropped (zero occurrences in app content). **Downloaded per page:
61,940 B** (the five core files — exactly the weights rendered:
Manrope 400/500/600, Outfit 500/600 per rendered-DOM census).

Honest read: per-page font bytes are roughly neutral (+9% vs the
two variable files) because three static Manrope instances replace
one variable file. The wins are: (1) no variable-axis download on
first paint beyond the core, (2) latin-ext/vietnamese no longer
ship/precache, (3) dropped language subsets, (4) `font-display`
and fallback stacks untouched, Tamil still falls back to system
fonts (neither family has Tamil glyphs — unchanged).

Regenerate: `python3 scripts/subset-fonts.py` (requires fonttools;
weights in use must be re-censused first — see script header).
