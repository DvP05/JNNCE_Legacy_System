export type PatternRow = {
  key: string;
  name: string;
  people: number;
  share: number;
};

export type SeniorCard = {
  person_id: number;
  display_name: string;
  batch_year: number;
  current_title: string | null;
  company: string | null;
};

export type PathwayResult = {
  branch_code: string;
  role_key: string;
  role_name: string;
  cohort_size: number | null;
  suppressed: boolean;
  verified_only: boolean;
  courses: PatternRow[];
  internships: PatternRow[];
  skills: PatternRow[];
  project_domains: PatternRow[];
  entry_channels: PatternRow[];
  company_segments: PatternRow[];
  ppo_companies: PatternRow[];
  hidden_rows: Record<string, number>;
  seniors: SeniorCard[];
};

export type RoleSummary = {
  key: string;
  name: string;
  people: number | null;
};

export type TwinQuery = {
  branch_code: string;
  semester: number;
  items: string[];
  k?: number;
};

export type Twin = {
  label: string;
  person_id: number;
  batch_year: number;
  similarity: number;
  shared: string[];
  next_steps: string[];
  outcomes: string[];
};

export type TwinsResult = {
  semester: number;
  matched_items: string[];
  unknown_items: string[];
  twins: Twin[];
  outcome_distribution: Record<string, number> | null;
  neighbourhood: number | null;
  suppressed: boolean;
};

export class ApiError extends Error {
  status: number;
  detail: string;
  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export type Visibility = "public_campus" | "aggregate_only";
export type EventKind =
  | "course"
  | "project"
  | "internship"
  | "job"
  | "honor"
  | "certification"
  | "higher_study"
  | "other_outcome";
export type Channel = "on_campus" | "off_campus" | "ppo" | "referral";
export type Verification =
  | "self_reported"
  | "peer_vouched"
  | "staff_verified"
  | "document_verified";
export type ConsentPurpose = "profile_storage" | "public_campus_listing";

export type PersonOut = {
  id: number;
  display_name: string;
  batch_year: number;
  branch_code: string;
  visibility: Visibility;
};

export type Me = {
  account: { email: string; role: string };
  person: PersonOut | null;
};

export type ProfileCreate = {
  display_name: string;
  batch_year: number;
  branch_code: string;
  visibility: Visibility;
  consent_profile_storage: true;
  consent_public_listing?: boolean;
};

export type ProfilePatch = {
  display_name?: string | null;
  visibility?: Visibility | null;
  consent_public_listing?: boolean | null;
};

export type ConsentOut = {
  purpose: ConsentPurpose;
  policy_version: string;
  granted_at: string;
  withdrawn_at: string | null;
};

export type EventIn = {
  kind: EventKind;
  name?: string | null;
  org_name?: string | null;
  title?: string | null;
  semester?: number | null;
  start_date?: string | null;
  end_date?: string | null;
  skills?: string[];
  channel?: Channel | null;
};

export type EventOut = {
  id: number;
  kind: EventKind;
  name: string | null;
  org_name: string | null;
  title: string | null;
  semester: number | null;
  start_date: string | null;
  end_date: string | null;
  skills: string[];
  channel: Channel | null;
  verification: Verification;
};

export async function parseError(res: Response): Promise<ApiError> {
  let detail = `Request failed (${res.status})`;
  try {
    const body = await res.json();
    if (typeof body?.detail === "string") {
      detail = body.detail;
    } else if (Array.isArray(body?.detail)) {
      const msgs = body.detail
        .map((d: { msg?: string }) => d?.msg)
        .filter(Boolean);
      if (msgs.length > 0) detail = msgs.join("; ");
    }
  } catch {
    // non-JSON body: keep the generic message
  }
  return new ApiError(res.status, detail);
}

// Client-side calls: same-origin relative URLs (proxied by next.config rewrites).
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    cache: "no-store",
    credentials: "same-origin",
    ...init,
  });
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function postJson<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function postTwins(q: TwinQuery): Promise<TwinsResult> {
  return postJson("/api/twins", q);
}

export async function requestLink(email: string): Promise<void> {
  await postJson("/api/auth/request-link", { email });
}

export function previewLink(token: string): Promise<{ email_masked: string }> {
  return request(`/api/auth/preview?token=${encodeURIComponent(token)}`);
}

export function verifyLink(token: string): Promise<{ redirect: string }> {
  return postJson("/api/auth/verify", { token });
}

export async function logout(): Promise<void> {
  await request("/api/auth/logout", { method: "POST" });
}
