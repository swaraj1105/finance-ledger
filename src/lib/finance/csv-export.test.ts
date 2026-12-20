import { describe, expect, it } from "vitest";
import {
  neutralizeSpreadsheetFormula,
  serializeCsvField,
} from "./csv-export";

describe("CSV formula injection protection", () => {
  it("prefixes unsafe text values and keeps signed numeric amounts unchanged", () => {
    for (const prefix of ["=", "+", "-", "@", "\t", "\r"]) {
      expect(neutralizeSpreadsheetFormula(`${prefix}value`)).toBe(
        `'${prefix}value`,
      );
    }
    expect(serializeCsvField("-123.45")).toBe('"-123.45"');
    expect(serializeCsvField("-123.45", true)).toBe('"\'-123.45"');
    expect(serializeCsvField('text "with",comma', true)).toBe(
      '"text ""with"",comma"',
    );
  });
});
