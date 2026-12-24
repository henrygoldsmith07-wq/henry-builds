# UI rules

The ten rules from @gkurttech's "How to unslop your UI, part 1" (24 Dec 2026), applied to every screen in this repo. A round that touches UI checks the changed screen against them.

1. **No coloured left borders.** No accent bar on the left of a card, row, callout or alert. Use spacing, weight, a neutral border or a plain background.
2. **Delete extra text.** Cut helper sentences that repeat a label, eyebrows, subtitles under headings, filler.
3. **Never nest modals.** One layer: inline expansion, popover, separate page or sheet.
4. **Write plain copy.** Short, concrete words. No marketing voice, no "seamlessly", "effortlessly", "unlock", "supercharge", no exclamation marks.
5. **Critique it, then delete more.** After the first pass, remove what does not earn its place.
6. **Badges are for exceptions.** Pills and chips only for the unusual state. Normal states are plain text.
7. **No layout shift.** Reserve space for images, fonts, async data and banners.
8. **Make the full row clickable.** A list row is one target — the whole row is the link or button, not a small repeated "View" link.
9. **Study real apps.** Copy the patterns of well-made products in the niche (spacing, type scale, table density, empty states) instead of inventing a look.
10. **Use one skeleton.** One loading skeleton style across the app, matching the real content's layout.

## Where these live in the code

- Loading: `src/components/portfolio/LoadingSkeleton.tsx` (`PageSkeleton`, `SectionSkeleton`) built on `src/components/ui/skeleton.tsx`. Route and tab fallbacks use these; do not add a second placeholder style.
- Cards and lists: square `border border-border` grids (`bg-border` gap trick) are the default. Avoid gradient text, glow, sparkles, animated orbs and hover 3D transforms.
- Status: `StageBadge` and `SourceStateBadge` are the site's honesty taxonomy and ship with a legend on `/projects`; they are the one deliberate exception to rule 6.
- Rows: `/projects` rows and the landing page's featured projects are single stretched links covering the whole row.
