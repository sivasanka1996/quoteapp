import { describe, it, expect } from "vitest";
import {
  blankLine, toLineInput, discountFieldValue, finalPriceFieldValue,
  discountPatch, finalPricePatch, finalPriceOf, applyBlanket,
} from "./lineHelpers";
import { calcLine } from "../calc/engine";
import { type UILine } from "../types";

const line = (p: Partial<UILine>): UILine => ({ ...blankLine(), ...p });

describe("simplified price entry", () => {
  it("new line with only a list price sells at list", () => {
    const l = line({ sellList: "500" });
    expect(finalPriceOf(l)).toBe(500);
    expect(finalPriceFieldValue(l)).toBe("500");
    expect(discountFieldValue(l)).toBe("");
  });

  it("typing a discount derives the final price", () => {
    const l = line({ sellList: "500", ...discountPatch("20") });
    expect(discountFieldValue(l)).toBe("20");
    expect(finalPriceFieldValue(l)).toBe("400");
  });

  it("typing a final price derives the discount", () => {
    const l = line({ sellList: "500", ...finalPricePatch("425") });
    expect(finalPriceFieldValue(l)).toBe("425");
    expect(discountFieldValue(l)).toBe("15");
  });

  it("final price without a list price shows no discount", () => {
    const l = line(finalPricePatch("90"));
    expect(finalPriceOf(l)).toBe(90);
    expect(discountFieldValue(l)).toBe("");
  });

  it("old two-step sell discount shows the effective discount", () => {
    const l = line({ sellMode: "discount", sellList: "1000", sellDisc1: "10", sellDisc2: "10" });
    expect(finalPriceFieldValue(l)).toBe("810");
    expect(discountFieldValue(l)).toBe("19");
  });

  it("typing a discount clears an old extra discount", () => {
    expect(discountPatch("5")).toMatchObject({ sellDisc1: "5", sellDisc2: "" });
  });
});

describe("GST toggle", () => {
  it("GST off → zero GST, line % kept", () => {
    const l = line({ qty: "2", sellList: "100", gstPct: "18" });
    expect(calcLine(toLineInput(l, true)).gstAmount).toBe(36);
    expect(calcLine(toLineInput(l, false)).gstAmount).toBe(0);
    expect(calcLine(toLineInput(l, false)).lineCustomerTotal).toBe(200);
  });
});

describe("blanket discount", () => {
  it("skips lines without a list price", () => {
    expect(applyBlanket(line(finalPricePatch("90")), "10")).toEqual({});
    expect(applyBlanket(line({ sellList: "100" }), "10")).toMatchObject({ sellMode: "discount", sellDisc1: "10" });
  });
});
