import type { CardOut, MyCardOut } from "@/lib/api";
import { PILOT_BRANCH } from "@/lib/branches";

/** The API's reason for someone who is not an alumnus (a current student). */
export const NOT_ALUMNUS = "Cards are for alumni.";
/** /me shows the card section to alumni (eligible or not), never to a current student. */
export function showCardSection(card: Pick<MyCardOut, "eligible" | "reason"> | null): boolean {
  return card !== null && (card.eligible || card.reason !== NOT_ALUMNUS);
}

export const CARD_TAGLINE = "Walked it first. Juniors are following.";

export function classLine(card: Pick<CardOut, "batch_year">): string {
  return `Class of ${card.batch_year} · ${PILOT_BRANCH.short}`;
}

/** The alumnus's first outcome, in words. */
export function outcomeLine(card: CardOut): string {
  if (card.outcome_kind === "job") {
    if (card.role_name && card.company_name) return `${card.role_name} at ${card.company_name}`;
    return card.role_name ?? card.company_name ?? "Started work";
  }
  if (card.outcome_kind === "higher_study") {
    return card.program_name ? `Higher studies — ${card.program_name}` : "Higher studies";
  }
  return "Other path";
}

/** Only present on job cards with enough juniors (the API decides). */
export function juniorsLine(card: CardOut): string | null {
  if (card.juniors == null || !card.role_name) return null;
  return `${card.juniors} juniors are aiming for ${card.role_name}`;
}
