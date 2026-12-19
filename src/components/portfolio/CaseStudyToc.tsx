/**
 * In-page section navigation for long case studies.
 *
 * The list is derived from the sections the page actually rendered, so a
 * project with fewer sections gets a shorter list and no heading can drift out
 * of sync with its link. The section ids it links to are the same ids the
 * copy-link buttons and shared URLs already use; this adds a way to find them
 * rather than a second set of destinations to maintain.
 *
 * Adapted from the on-page contents rails on public documentation sites
 * (Vercel Docs "On this page", MDN "In this article", GitHub Docs "In this
 * article"): a labelled navigation landmark of anchor links, distinct from the
 * article itself. No code or assets were copied.
 */
import { useEffect, useState } from "react";

interface TocItem {
  id: string;
  number: string;
  label: string;
}

/** Matches only sections that already carry a deep-linkable id. */
const SECTION_SELECTOR = ".case-section[id]";

/** Keep the active-section line just below the fixed site header. */
const STICKY_OFFSET = 104;

export function CaseStudyToc({ slug }: { slug: string }) {
  const [items, setItems] = useState<TocItem[]>([]);
  const [activeId, setActiveId] = useState("");

  // Re-derive when the reader moves to another case study: React Router keeps
  // this component mounted across /projects/<slug> navigation. The update runs
  // in a frame callback so an effect body never sets state synchronously.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const derived = Array.from(
        document.querySelectorAll<HTMLElement>(SECTION_SELECTOR),
      ).flatMap((section) => {
        const heading = section.querySelector<HTMLElement>(".case-section-head h2");
        if (!section.id || !heading) return [];
        const number =
          section.querySelector<HTMLElement>(".case-section-head > span:first-child")
            ?.textContent?.trim() ?? "";
        return [{ id: section.id, number, label: heading.textContent?.trim() ?? "" }];
      });
      setItems(derived);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [slug]);

  useEffect(() => {
    if (items.length === 0) return;

    let frame = 0;
    let first = true;
    const update = () => {
      const hash = window.location.hash.slice(1);
      const useHash = first && items.some((item) => item.id === hash);
      first = false;
      const atBottom =
        window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
      let current = items[0].id;
      if (useHash) {
        current = hash;
      } else if (atBottom) {
        current = items[items.length - 1].id;
      } else {
        for (const item of items) {
          const section = document.getElementById(item.id);
          if (section && section.getBoundingClientRect().top <= STICKY_OFFSET + 24) {
            current = item.id;
          }
        }
      }
      setActiveId(current);
    };
    const schedule = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(update);
    };

    // A deep link may have scrolled before React hydrated; honour its hash on
    // the first pass, then let scroll position take over as the reader moves.
    update();

    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("hashchange", schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("hashchange", schedule);
    };
  }, [items]);

  if (items.length === 0) return null;

  return (
    <nav className="case-toc" aria-label="On this page">
      <h2 className="case-toc-title">On this page</h2>
      <ol className="case-toc-list">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              className="case-toc-link"
              aria-current={activeId === item.id ? "location" : undefined}
            >
              {item.number && (
                <span className="case-toc-number" aria-hidden="true">
                  {item.number}
                </span>
              )}
              <span>{item.label}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
