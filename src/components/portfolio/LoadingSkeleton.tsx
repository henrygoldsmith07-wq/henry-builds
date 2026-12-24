import { Skeleton } from "@/components/ui/skeleton";

/**
 * The site's one loading skeleton.
 *
 * Both the route-level Suspense fallback and the analytics tab fallback render
 * this shape, so a slow chunk looks like the content that is about to replace
 * it instead of a spinner or a line of "Loading…" text. The bars use the
 * shared `Skeleton` primitive so radius, colour and pulse are identical
 * everywhere.
 */
export function PageSkeleton() {
  return (
    <div role="status" className="mx-auto min-h-screen max-w-[1380px] px-5 pt-36 sm:px-8 lg:px-12">
      <span className="sr-only">Loading page</span>
      <div aria-hidden="true">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="mt-7 h-16 w-full max-w-3xl sm:h-24" />
        <Skeleton className="mt-7 h-4 w-full max-w-xl" />
        <Skeleton className="mt-3 h-4 w-full max-w-md" />
        <div className="mt-14 grid gap-px border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="bg-background p-6">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-4 h-8 w-16" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SectionSkeleton() {
  return (
    <div role="status" className="max-w-6xl">
      <span className="sr-only">Loading section</span>
      <div aria-hidden="true">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="mt-4 h-4 w-full max-w-xl" />
        <div className="mt-8 space-y-px border border-border bg-border">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="bg-background p-5">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="mt-3 h-3 w-full max-w-lg" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
