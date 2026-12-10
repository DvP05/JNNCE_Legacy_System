"use client";

import dynamic from "next/dynamic";

/**
 * My path in its own chunk: only current students get it, so nobody else
 * downloads it. Still server-rendered; the chunk loads to hydrate it.
 */
export const MyPathLazy = dynamic(() => import("@/components/MyPath").then((m) => m.MyPath));
