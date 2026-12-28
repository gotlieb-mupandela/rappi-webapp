/**
 * RAPPI's FNB account for EFT payments, shown on invoices and in EFT instructions.
 * Set EFT_ACCOUNT_NUMBER and EFT_BRANCH_CODE (Vercel env) to switch EFT on.
 * Returns null until the account number is set, so nothing shows a half-filled panel.
 */
export type BankDetails = {
  bank: string;
  accountName: string;
  accountNumber: string;
  branchCode: string;
  accountType: string;
  swift: string;
};

function env(name: string) {
  return (process.env[name] || "").trim();
}

export function eftBankDetails(): BankDetails | null {
  const accountNumber = env("EFT_ACCOUNT_NUMBER");
  if (!accountNumber) return null;
  return {
    bank: env("EFT_BANK_NAME") || "First National Bank (FNB) Namibia",
    accountName: env("EFT_ACCOUNT_NAME") || "RAPPI Investments CC",
    accountNumber,
    branchCode: env("EFT_BRANCH_CODE"),
    accountType: env("EFT_ACCOUNT_TYPE") || "Cheque",
    swift: env("EFT_SWIFT") || "FIRNNANX",
  };
}

/** Plain-text lines for emails, chat replies and PDFs. */
export function bankDetailLines(bank: BankDetails, reference: string): string[] {
  return [
    `Bank: ${bank.bank}`,
    `Account name: ${bank.accountName}`,
    `Account number: ${bank.accountNumber}`,
    bank.branchCode ? `Branch code: ${bank.branchCode}` : "",
    `Account type: ${bank.accountType}`,
    bank.swift ? `SWIFT: ${bank.swift}` : "",
    `Payment reference: ${reference}`,
  ].filter(Boolean);
}
