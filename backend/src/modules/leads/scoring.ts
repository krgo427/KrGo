export const LEAD_ACTIVE_STATUSES = [
  "NEW",
  "RESEARCHED",
  "CONTACTED",
  "REPLIED",
  "INTERESTED",
  "FOLLOW_UP",
  "NEGOTIATION",
  "PROPOSAL",
  "WON",
] as const;

export const LEAD_TERMINAL_STATUSES = [
  "NOT_INTERESTED",
  "NO_RESPONSE",
  "DISQUALIFIED",
  "ARCHIVED",
] as const;

export const LEAD_STATUSES = [...LEAD_ACTIVE_STATUSES, ...LEAD_TERMINAL_STATUSES] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

/**
 * Deterministic server-controlled lead pipeline transitions.
 * Prevents skipping qualification/engagement into terminal WON while allowing structured terminal closure.
 */
export const ALLOWED_LEAD_TRANSITIONS: Record<LeadStatus, readonly LeadStatus[]> = {
  NEW: ["RESEARCHED", "CONTACTED", "DISQUALIFIED", "ARCHIVED"],
  RESEARCHED: ["CONTACTED", "FOLLOW_UP", "NOT_INTERESTED", "DISQUALIFIED", "ARCHIVED"],
  CONTACTED: ["REPLIED", "FOLLOW_UP", "INTERESTED", "NO_RESPONSE", "NOT_INTERESTED", "DISQUALIFIED", "ARCHIVED"],
  REPLIED: ["INTERESTED", "FOLLOW_UP", "NEGOTIATION", "PROPOSAL", "NOT_INTERESTED", "DISQUALIFIED", "ARCHIVED"],
  INTERESTED: ["FOLLOW_UP", "NEGOTIATION", "PROPOSAL", "NOT_INTERESTED", "ARCHIVED"],
  FOLLOW_UP: ["CONTACTED", "REPLIED", "INTERESTED", "NEGOTIATION", "PROPOSAL", "NO_RESPONSE", "NOT_INTERESTED", "ARCHIVED"],
  NEGOTIATION: ["PROPOSAL", "WON", "FOLLOW_UP", "NOT_INTERESTED", "ARCHIVED"],
  PROPOSAL: ["NEGOTIATION", "WON", "FOLLOW_UP", "NOT_INTERESTED", "NO_RESPONSE", "ARCHIVED"],
  WON: ["ARCHIVED"],
  NOT_INTERESTED: ["FOLLOW_UP", "ARCHIVED"],
  NO_RESPONSE: ["CONTACTED", "FOLLOW_UP", "ARCHIVED"],
  DISQUALIFIED: ["ARCHIVED"],
  ARCHIVED: ["NEW"],
};

export function canTransitionLeadStatus(from: string, to: LeadStatus): boolean {
  const normalized = from.toUpperCase() as LeadStatus;
  if (normalized === to) return true;
  const allowed = ALLOWED_LEAD_TRANSITIONS[normalized];
  return Array.isArray(allowed) ? allowed.includes(to) : false;
}

export interface LeadScoreBreakdown {
  baseScore: number;
  contactAvailability: number;
  websiteServiceFit: number;
  scheduleIntent: number;
  inquiryClarity: number;
  boundedModifier: number;
  total: number;
}

export function calculateLeadScoreWithBreakdown(input: {
  email?: string | null;
  phone?: string | null;
  websiteType?: string | null;
  message?: string | null;
  callDate?: string | null;
  callTime?: string | null;
  intelligenceModifier?: number;
}): LeadScoreBreakdown {
  const baseScore = 15;
  let contactAvailability = 0;
  if (input.phone && input.phone.replace(/\D/g, "").length >= 10) contactAvailability += 20;
  if (input.email && input.email.includes("@")) contactAvailability += 15;

  const websiteServiceFit = input.websiteType && input.websiteType.trim().length > 0 ? 15 : 0;
  const scheduleIntent = input.callDate && input.callTime ? 15 : 0;

  let inquiryClarity = 0;
  const msgLen = input.message ? input.message.trim().length : 0;
  if (msgLen >= 40) inquiryClarity = 20;
  else if (msgLen >= 15) inquiryClarity = 12;

  const rawMod = Number(input.intelligenceModifier ?? 0);
  const boundedModifier = Number.isFinite(rawMod)
    ? Math.max(-10, Math.min(10, Math.round(rawMod)))
    : 0;

  const total = Math.max(
    0,
    Math.min(
      100,
      baseScore + contactAvailability + websiteServiceFit + scheduleIntent + inquiryClarity + boundedModifier
    )
  );

  return {
    baseScore,
    contactAvailability,
    websiteServiceFit,
    scheduleIntent,
    inquiryClarity,
    boundedModifier,
    total,
  };
}

export function calculateInitialLeadScore(input: {
  email?: string | null;
  phone?: string | null;
  websiteType?: string | null;
  message?: string | null;
  callDate?: string | null;
  callTime?: string | null;
}): number {
  return calculateLeadScoreWithBreakdown(input).total;
}
