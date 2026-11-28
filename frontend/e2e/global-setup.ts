import fs from "node:fs";
import { OUTBOX_DIR } from "./outbox";

export default function globalSetup() {
  fs.rmSync(OUTBOX_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUTBOX_DIR, { recursive: true });
}
