"use client";

import dynamic from "next/dynamic";

/**
 * Staff section 07 in its own chunk, so the staff console's first load stays
 * in budget. Still server-rendered; the chunk loads to hydrate it.
 */
export const StaffProctorsLazy = dynamic(() =>
  import("@/components/StaffProctors").then((m) => m.StaffProctors),
);
