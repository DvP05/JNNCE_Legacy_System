import type { ConstellationResult } from "@/lib/api";

/** A small constellation: one of each kind, plus a second role and skill. */
export const constellation: ConstellationResult = {
  branch_code: "CSE",
  nodes: [
    { id: "role:software-engineer", kind: "role", key: "software-engineer", name: "Software Engineer", people: 40, href: "/roles/software-engineer" },
    { id: "skill:python", kind: "skill", key: "python", name: "Python", people: 38, href: null },
    { id: "course:dbms", kind: "course", key: "dbms", name: "DBMS", people: 30, href: null },
    { id: "company:infosys", kind: "company", key: "infosys", name: "Infosys", people: 22, href: null },
    { id: "project_domain:web", kind: "project_domain", key: "web", name: "Web Development", people: 18, href: null },
    { id: "role:ml-engineer", kind: "role", key: "ml-engineer", name: "ML Engineer", people: 12, href: "/roles/ml-engineer" },
    { id: "skill:sql", kind: "skill", key: "sql", name: "SQL", people: 9, href: null },
  ],
  edges: [
    { source: "role:software-engineer", target: "skill:python", people: 20 },
    { source: "course:dbms", target: "role:software-engineer", people: 14 },
    { source: "company:infosys", target: "role:software-engineer", people: 25 },
    { source: "project_domain:web", target: "role:software-engineer", people: 6 },
    { source: "role:ml-engineer", target: "skill:python", people: 11 },
    { source: "course:dbms", target: "skill:sql", people: 8 },
  ],
  hidden_edges: 12,
  suppressed: false,
};
