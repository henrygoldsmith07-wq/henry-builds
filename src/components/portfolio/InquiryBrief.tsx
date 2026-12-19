import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { evidenceHrefFor, getProject } from "@/data/registry";
import { profile } from "@/data/profile";

/**
 * An evidence-backed inquiry that a visitor can take away when the site has no
 * contact endpoint. Every project name, tagline and evidence URL comes from the
 * same registry the case studies render; the only authored text is the
 * visitor's own message. Nothing is transmitted by this component.
 */

const INQUIRY_LABELS: Record<string, string> = {
  consulting: "Consulting / Contract work",
  employment: "Full-time employment",
  collaboration: "Project collaboration",
  speaking: "Speaking / Consulting",
  learning: "Learning / Questions",
  other: "Other",
};

export type InquiryBriefProps = {
  name: string;
  email: string;
  inquiryType: string;
  message: string;
  projectSlugs: string[];
  interestLabels: string[];
};

function evidenceLines(slug: string): string[] {
  const project = getProject(slug);
  if (!project) return [];
  const items = [
    ...(project.caseStudy.outcomes ?? []).flatMap((outcome) => outcome.evidence ?? []),
    ...(project.caseStudy.metrics ?? []).flatMap((metric) => metric.evidence ?? []),
  ];
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const item of items) {
    const href = evidenceHrefFor(project, item);
    if (!href || seen.has(href)) continue;
    seen.add(href);
    lines.push(`  - ${item.label}: ${href}`);
    if (lines.length === 2) break;
  }
  return lines;
}

function briefText({
  name,
  email,
  inquiryType,
  message,
  projectSlugs,
  interestLabels,
}: InquiryBriefProps): string {
  const lines = [
    `Inquiry for ${profile.name}`,
    `Type: ${INQUIRY_LABELS[inquiryType] ?? inquiryType}`,
  ];
  const sender = [name.trim(), email.trim()].filter(Boolean).join(" — ");
  if (sender) lines.push(`From: ${sender}`);

  lines.push("", "Projects of interest:");
  for (const slug of projectSlugs) {
    const project = getProject(slug);
    if (!project) continue;
    lines.push(`- ${project.name} — ${project.tagline}`);
    const evidence = evidenceLines(slug);
    if (evidence.length) lines.push(...evidence);
  }

  if (interestLabels.length) {
    lines.push("", "Capabilities of interest:", ...interestLabels.map((label) => `- ${label}`));
  }

  lines.push("", "Message:", message.trim());
  lines.push(
    "",
    "Prepared locally from henry-builds case-study data. No message was sent by this site.",
    `GitHub: ${profile.contact.github}`,
  );
  return lines.join("\n");
}

export function InquiryBrief(props: InquiryBriefProps) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const text = briefText(props);

  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  function download() {
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "henry-builds-inquiry.md";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="rounded-xl border border-border bg-muted/40 p-5" aria-labelledby="inquiry-brief-heading">
      <h4 id="inquiry-brief-heading" className="text-sm font-semibold">
        Your evidence brief
      </h4>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        This is built from the same registry the case studies use, plus your own
        words. Nothing is sent — copy it or download it and share it where you
        choose.
      </p>

      {/* Scrolls when the brief outgrows max-h-72 (phone widths, long
          messages); focusable so keyboard users can scroll it. The global
          :focus-visible rule supplies the focus indicator. */}
      <pre tabIndex={0} className="mt-4 max-h-72 overflow-auto rounded-lg border border-border bg-background p-4 text-xs leading-5 whitespace-pre-wrap break-words">
        {text}
      </pre>

      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className="button-primary" onClick={copy}>
          {state === "copied" ? (
            <Check className="size-4" aria-hidden="true" />
          ) : (
            <Copy className="size-4" aria-hidden="true" />
          )}
          {state === "copied" ? "Brief copied" : "Copy brief"}
        </button>
        <button type="button" className="button-secondary" onClick={download}>
          <Download className="size-4" aria-hidden="true" />
          Download brief
        </button>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {state === "copied"
          ? "Evidence brief copied to clipboard"
          : state === "failed"
            ? "Copy failed — select the brief text instead"
            : ""}
      </p>
      {state === "failed" && (
        <p className="mt-3 text-xs text-destructive">
          Copy failed. Select the brief text above and copy it manually, or use
          Download brief.
        </p>
      )}
    </section>
  );
}
