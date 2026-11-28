import fs from "node:fs";
import path from "node:path";
import { OUTBOX_DIR } from "./outbox";

const LINK_RE = /https?:\/\/\S+\/auth\/verify\?token=[\w-]+/;

function newestLink(email: string): string | null {
  if (!fs.existsSync(OUTBOX_DIR)) return null;
  const files = fs
    .readdirSync(OUTBOX_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const p = path.join(OUTBOX_DIR, f);
      return { p, t: fs.statSync(p).mtimeMs };
    })
    .sort((a, b) => b.t - a.t);
  for (const { p } of files) {
    try {
      const mail = JSON.parse(fs.readFileSync(p, "utf8")) as {
        to: string;
        body: string;
      };
      if (mail.to === email) {
        const m = LINK_RE.exec(mail.body);
        if (m) return m[0];
      }
    } catch {
      // file still being written; try again on the next poll
    }
  }
  return null;
}

/** Poll the file outbox (up to ~10 s) for the newest sign-in link sent to `email`. */
export async function latestLink(email: string): Promise<string> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const link = newestLink(email);
    if (link) return link;
    if (Date.now() > deadline)
      throw new Error(`no sign-in email for ${email} in ${OUTBOX_DIR}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}
