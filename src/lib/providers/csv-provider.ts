import { computeCsvFingerprint } from "@/lib/finance/ledger";
import { parseDecimalToMinor } from "@/lib/finance/money";
import type { ProviderTransaction } from "./types";

export interface CsvColumnMapping {
  date: string;
  description: string;
  amount?: string;
  debit?: string;
  credit?: string;
  dateFormat?: "DD/MM/YYYY" | "DD-MM-YYYY" | "YYYY-MM-DD";
  invertSign?: boolean;
}

export interface CsvTransaction extends ProviderTransaction {
  rowNumber: number;
  fingerprint: string;
}

export interface CsvParseError {
  rowNumber: number;
  message: string;
}

export interface CsvParseResult {
  transactions: CsvTransaction[];
  errors: CsvParseError[];
  duplicates: Array<{ rowNumber: number; fingerprint: string }>;
  headers: string[];
}

function parseCsvRows(contents: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < contents.length; index += 1) {
    const character = contents[index]!;
    if (quoted) {
      if (character === '"') {
        if (contents[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += character;
      }
      continue;
    }

    if (character === '"') {
      if (field.length !== 0) throw new TypeError("Unexpected quote in CSV field");
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && contents[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  if (quoted) throw new TypeError("Unclosed quoted CSV field");
  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  return rows;
}

export function parseCsvHeaders(contents: string): string[] {
  const rows = parseCsvRows(contents);
  if (rows.length === 0) throw new TypeError("CSV file is empty");
  const headers = rows[0]!.map((header) => header.trim().replace(/^\uFEFF/, ""));
  if (headers.some((header) => !header)) {
    throw new TypeError("CSV headers cannot be empty");
  }
  if (new Set(headers.map(normalizedHeader)).size !== headers.length) {
    throw new TypeError("CSV headers must be unique");
  }
  return headers;
}

function normalizedHeader(value: string): string {
  return value.trim().replace(/^\uFEFF/, "").toLowerCase().replace(/[\s_-]+/g, "");
}

function findHeader(headers: string[], aliases: string[]): string | undefined {
  const normalizedAliases = new Set(aliases.map(normalizedHeader));
  return headers.find((header) => normalizedAliases.has(normalizedHeader(header)));
}

function normalizeDate(
  value: string,
  dateFormat?: CsvColumnMapping["dateFormat"],
): string {
  const trimmed = value.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  const dayFirstSlash = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  const dayFirstDash = /^(\d{2})-(\d{2})-(\d{4})$/.exec(trimmed);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  let date = "";
  if ((!dateFormat || dateFormat === "YYYY-MM-DD") && iso) {
    date = `${iso[1]}-${iso[2]}-${iso[3]}`;
  } else if ((!dateFormat || dateFormat === "DD/MM/YYYY") && dayFirstSlash) {
    date = `${dayFirstSlash[3]}-${dayFirstSlash[2]}-${dayFirstSlash[1]}`;
  } else if ((!dateFormat || dateFormat === "DD-MM-YYYY") && dayFirstDash) {
    date = `${dayFirstDash[3]}-${dayFirstDash[2]}-${dayFirstDash[1]}`;
  } else if (!dateFormat && us) {
    date = `${us[3]}-${us[1]!.padStart(2, "0")}-${us[2]!.padStart(2, "0")}`;
  }
  if (!date) {
    throw new TypeError(
      "Date must match the selected format (DD/MM/YYYY, DD-MM-YYYY, or YYYY-MM-DD)",
    );
  }
  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== date
  ) {
    throw new TypeError("Date is not a valid calendar date");
  }
  return date;
}

function parseAmount(value: string): bigint {
  const trimmed = value.trim();
  const accountingNegative = /^\(.*\)$/.test(trimmed);
  const cleaned = trimmed
    .replace(/[,$£€₹\s]/g, "")
    .replace(/^\((.*)\)$/, "$1");
  if (!cleaned) throw new TypeError("Amount cannot be empty");
  const amount = parseDecimalToMinor(cleaned);
  return accountingNegative && amount > 0n ? -amount : amount;
}

function resolveMapping(
  headers: string[],
  requested?: CsvColumnMapping,
): CsvColumnMapping {
  const inferred: CsvColumnMapping = {
    date: findHeader(headers, ["date", "transaction date", "posted date"]) ?? "",
    description:
      findHeader(headers, ["description", "details", "merchant", "name", "payee"]) ?? "",
    amount: findHeader(headers, ["amount", "transaction amount", "value"]),
    debit: findHeader(headers, ["debit", "withdrawal", "outflow"]),
    credit: findHeader(headers, ["credit", "deposit", "inflow"]),
  };
  const mapping = requested ?? inferred;

  const missing = ["date", "description"].filter(
    (field) => !mapping[field as "date" | "description"],
  );
  if (!mapping.amount && !mapping.debit && !mapping.credit) {
    missing.push("amount or debit/credit");
  }
  for (const column of [
    mapping.date,
    mapping.description,
    mapping.amount,
    mapping.debit,
    mapping.credit,
  ]) {
    if (column && !headers.includes(column)) {
      missing.push(`column "${column}"`);
    }
  }
  if (missing.length > 0) {
    throw new TypeError(`CSV is missing required columns: ${missing.join(", ")}`);
  }
  return mapping;
}

function amountFromRow(
  row: string[],
  indexes: Map<string, number>,
  mapping: CsvColumnMapping,
): bigint {
  if (mapping.amount) {
    return parseAmount(row[indexes.get(mapping.amount)!] ?? "");
  }
  const debit = mapping.debit
    ? (row[indexes.get(mapping.debit)!] ?? "").trim()
    : "";
  const credit = mapping.credit
    ? (row[indexes.get(mapping.credit)!] ?? "").trim()
    : "";
  if (debit && credit) {
    throw new TypeError("A row cannot contain both a debit and a credit");
  }
  if (!debit && !credit) throw new TypeError("Debit or credit amount is required");
  const amount = parseAmount(debit || credit);
  const magnitude = amount < 0n ? -amount : amount;
  return debit ? -magnitude : magnitude;
}

export function parseCsvTransactions(
  contents: string,
  mapping?: CsvColumnMapping,
): CsvParseResult {
  const rows = parseCsvRows(contents);
  if (rows.length === 0) throw new TypeError("CSV file is empty");
  const headers = parseCsvHeaders(contents);
  const resolvedMapping = resolveMapping(headers, mapping);
  const indexes = new Map(headers.map((header, index) => [header, index]));
  const transactions: CsvTransaction[] = [];
  const errors: CsvParseError[] = [];
  const duplicates: Array<{ rowNumber: number; fingerprint: string }> = [];
  const seen = new Set<string>();

  for (const [index, row] of rows.slice(1).entries()) {
    const rowNumber = index + 2;
    try {
      if (row.length !== headers.length) {
        throw new TypeError("Row has a different number of values than the header");
      }
      const date = normalizeDate(
        row[indexes.get(resolvedMapping.date)!] ?? "",
        resolvedMapping.dateFormat,
      );
      const merchantName = (row[indexes.get(resolvedMapping.description)!] ?? "").trim();
      if (!merchantName) throw new TypeError("Description cannot be empty");
      const parsedAmount = amountFromRow(row, indexes, resolvedMapping);
      const amountMinor = resolvedMapping.invertSign
        ? -parsedAmount
        : parsedAmount;
      const fingerprint = computeCsvFingerprint(
        `${date}\n${merchantName.trim().toLowerCase()}\n${amountMinor.toString()}`,
      );
      if (seen.has(fingerprint)) {
        duplicates.push({ rowNumber, fingerprint });
        continue;
      }
      seen.add(fingerprint);
      transactions.push({
        externalId: fingerprint,
        accountExternalId: "csv-default-account",
        pendingTransactionId: null,
        amountMinor,
        currency: "INR",
        authorizedDate: date,
        postedDate: date,
        merchantName,
        status: "posted",
        rowNumber,
        fingerprint,
      });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      errors.push({ rowNumber, message: error.message });
    }
  }
  return { transactions, errors, duplicates, headers };
}
