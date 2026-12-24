# Design rules

Henry's 10 unslop UI rules (24 Dec 2026), from @gkurttech's "How to unslop your UI, part 1"
(https://x.com/gkurttech/status/2136014514784989589). Every screen in this repo follows them;
audit against all ten before opening a UI pull request.

1. **No coloured left borders.** No coloured accent bar on the left of a card, list row, callout
   or alert. Use spacing, weight, a neutral border or a plain background instead.
2. **Delete extra text.** Cut every word that does not help the visitor act or understand:
   helper sentences that repeat the label, eyebrows, subtitles under headings, "please note",
   filler. If a label says it, the paragraph under it is usually redundant.
3. **Never nest modals.** One layer only: inline expansion, a popover, a separate page or a
   sheet — never a dialog opened from inside a dialog.
4. **Write plain copy.** Short, concrete, human words. No jargon, no marketing voice, no
   "seamlessly", "effortlessly", "unlock", "supercharge", no exclamation marks. Say what the
   thing does and what happens next.
5. **Critique it, then delete more.** After the first pass, review the screen like a picky
   designer: name what is unnecessary and remove it. Repeat until nothing is left that does not
   earn its place.
6. **Badges are for exceptions.** Status pills, chips and badges only for the unusual state
   (e.g. "CI red", "CI unverified"), not for every row. Normal states are plain text; a badge on
   everything means nothing.
7. **No layout shift.** Reserve space for images, fonts, async data and banners (fixed aspect
   boxes, skeletons with the final size, `font-display` handling) so nothing jumps when content
   loads.
8. **Make the full row clickable.** A list row is one target — the whole row is the link or
   button (with hover/focus state), not a small "View" button repeated on the right.
9. **Study real apps.** Copy the patterns of real, well-made products in the niche (Linear,
   Stripe, Notion, Vercel, Apple, etc.) — spacing, type scale, table density, empty states —
   instead of inventing a look.
10. **Use one skeleton.** One loading skeleton style across the app (same shape language, same
    shimmer or none, same radius), matching the real content's layout — not a different
    placeholder per screen.

## How this repo applies them

- **Tokens, not decoration.** Colour comes from the CSS variables in `src/index.css`
  (`--background`, `--foreground`, `--muted-foreground`, `--border`, `--accent-dot`). No
  purple/indigo/blue gradient washes, glow shadows, sparkles, orbs, particles, shimmer sweeps
  or 3D hover tilts. The `/analytics` page uses the same editorial layout as the landing page:
  eyebrow, `section-title`, a `gap-px` bordered stat grid, plain text tabs.
- **Stage labels are plain text.** `.stage-badge` is a dot plus an uppercase label, with no pill
  border, radius or padding. The label and its colour carry the state; the meaning travels in
  the `sr-only` text and `title`. `.freshness-stale` ("CI red", "CI unverified", "behind HEAD")
  is the exception state and stays coloured text.
- **One skeleton.** `Skeleton` from `@/components/ui/skeleton` (`bg-accent animate-pulse
  rounded-md`) is the only loading placeholder: the route fallback in `src/main.tsx` and the
  lazy-tab fallback in `src/pages/PortfolioAnalytics.tsx` both use it, sized to the content
  that replaces it. No "Loading..." text.
- **Full-row targets.** Project rows on `/projects` and the overview cards on `/analytics` are
  one link each; the hover state covers the whole row.
- **Copy.** Plain sentences, no exclamation marks, no marketing verbs. Trim a paragraph when
  the label or the data above it already says the same thing.
- **No layout shift.** Images sit in fixed aspect boxes (`ProjectPreview`), and the loading
  skeletons reserve the final height.
