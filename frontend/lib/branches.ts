// The pilot branch. `code` is an opaque key (API paths, DB rows); name/short are what people see.
// TODO: fetch from the API once more than one branch is seeded (only this one exists today).
export const PILOT_BRANCH = {
  code: "CSE",
  name: "Computer Science and Engineering (Data Science)",
  short: "CSE (Data Science)",
} as const;

export const BRANCHES: { code: string; name: string }[] = [{ code: PILOT_BRANCH.code, name: PILOT_BRANCH.name }];

/** What people see for a branch code; unknown codes pass through. */
export function branchLabel(code: string): string {
  return code === PILOT_BRANCH.code ? PILOT_BRANCH.short : code;
}
