import { Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  searchCounts,
  searchSite,
  type RankedItem,
} from "@/lib/site-search";

/**
 * The visible shortcut is part of the button's accessible name, so a keyboard
 * user hears the same thing a sighted user sees (WCAG 2.5.3). Detect the platform
 * rather than printing "Ctrl K" to a Mac user who pressed Command.
 */
function shortcutLabel(): string {
  if (typeof navigator === "undefined") return "Ctrl K";
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } })
      .userAgentData?.platform ?? navigator.platform ?? "";
  return /mac|iphone|ipad|ipod/i.test(platform) ? "⌘ K" : "Ctrl K";
}

function ResultRow({
  item,
  onSelect,
}: {
  item: RankedItem;
  onSelect: (item: RankedItem) => void;
}) {
  return (
    <CommandItem
      value={item.id}
      onSelect={() => onSelect(item)}
      className="group flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3"
    >
      <Search
        className="size-4 shrink-0 text-muted-foreground group-data-[selected=true]:text-accent-foreground"
        aria-hidden="true"
      />
      <span className="font-medium">{item.title}</span>
      {item.badge && (
        <span className="rounded-full border border-border px-2 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground group-data-[selected=true]:border-accent-foreground/40 group-data-[selected=true]:text-accent-foreground">
          {item.badge}
        </span>
      )}
      {item.matchedLabels && item.matchedLabels.length > 0 && (
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground group-data-[selected=true]:text-accent-foreground">
          matched · {item.matchedLabels.join(", ")}
        </span>
      )}
      {/*
       * cmdk highlights a row with the green accent background. Muted text
       * kept its normal colour on that background and failed contrast in both
       * themes, so every muted child follows the row's accent foreground.
       */}
      <span className="w-full pl-7 text-xs leading-5 text-muted-foreground group-data-[selected=true]:text-accent-foreground">
        {item.subtitle}
      </span>
    </CommandItem>
  );
}

/** One anchored group, omitted entirely when it has no matching rows. */
function ResultGroup({
  heading,
  items,
  onSelect,
}: {
  heading: string;
  items: RankedItem[];
  onSelect: (item: RankedItem) => void;
}) {
  if (items.length === 0) return null;
  return (
    <CommandGroup heading={`${heading} (${items.length})`}>
      {items.map((item) => (
        <ResultRow key={item.id} item={item} onSelect={onSelect} />
      ))}
    </CommandGroup>
  );
}

export function SiteSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const shortcut = useMemo(() => shortcutLabel(), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        // The same shortcut closes the palette, as it does in GitHub's docs.
        setOpen((current) => !current);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const results = useMemo(() => searchSite(query), [query]);
  const total =
    results.pages.length + results.projects.length + results.claims.length;

  const select = (item: RankedItem) => {
    setOpen(false);
    setQuery("");
    navigate(item.href);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="search-trigger"
          aria-label={`Search this site (${shortcut})`}
        >
          <Search className="size-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Search</span>
          <kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            {shortcut}
          </kbd>
        </button>
      </DialogTrigger>

      <DialogContent className="top-[8%] max-w-2xl translate-y-0 gap-0 overflow-hidden p-0">
        <DialogHeader className="sr-only">
          <DialogTitle>Search this site</DialogTitle>
          <DialogDescription>
            Search every page, project and graded claim. Use the arrow keys to
            move, Enter to open the highlighted result, and Escape to close.
          </DialogDescription>
        </DialogHeader>

        {/* shouldFilter is off because ranking lives in site-search.ts: the same
            labelled fields decide both which rows appear and why they appear. */}
        {/*
         * cmdk renders a visually hidden <label> and points the input's
         * aria-labelledby at it. Without the label prop that element is empty,
         * so the combobox has no accessible name despite aria-label above.
         */}
        <Command label="Search this site" shouldFilter={false} loop className="rounded-none">
          <CommandInput
            autoFocus
            value={query}
            onValueChange={setQuery}
            placeholder={`Search ${searchCounts.projects} projects and ${searchCounts.claims} graded claims`}
            aria-label="Search this site"
          />
          <CommandList className="max-h-[min(60vh,30rem)]">
            <CommandEmpty>No matching pages, projects or claims.</CommandEmpty>
            <ResultGroup
              heading="Pages"
              items={results.pages}
              onSelect={select}
            />
            <ResultGroup
              heading={query.trim() ? "Projects" : "Featured projects"}
              items={results.projects}
              onSelect={select}
            />
            <ResultGroup
              heading="Graded claims"
              items={results.claims}
              onSelect={select}
            />
          </CommandList>
        </Command>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-[11px] text-muted-foreground">
          <p role="status" aria-live="polite">
            {query.trim()
              ? `${total} ${total === 1 ? "result" : "results"} for “${query.trim()}”`
              : `Type to search all ${searchCounts.projects} projects and ${searchCounts.claims} claims`}
          </p>
          <p className="hidden sm:block">↑↓ move · Enter open · Esc close</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
