import { describe, expect, it } from "vitest";
import { payoutAccountDetailsSchema } from "./payout-account";

// What the add-account form sends: every box, empty or not.
const mpesa = {
  method: "MPESA",
  holder: "OWN",
  accountName: "  Wanjiru Kamau ",
  mpesaNumber: "0712 345 678",
  bankName: "",
  bankAccountNumber: "",
  justification: "",
};
const bank = {
  ...mpesa,
  method: "BANK",
  mpesaNumber: "",
  bankName: " Equity Bank ",
  bankAccountNumber: "0123-456 789",
};

function problems(input: unknown): Record<string, string> {
  const result = payoutAccountDetailsSchema.safeParse(input);
  if (result.success) return {};
  const found: Record<string, string> = {};
  for (const issue of result.error.issues) {
    found[String(issue.path[0])] ??= issue.message;
  }
  return found;
}

describe("payoutAccountDetailsSchema", () => {
  it("accepts an M-Pesa number and tidies it", () => {
    const result = payoutAccountDetailsSchema.parse(mpesa);
    expect(result).toEqual({
      method: "MPESA",
      holder: "OWN",
      accountName: "Wanjiru Kamau",
      mpesaNumber: "+254712345678",
    });
  });

  it("accepts a bank account and tidies it", () => {
    const result = payoutAccountDetailsSchema.parse(bank);
    expect(result).toMatchObject({
      method: "BANK",
      bankName: "Equity Bank",
      bankAccountNumber: "0123456789",
    });
    expect(result).not.toHaveProperty("mpesaNumber");
  });

  it("asks for the name on the account", () => {
    expect(problems({ ...mpesa, accountName: " " })).toEqual({
      accountName: "Enter the name on the account",
    });
  });

  it("asks for a Kenyan number on an M-Pesa account", () => {
    expect(problems({ ...mpesa, mpesaNumber: "0612 345 678" })).toEqual({
      mpesaNumber: "Enter a Kenyan M-Pesa number, like 0712 345 678",
    });
  });

  it("asks for the bank and a plausible account number", () => {
    expect(
      problems({ ...bank, bankName: "", bankAccountNumber: "12345" }),
    ).toEqual({
      bankName: "Enter the name of the bank",
      bankAccountNumber: "A bank account number is 6 to 20 digits",
    });
  });

  it("asks someone else's account to be explained", () => {
    expect(
      problems({ ...mpesa, holder: "THIRD_PARTY", justification: "It is." }),
    ).toHaveProperty("justification");
    expect(
      payoutAccountDetailsSchema.parse({
        ...mpesa,
        holder: "THIRD_PARTY",
        justification: "The hospital's account for the surgery bill.",
      }).justification,
    ).toBe("The hospital's account for the surgery bill.");
  });

  it("does not keep a justification for the person's own account", () => {
    const result = payoutAccountDetailsSchema.parse({
      ...mpesa,
      justification: "left over from a previous choice",
    });
    expect(result).not.toHaveProperty("justification");
  });

  // The form shows every problem at once. A missing name must not hide a
  // wrong number, or the person would fix one and meet the next.
  it("reports every problem at once, whatever else is wrong", () => {
    expect(
      problems({
        ...mpesa,
        holder: "THIRD_PARTY",
        accountName: "",
        mpesaNumber: "123",
        justification: "",
      }),
    ).toEqual({
      accountName: "Enter the name on the account",
      mpesaNumber: "Enter a Kenyan M-Pesa number, like 0712 345 678",
      justification: expect.stringContaining("Explain why"),
    });
    expect(
      problems({
        ...bank,
        accountName: "",
        bankName: "",
        bankAccountNumber: "",
      }),
    ).toEqual({
      accountName: "Enter the name on the account",
      bankName: "Enter the name of the bank",
      bankAccountNumber: "A bank account number is 6 to 20 digits",
    });
  });
});
