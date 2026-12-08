import { KIND_BG, KIND_TOKEN, KINDS } from "@/lib/kinds";
import { kindColor } from "@/lib/constellation";
import { tokens } from "@/lib/tokens";

describe("kind colours", () => {
  it("the swatch class and the graph colour come from the same chart token", () => {
    for (const k of KINDS) {
      expect(KIND_BG[k]).toBe(`bg-${KIND_TOKEN[k]}`);
      expect(kindColor(k, "light")).toBe(tokens.light[KIND_TOKEN[k]]);
    }
  });
});
