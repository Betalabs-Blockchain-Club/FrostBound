import { describe, expect, it } from "vitest";
import {
  formatWeiAsPol,
  snowflakesToWei,
  validateCreateQuotePayload,
} from "./market.js";

describe("market & purchase quote contracts (FB-23)", () => {
  it("converts Snowflakes units to canonical integer wei and formats POL safely", () => {
    expect(snowflakesToWei(1)).toBe("5000000000000000");
    expect(snowflakesToWei(5)).toBe("25000000000000000");
    expect(formatWeiAsPol("5000000000000000")).toBe("0.005");
    expect(formatWeiAsPol("50000000000000000")).toBe("0.050");
  });

  it("rejects client-supplied amounts, recipients, or references in quote requests", () => {
    expect(
      validateCreateQuotePayload({ itemId: "snowflake_ornament" }),
    ).toEqual({
      valid: true,
      data: { itemId: "snowflake_ornament" },
    });

    expect(
      validateCreateQuotePayload({
        itemId: "snowflake_ornament",
        amountWei: "1",
      }).valid,
    ).toBe(false);

    expect(
      validateCreateQuotePayload({
        itemId: "snowflake_ornament",
        recipientAddress: "0x000000000000000000000000000000000000dead",
      }).valid,
    ).toBe(false);
  });
});
