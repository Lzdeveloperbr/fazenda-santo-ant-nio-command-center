import { describe, expect, it } from "vitest";
import { fmtDec, fmtNum } from "@/lib/farm";

describe("números no jeito brasileiro", () => {
  it("usa vírgula decimal", () => {
    expect(fmtDec(24.5)).toBe("24,5");
    expect(fmtDec(12.345, 2)).toBe("12,35");
    expect(fmtDec(-1.25, 1)).toBe("-1,3");
    expect(fmtNum(6.2)).toBe("6,2");
    expect(fmtNum(1.455)).toBe("1,46");
    expect(fmtNum(7)).toBe("7");
  });
});
