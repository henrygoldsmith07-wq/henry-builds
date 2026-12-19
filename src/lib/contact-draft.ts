/**
 * Local draft recovery for the contact form.
 *
 * The site has no application backend by default, so a visitor can spend time
 * describing an inquiry and then lose every word to a reload or a failed send.
 * This module keeps that text in this browser only. It deliberately does not
 * store consent: agreeing to be contacted has to be a fresh, explicit act on
 * the page that is about to send the message.
 *
 * Storage failures are silent by design — a private browser window or a full
 * quota must not stop the form from working.
 */

import { inquiryTypeSchema, type InquiryType } from "@/types/contact";

const STORAGE_KEY = "henry-contact-draft";

export type ContactDraft = {
  name: string;
  email: string;
  referralSource: string;
  inquiryType: InquiryType;
  message: string;
  interestedProjects: string[];
  interestAreas: string[];
};

export function hasContactDraftContent(draft: ContactDraft | null): boolean {
  if (!draft) return false;
  return Boolean(
    draft.name.trim() ||
      draft.email.trim() ||
      draft.referralSource.trim() ||
      draft.message.trim() ||
      draft.interestedProjects.length ||
      draft.interestAreas.length,
  );
}

export function loadContactDraft(): ContactDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const value = parsed as Record<string, unknown>;
    const text = (key: string) =>
      typeof value[key] === "string" ? (value[key] as string) : "";
    const strings = (key: string) =>
      Array.isArray(value[key])
        ? (value[key] as unknown[]).filter(
            (entry): entry is string => typeof entry === "string",
          )
        : [];
    const storedType = text("inquiryType");
    return {
      name: text("name"),
      email: text("email"),
      referralSource: text("referralSource"),
      inquiryType: (inquiryTypeSchema.options as readonly string[]).includes(storedType)
        ? (storedType as InquiryType)
        : "consulting",
      message: text("message"),
      interestedProjects: strings("interestedProjects"),
      interestAreas: strings("interestAreas"),
    };
  } catch {
    // Corrupt or unavailable storage is treated as no draft.
    return null;
  }
}

export function saveContactDraft(draft: ContactDraft): void {
  try {
    if (hasContactDraftContent(draft)) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Nothing else depends on persistence.
  }
}

export function clearContactDraft(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // A successful send already cleared the visible form; storage is best-effort.
  }
}
