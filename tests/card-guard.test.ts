import { describe, expect, it } from "vitest";
import { findCardNumbers, forbiddenLabel, luhnValid, riskyLabel } from "@/lib/card-guard";

describe("card guard", () => {
  it("validates Luhn checksums", () => {
    expect(luhnValid("4111111111111111")).toBe(true);
    expect(luhnValid("4111111111111112")).toBe(false);
    expect(luhnValid("5500 0000 0000 0004".replace(/ /g, ""))).toBe(true);
  });

  it.each([
    ["my card 4111 1111 1111 1111 exp 12/28", ["•••• 1111"]],
    ["amex 3782-822463-10005", ["•••• 0005"]],
    ["mastercard 5500000000000004.", ["•••• 0004"]],
  ])("finds card numbers in %s", (text, expected) => {
    expect(findCardNumbers(text)).toEqual(expected);
  });

  it.each([
    "NIC 199912345678", // 12 digits: too short for a card
    "Policy 4111111111111112", // fails Luhn
    "Account 0000000000000000", // repeated digit
    "Phone +94 77 123 4567",
    "",
  ])("ignores %s", (text) => {
    expect(findCardNumbers(text)).toEqual([]);
  });

  it("forbids CVV/OTP labels and flags PIN/password labels", () => {
    expect(forbiddenLabel("CVV")).toBe(true);
    expect(forbiddenLabel("Card CVC2")).toBe(true);
    expect(forbiddenLabel("OTP")).toBe(true);
    expect(forbiddenLabel("Policy No.")).toBe(false);
    expect(riskyLabel("ATM PIN")).toBe(true);
    expect(riskyLabel("Online banking password")).toBe(true);
    expect(riskyLabel("TIN")).toBe(false);
    expect(riskyLabel("Spinner")).toBe(false);
  });
});
