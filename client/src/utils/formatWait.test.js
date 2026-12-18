import { describe, it, expect } from "vitest";
import { formatEstimatedWait, formatEstimatedWaitLong } from "./formatWait";

describe("formatEstimatedWait", () => {
  it("never shows 0 min for a waiting token", () => {
    expect(formatEstimatedWait(0)).toBe("<1 min");
    expect(formatEstimatedWaitLong(0)).toBe("<1 minute");
  });

  it("shows — for missing or invalid estimates", () => {
    expect(formatEstimatedWait(null)).toBe("—");
    expect(formatEstimatedWait(undefined)).toBe("—");
    expect(formatEstimatedWait("soon")).toBe("—");
    expect(formatEstimatedWait(-3)).toBe("—");
  });

  it("formats real estimates", () => {
    expect(formatEstimatedWait(1)).toBe("1 min");
    expect(formatEstimatedWait(20)).toBe("20 min");
    expect(formatEstimatedWaitLong(1)).toBe("1 minute");
    expect(formatEstimatedWaitLong(20)).toBe("20 minutes");
  });
});
