import { PILOT_BRANCH } from "@/lib/branches";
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

export type ExplainerOut = {
  id: number;
  role_key: string;
  author_label: string;
  body: string;
  published_at: string;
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
  explainers: ExplainerOut[];
};

export type RoleSummary = {
  key: string;
  name: string;
  people: number | null;
};

/** River of Paths. Stage 1 = first project area, 2 = first internship segment, 3 = first outcome. */
export type RiverNode = {
  id: string;
  stage: 1 | 2 | 3;
  label: string;
  people: number;
  /** Only on stage-3 role nodes. */
  role_key: string | null;
};

export type RiverLink = { source: string; target: string; people: number };

export type RiverResult = {
  branch_code: string;
  /** Retained people only (never the branch population). null when suppressed. */
  total_people: number | null;
  nodes: RiverNode[];
  links: RiverLink[];
  hidden_links: number;
  suppressed: boolean;
  highlight_role_key: string | null;
};

/** Legacy Constellation (/explore). Every count is a number of seniors, each >= K. */
export type ConstellationKind = "role" | "course" | "skill" | "company" | "project_domain";

export type ConstellationNode = {
  /** "<kind>:<key>" */
  id: string;
  kind: ConstellationKind;
  key: string;
  name: string;
  people: number;
  /** "/roles/<key>" for roles only. */
  href: string | null;
};

/** Two nodes shared by `people` seniors. */
export type ConstellationEdge = { source: string; target: string; people: number };

export type ConstellationResult = {
  branch_code: string;
  nodes: ConstellationNode[];
  edges: ConstellationEdge[];
  hidden_edges: number;
  suppressed: boolean;
};

export type EntityKind =
  | "course"
  | "skill"
  | "company"
  | "role"
  | "project_domain"
  | "honor_type"
  | "certification"
  | "program";

/** A safe-vocabulary entity (search / top-entities). people is null below K_MIN. */
export type SearchHit = {
  kind: EntityKind;
  key: string;
  name: string;
  people: number | null;
  href: string | null;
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
  /** True while a claim awaits staff approval: the record is read-only. */
  claim_pending: boolean;
  /** A current student (batch year this year or later): gets My path. */
  is_student?: boolean;
  /** The account's email is on the department's proctor sheet. */
  is_proctor?: boolean;
};

export type ProfileCreate = {
  display_name: string;
  batch_year: number;
  branch_code: string;
  visibility: Visibility;
  consent_profile_storage: true;
  confirm_adult: true;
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
        .map((d: { msg?: string }) => d?.msg?.replace(/^Value error, /, ""))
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

/** Kinds /api/search can return: the Constellation's five. */
export type SearchKind = ConstellationKind;

/** Safe-vocabulary search (q must be 1-60 chars after trimming; callers send >= 2). */
export function search(
  q: string,
  { kinds, limit = 10, signal }: { kinds?: readonly SearchKind[]; limit?: number; signal?: AbortSignal } = {},
): Promise<SearchHit[]> {
  const qs = new URLSearchParams({ q, branch_code: PILOT_BRANCH.code, limit: String(limit) });
  if (kinds?.length) qs.set("kinds", kinds.join(","));
  return request(`/api/search?${qs}`, { signal });
}

export function postTwins(q: TwinQuery): Promise<TwinsResult> {
  return postJson("/api/twins", q);
}

export async function requestLink(email: string): Promise<void> {
  await postJson("/api/auth/request-link", { email });
}

export function previewLink(token: string): Promise<{ email_masked: string }> {
  return postJson("/api/auth/preview", { token });
}

export function verifyLink(token: string): Promise<{ redirect: string }> {
  return postJson("/api/auth/verify", { token });
}

export async function logout(): Promise<void> {
  await request("/api/auth/logout", { method: "POST" });
}

export function createProfile(body: ProfileCreate): Promise<PersonOut> {
  return postJson("/api/me/profile", body);
}

export function updateProfile(body: ProfilePatch): Promise<PersonOut> {
  return request("/api/me/profile", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function listEvents(): Promise<EventOut[]> {
  return request("/api/me/events");
}

export function addEvent(body: EventIn): Promise<EventOut> {
  return postJson("/api/me/events", body);
}

export function updateEvent(id: number, body: EventIn): Promise<EventOut> {
  return request(`/api/me/events/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function deleteEvent(id: number): Promise<void> {
  await request(`/api/me/events/${id}`, { method: "DELETE" });
}

/** Fetches the user's data export and saves it as legacy-export.json. */
export async function exportData(): Promise<void> {
  const res = await fetch("/api/me/export", {
    cache: "no-store",
    credentials: "same-origin",
  });
  if (!res.ok) throw await parseError(res);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = "legacy-export.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function deleteAccount(confirmEmail: string): Promise<void> {
  await request("/api/me", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirm: confirmEmail }),
  });
}

export type TrustVia = "seed" | "import" | "staff" | "vouch";

export type TrustOut = {
  counted: boolean;
  via: TrustVia | null;
  vouches_received: number;
  vouches_given: number;
  open_links: number;
};

export type VouchLinkOut = { url: string; expires_at: string };
export type PersonPreview = {
  display_name: string;
  batch_year: number;
  branch_code: string;
};
export type ClaimPreview = PersonPreview & { events: number; needs_usn: boolean };
export type VouchGiven = {
  vouch_id: number;
  display_name: string;
  batch_year: number;
  created_at: string;
};
export type ClaimConfirm = {
  token: string;
  consent_profile_storage: true;
  confirm_adult: true;
  visibility: Visibility;
  consent_public_listing?: boolean;
  usn: string | null;
};
export type ClaimConfirmOut = { status: "claimed" | "pending"; person: PersonOut };

export function getTrust(): Promise<TrustOut> {
  return request("/api/me/trust");
}

export function createVouchLink(): Promise<VouchLinkOut> {
  return postJson("/api/me/vouch-links", {});
}

export function previewVouch(token: string): Promise<PersonPreview> {
  return postJson("/api/vouch/preview", { token });
}

export function confirmVouch(token: string): Promise<{ status: string }> {
  return postJson("/api/vouch/confirm", { token });
}

export function listVouchesGiven(): Promise<VouchGiven[]> {
  return request("/api/me/vouches-given");
}

export async function withdrawVouch(id: number): Promise<void> {
  await request(`/api/me/vouches-given/${id}`, { method: "DELETE" });
}

export function previewClaim(token: string): Promise<ClaimPreview> {
  return postJson("/api/claim/preview", { token });
}

export function confirmClaim(body: ClaimConfirm): Promise<ClaimConfirmOut> {
  return postJson("/api/claim/confirm", body);
}

/** Human-readable message for an unknown thrown value (API detail when available). */
export function errorMessage(e: unknown, fallback: string): string {
  return e instanceof ApiError && e.detail ? e.detail : fallback;
}

export type StaffState = "pending" | "verified" | "all";
export type StaffPerson = {
  person_id: number;
  display_name: string;
  batch_year: number;
  branch_code: string;
  origin: "seed" | "import" | "self_service";
  email: string | null;
  counted: boolean;
  via: TrustVia | null;
  created_at: string;
};
export type ExplainerStatus = "pending" | "published" | "rejected";
export type RoleOption = { role_key: string; role_name: string };
export type MyExplainer = {
  id: number;
  role_key: string;
  role_name: string;
  body: string;
  status: ExplainerStatus;
  created_at: string;
  decided_at: string | null;
};
export type StaffExplainer = MyExplainer & {
  author_person_id: number;
  author_display_name: string;
  author_batch_year: number;
  email: string | null;
};

export function listStaffPeople(state: StaffState): Promise<StaffPerson[]> {
  return request(`/api/staff/people?state=${state}`);
}

export function verifyPerson(id: number): Promise<StaffPerson> {
  return postJson(`/api/staff/people/${id}/verify`, {});
}

export function unverifyPerson(id: number): Promise<StaffPerson> {
  return postJson(`/api/staff/people/${id}/unverify`, {});
}

export function createClaimLink(id: number): Promise<VouchLinkOut> {
  return postJson(`/api/staff/people/${id}/claim-link`, {});
}

export type ClaimRequest = {
  id: number;
  person_id: number;
  display_name: string;
  batch_year: number;
  claimant_email: string;
  send_mode: "email" | "shared";
  usn_matched: boolean;
  email_matched: boolean;
  created_at: string;
};

export function listClaimRequests(): Promise<ClaimRequest[]> {
  return request("/api/staff/claims?status=pending");
}

export async function approveClaim(id: number): Promise<void> {
  await postJson(`/api/staff/claims/${id}/approve`, {});
}

export async function rejectClaim(id: number): Promise<void> {
  await postJson(`/api/staff/claims/${id}/reject`, {});
}

export async function publishExplainer(id: number): Promise<void> {
  await postJson(`/api/staff/explainers/${id}/publish`, {});
}

export async function rejectExplainer(id: number): Promise<void> {
  await postJson(`/api/staff/explainers/${id}/reject`, {});
}

export function listExplainerRoles(): Promise<RoleOption[]> {
  return request("/api/me/explainer-roles");
}

export function listMyExplainers(): Promise<MyExplainer[]> {
  return request("/api/me/explainers");
}

export function writeExplainer(
  role_key: string,
  body: string,
): Promise<MyExplainer> {
  return postJson("/api/me/explainers", { role_key, body });
}

export async function deleteExplainer(id: number): Promise<void> {
  await request(`/api/me/explainers/${id}`, { method: "DELETE" });
}

// ---------------------------------------------------------------- pilot (staff)

/** One problem in an uploaded sheet; row is the spreadsheet row number. */
export type RowError = { sheet: string; row: number; column: string | null; message: string };

export type ImportPreview = {
  new: number;
  updated: number;
  unchanged: number;
  skipped_claimed: number;
  skipped_erased: number;
  /** Rows held back because they (or their person) have errors. */
  skipped_errors: number;
  errors: RowError[];
  /** Vocabulary names this import would add, by kind. */
  new_vocabulary: Record<string, string[]>;
};

export type ImportTemplate =
  | "legacy-import-template.xlsx"
  | "people.csv"
  | "events.csv"
  | "sample-people.csv"
  | "sample-events.csv";

export function importTemplateUrl(name: ImportTemplate): string {
  return `/api/staff/import/template/${name}`;
}

function postFiles<T>(path: string, files: File[]): Promise<T> {
  const body = new FormData();
  for (const f of files) body.append("files", f);
  // No Content-Type: the browser sets the multipart boundary.
  return request<T>(path, { method: "POST", body });
}

/** Dry run: nothing is written. One .xlsx, or one or two .csv files. */
export function previewImport(files: File[]): Promise<ImportPreview> {
  return postFiles("/api/staff/import/preview", files);
}

export function commitImport(files: File[]): Promise<ImportPreview> {
  return postFiles("/api/staff/import/commit", files);
}

export type InviteState = "not_invited" | "queued" | "invited" | "failed" | "pending" | "claimed";

export type InviteRow = {
  person_id: number;
  display_name: string;
  batch_year: number;
  has_email: boolean;
  state: InviteState;
  invited_at: string | null;
  attempts: number;
  last_error: string | null;
};

export type InviteFilter = { batch_year?: number | null; state?: InviteState | null };

export function listInvites(params: InviteFilter = {}): Promise<InviteRow[]> {
  const qs = new URLSearchParams();
  if (params.batch_year != null) qs.set("batch_year", String(params.batch_year));
  if (params.state) qs.set("state", params.state);
  const q = qs.toString();
  return request(`/api/staff/invites${q ? `?${q}` : ""}`);
}

export type SendResult = { queued: number; skipped_no_email: number; skipped_claimed: number };

export function sendInvites(personIds: number[]): Promise<SendResult> {
  return postJson("/api/staff/invites/send", { person_ids: personIds });
}

/** Staff erase of a pre-loaded person: `confirm` must be their exact name. 409 if an account is attached. */
export async function eraseImportedPerson(personId: number, confirm: string): Promise<void> {
  await postJson(`/api/staff/people/${personId}/erase`, { confirm });
}

/** A shared-mode claim link (asks for the USN; the claim then needs staff approval). */
export function sharedLink(personId: number): Promise<{ url: string }> {
  return postJson(`/api/staff/invites/${personId}/shared-link`, {});
}

/** CSV of fresh shared links, for WhatsApp groups. A plain GET download. */
export function exportLinksUrl(batchYear?: number | null): string {
  return batchYear != null
    ? `/api/staff/invites/export.csv?batch_year=${batchYear}`
    : "/api/staff/invites/export.csv";
}

export type PilotStats = {
  imported: number;
  invited: number;
  claimed: number;
  pending_claims: number;
  public_opt_ins: number;
  signups_alumni: number;
  signups_students: number;
  signups_no_profile: number;
  weekly_active: number;
  views_7d: Record<string, number>;
  students_with_target: number;
  students_sharing: number;
  discussions_30d: number;
};

// ---------------------------------------------------------------- my path (students)

export type GapList = "courses" | "internships" | "skills" | "project_domains";

/** One row of the target role's page, marked against the student's own record. */
export type GapItem = {
  list: GapList;
  key: string;
  entity_id: number;
  name: string;
  people: number;
  share: number;
  has: boolean;
  in_roadmap: boolean;
};

/**
 * No target yet: target_role_key is null. Too few seniors on the target:
 * available is false and notice says why. Rows only ever come from the role page.
 */
export type GapRadarResult = {
  target_role_key: string | null;
  target_role_name: string | null;
  available: boolean;
  notice: string | null;
  cohort_size: number | null;
  items: GapItem[];
  gaps: GapItem[];
  top_gaps: GapItem[];
};

export type StepStatus = "planned" | "doing" | "done";

export type RoadmapStep = {
  id: number;
  title: string;
  entity_id: number | null;
  kind: string | null;
  status: StepStatus;
  note: string | null;
  position: number;
  done_at: string | null;
};

export type RoadmapCreate = { title: string; entity_id?: number | null; kind?: string | null; note?: string | null };
export type RoadmapPatch = { title?: string; status?: StepStatus; note?: string | null };

/** The USN itself is never sent back, only whether one is known and where it came from. */
export type ShareState = {
  sharing: boolean;
  usn_known: boolean;
  usn_source: "department" | "you" | null;
  proctor_name: string | null;
  notice: string | null;
};

export function getMyPath(): Promise<GapRadarResult> {
  return request("/api/me/path");
}

/** Roles with enough seniors to aim for. */
export function listTargetRoles(): Promise<RoleSummary[]> {
  return request("/api/me/path/roles");
}

export async function setTarget(role_key: string): Promise<void> {
  await request("/api/me/path/target", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role_key }),
  });
}

export function listRoadmap(): Promise<RoadmapStep[]> {
  return request("/api/me/roadmap");
}

export function addRoadmapStep(body: RoadmapCreate): Promise<RoadmapStep> {
  return postJson("/api/me/roadmap", body);
}

export function updateRoadmapStep(id: number, body: RoadmapPatch): Promise<RoadmapStep> {
  return request(`/api/me/roadmap/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** Returns the whole roadmap in its new order. */
export function moveRoadmapStep(id: number, direction: "up" | "down"): Promise<RoadmapStep[]> {
  return postJson(`/api/me/roadmap/${id}/move`, { direction });
}

export async function deleteRoadmapStep(id: number): Promise<void> {
  await request(`/api/me/roadmap/${id}`, { method: "DELETE" });
}

export function getShare(): Promise<ShareState> {
  return request("/api/me/share");
}

export function setShare(sharing: boolean, usn?: string): Promise<ShareState> {
  return request("/api/me/share", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(usn ? { sharing, usn } : { sharing }),
  });
}

// ---------------------------------------------------------------- proctors

export type MenteeFilter = "shared" | "not_shared" | "not_discussed_30d";

/**
 * One mentee as their proctor sees them. A non-sharing mentee carries only the
 * sheet's name and batch (shared false, everything else null).
 */
export type MenteeRow = {
  mentee_id: number;
  mentee_name: string;
  batch_year: number | null;
  shared: boolean;
  display_name: string | null;
  target_role_name: string | null;
  /** "Target has too few seniors yet" when the target role can't be shown. */
  target_note: string | null;
  top_gaps: GapItem[] | null;
  steps_done: number | null;
  steps_total: number | null;
  last_updated: string | null;
  last_discussed_at: string | null;
  /** Staff view only: the USN this mentee typed matches the sheet, so it can be released. */
  typed_usn_match?: boolean;
};

export type MenteeDetail = {
  row: MenteeRow;
  radar: GapRadarResult | null;
  roadmap: RoadmapStep[] | null;
};

export type ProctorSummary = { id: number; name: string; email: string; mentees: number };

export type ProctorImportResult = {
  proctors: number;
  mentees: number;
  matched_students: number;
  skipped_erased: number;
  errors: RowError[];
  /** False on a preview, and on a commit refused because rows have errors. */
  committed: boolean;
};

export type ProctorTemplate = "proctors.csv" | "sample-proctors.csv";

function filterQuery(filter?: MenteeFilter | null): string {
  return filter ? `?${new URLSearchParams({ filter })}` : "";
}

export function listProctorMentees(filter?: MenteeFilter | null): Promise<MenteeRow[]> {
  return request(`/api/proctor/mentees${filterQuery(filter)}`);
}

export function getProctorMentee(id: number): Promise<MenteeDetail> {
  return request(`/api/proctor/mentees/${id}`);
}

export async function markDiscussed(id: number): Promise<void> {
  await postJson(`/api/proctor/mentees/${id}/discussed`, {});
}

/** Detaches a sharing student from this proctor's list (409 when none is linked). */
export async function notMyMentee(id: number): Promise<void> {
  await postJson(`/api/proctor/mentees/${id}/not-mine`, {});
}

/** Staff: exactly what that proctor sees. */
export function staffProctorView(proctorId: number, filter?: MenteeFilter | null): Promise<MenteeRow[]> {
  return request(`/api/staff/proctors/${proctorId}/view${filterQuery(filter)}`);
}

export function staffProctorMentee(proctorId: number, menteeId: number): Promise<MenteeDetail> {
  return request(`/api/staff/proctors/${proctorId}/mentees/${menteeId}`);
}

export function proctorTemplateUrl(name: ProctorTemplate): string {
  return `/api/staff/proctor-import/template/${name}`;
}

export function previewProctorImport(files: File[]): Promise<ProctorImportResult> {
  return postFiles("/api/staff/proctor-import/preview", files);
}

/** Refused (committed false, nothing saved) while any row has errors. */
export function commitProctorImport(files: File[]): Promise<ProctorImportResult> {
  return postFiles("/api/staff/proctor-import/commit", files);
}

/** A student a proctor marked "Not my mentee". No USN or email. */
export type ProctorBlockOut = { person_id: number; display_name: string };

export function listProctorBlocks(proctorId: number): Promise<ProctorBlockOut[]> {
  return request(`/api/staff/proctors/${proctorId}/blocks`);
}

/** Undoes a "Not my mentee": the student matches that proctor's sheet again. */
export async function clearProctorBlock(proctorId: number, personId: number): Promise<void> {
  await request(`/api/staff/proctors/${proctorId}/blocks/${personId}`, { method: "DELETE" });
}

/** A public Legacy Card: the alumnus's own first outcome, nothing else. */
export type CardOut = {
  display_name: string;
  batch_year: number;
  branch_short: string;
  outcome_kind: "job" | "higher_study" | "other_outcome";
  role_name: string | null;
  company_name: string | null;
  program_name: string | null;
  /** Current students aiming for this role; null unless a job card with at least 5. */
  juniors: number | null;
  slug: string;
};

export type MyCardOut = {
  eligible: boolean;
  enabled: boolean;
  /** Why there is no card (ineligible only). */
  reason: string | null;
  url: string | null;
  card: CardOut | null;
};

/** Turn the card on or off. Turning it off kills the link; turning it on issues a new one. */
export function setCardEnabled(enabled: boolean): Promise<MyCardOut> {
  return request("/api/me/card", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled }),
  });
}

/** Staff: frees the USN a sharing mentee typed so the sheet's own USN can match again (409 when none). */
export async function releaseTypedUsn(proctorId: number, menteeId: number): Promise<void> {
  await postJson(`/api/staff/proctors/${proctorId}/mentees/${menteeId}/release-usn`, {});
}

export type LetterStatus = "pending" | "published" | "rejected";

export type MyLetter = {
  id: number;
  role_key: string;
  role_name: string;
  open_semester: number;
  body: string;
  status: LetterStatus;
  created_at: string;
};

export type StaffLetter = MyLetter & {
  decided_at: string | null;
  author_person_id: number;
  author_display_name: string;
  author_batch_year: number;
  email: string | null;
};

export type ReaderLetter = { id: number; open_semester: number; body: string; byline: string };

/** What a viewer sees under a role: open letters, plus a teaser or note exactly as the API words them. */
export type ReaderLetters = {
  letters: ReaderLetter[];
  teaser: string | null;
  note: string | null;
};

export function listLetterRoles(): Promise<RoleOption[]> {
  return request("/api/me/letters/roles");
}

export function writeLetter(role_key: string, open_semester: number, body: string): Promise<MyLetter> {
  return postJson("/api/me/letters", { role_key, open_semester, body });
}

export async function deleteLetter(id: number): Promise<void> {
  await request(`/api/me/letters/${id}`, { method: "DELETE" });
}

export async function publishLetter(id: number): Promise<void> {
  await postJson(`/api/staff/letters/${id}/publish`, {});
}

export async function rejectLetter(id: number): Promise<void> {
  await postJson(`/api/staff/letters/${id}/reject`, {});
}
