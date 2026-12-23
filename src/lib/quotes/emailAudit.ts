export const EMAIL_KINDS = ['nabidka', 'pripominka', 'podekovani', 'odpoved', 'poptavka', 'potvrzeni', 'rozesilka', 'zprava'] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

export interface EmailAudit {
  kind: EmailKind;
  sentBy: string;
  customerId?: number | null;
  jobId?: number | null;
}

export function isEmailAudit(value: unknown): value is EmailAudit {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const audit = value as Record<string, unknown>;
  const validId = (id: unknown) => id == null || (typeof id === 'number' && Number.isSafeInteger(id) && id > 0);
  return EMAIL_KINDS.includes(audit.kind as EmailKind)
    && typeof audit.sentBy === 'string' && audit.sentBy.length <= 254
    && validId(audit.customerId) && validId(audit.jobId);
}
