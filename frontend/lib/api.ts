const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { cache: "no-store", ...init });
  if (!res.ok) {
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
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as T;
}

export function getRoles(branch: string): Promise<RoleSummary[]> {
  return request(`/api/branches/${encodeURIComponent(branch)}/roles`);
}

export function getPathway(
  branch: string,
  role: string,
  verifiedOnly = false,
): Promise<PathwayResult> {
  const qs = verifiedOnly ? "?verified_only=true" : "";
  return request(
    `/api/branches/${encodeURIComponent(branch)}/roles/${encodeURIComponent(role)}/pathway${qs}`,
  );
}

export function postTwins(q: TwinQuery): Promise<TwinsResult> {
  return request("/api/twins", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(q),
  });
}
