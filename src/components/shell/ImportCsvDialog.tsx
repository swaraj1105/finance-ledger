"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

interface ImportCsvDialogProps {
  open: boolean;
  onClose: () => void;
  onImported: (count: number) => void;
}

interface ColumnMapping {
  date: string;
  description: string;
  amount: string;
  debit: string;
  credit: string;
}

interface PreviewRow {
  rowNumber: number;
  date: string;
  description: string;
  amountMinor: string;
  duplicate: boolean;
}

interface CsvPreview {
  acceptedCount: number;
  duplicateCount: number;
  rows: PreviewRow[];
  errors: string[];
}

interface CsvPreset {
  id: string;
  name: string;
  dateColumn: string;
  descriptionColumn: string;
  amountColumn: string | null;
  debitColumn: string | null;
  creditColumn: string | null;
  dateFormat: "DD/MM/YYYY" | "DD-MM-YYYY" | "YYYY-MM-DD" | null;
  invertSign: boolean;
  defaultAccountId: string | null;
}

interface AccountOption {
  id: string;
  name: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function messageFrom(value: unknown): string {
  if (isRecord(value) && typeof value.error === "string") return value.error;
  return "The CSV request could not be completed.";
}

function normalized(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, "");
}

function inferredMapping(headers: string[]): ColumnMapping {
  const find = (aliases: string[]) =>
    headers.find((header) => aliases.includes(normalized(header))) ?? "";
  const amount = find(["amount", "transactionamount", "value"]);
  return {
    date: find(["date", "transactiondate", "posteddate"]),
    description: find(["description", "details", "merchant", "name", "payee"]),
    amount,
    debit: amount ? "" : find(["debit", "withdrawal", "outflow"]),
    credit: amount ? "" : find(["credit", "deposit", "inflow"]),
  };
}

function previewFrom(value: unknown): CsvPreview {
  if (!isRecord(value)) throw new Error("The CSV preview response was invalid.");
  const rows = Array.isArray(value.rows)
    ? value.rows.flatMap((item) => {
        if (
          isRecord(item) &&
          typeof item.rowNumber === "number" &&
          typeof item.date === "string" &&
          typeof item.description === "string" &&
          typeof item.amountMinor === "string" &&
          typeof item.duplicate === "boolean"
        ) {
          return [{
            rowNumber: item.rowNumber,
            date: item.date,
            description: item.description,
            amountMinor: item.amountMinor,
            duplicate: item.duplicate,
          }];
        }
        return [];
      })
    : [];
  const errors = Array.isArray(value.errors)
    ? value.errors.flatMap((error) => {
        if (
          isRecord(error) &&
          typeof error.rowNumber === "number" &&
          typeof error.message === "string"
        ) {
          return [`Row ${error.rowNumber}: ${error.message}`];
        }
        return typeof error === "string" ? [error] : [];
      })
    : [];
  return {
    acceptedCount: typeof value.acceptedCount === "number" ? value.acceptedCount : 0,
    duplicateCount: Array.isArray(value.duplicates) ? value.duplicates.length : 0,
    rows,
    errors,
  };
}

function presetFrom(value: unknown): CsvPreset[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      typeof item.name !== "string" ||
      typeof item.dateColumn !== "string" ||
      typeof item.descriptionColumn !== "string" ||
      typeof item.invertSign !== "boolean"
    ) {
      return [];
    }
    const dateFormat =
      item.dateFormat === "DD/MM/YYYY" ||
      item.dateFormat === "DD-MM-YYYY" ||
      item.dateFormat === "YYYY-MM-DD"
        ? item.dateFormat
        : null;
    return [{
      id: item.id,
      name: item.name,
      dateColumn: item.dateColumn,
      descriptionColumn: item.descriptionColumn,
      amountColumn: typeof item.amountColumn === "string" ? item.amountColumn : null,
      debitColumn: typeof item.debitColumn === "string" ? item.debitColumn : null,
      creditColumn: typeof item.creditColumn === "string" ? item.creditColumn : null,
      dateFormat,
      invertSign: item.invertSign,
      defaultAccountId:
        typeof item.defaultAccountId === "string" ? item.defaultAccountId : null,
    }];
  });
}

export function ImportCsvDialog({ open, onClose, onImported }: ImportCsvDialogProps) {
  const router = useRouter();
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({
    date: "",
    description: "",
    amount: "",
    debit: "",
    credit: "",
  });
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [presets, setPresets] = useState<CsvPreset[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [presetName, setPresetName] = useState("");
  const [dateFormat, setDateFormat] = useState<CsvPreset["dateFormat"]>(null);
  const [invertSign, setInvertSign] = useState(false);
  const [defaultAccountId, setDefaultAccountId] = useState("");

  useEffect(() => {
    if (!open) return;
    let active = true;
    async function loadOptions() {
      const [presetResponse, accountResponse] = await Promise.all([
        fetch("/api/imports/presets"),
        fetch("/api/accounts"),
      ]);
      if (!presetResponse.ok || !accountResponse.ok) {
        throw new Error("CSV presets or accounts could not be loaded.");
      }
      const [presetData, accountData]: [unknown, unknown] = await Promise.all([
        presetResponse.json(),
        accountResponse.json(),
      ]);
      if (!active) return;
      setPresets(presetFrom(presetData));
      setAccounts(
        Array.isArray(accountData)
          ? accountData.flatMap((item) =>
              isRecord(item) &&
              typeof item.id === "string" &&
              typeof item.name === "string"
                ? [{ id: item.id, name: item.name }]
                : [],
            )
          : [],
      );
    }
    void loadOptions().catch((error: unknown) => {
      if (active) {
        setErrorMessage(
          error instanceof Error ? error.message : "CSV presets could not be loaded.",
        );
      }
    });
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  function close() {
    setCsv("");
    setFileName("");
    setHeaders([]);
    setMapping({ date: "", description: "", amount: "", debit: "", credit: "" });
    setPreview(null);
    setErrorMessage("");
    setStatusMessage("");
    setStatusMessage("");
    setSelectedPresetId("");
    setPresetName("");
    setDateFormat(null);
    setInvertSign(false);
    setDefaultAccountId("");
    onClose();
  }

  function resetPreview() {
    setPreview(null);
    setErrorMessage("");
    setStatusMessage("");
  }

  function resetSource() {
    setHeaders([]);
    setMapping({ date: "", description: "", amount: "", debit: "", credit: "" });
    resetPreview();
  }

  function apiMapping(): Record<string, string | boolean> | undefined {
    if (!mapping.date || !mapping.description || (!mapping.amount && !mapping.debit && !mapping.credit)) {
      return undefined;
    }
    return {
      date: mapping.date,
      description: mapping.description,
      ...(mapping.amount ? { amount: mapping.amount } : {}),
      ...(mapping.debit ? { debit: mapping.debit } : {}),
      ...(mapping.credit ? { credit: mapping.credit } : {}),
      ...(dateFormat ? { dateFormat } : {}),
      ...(invertSign ? { invertSign: true } : {}),
    };
  }

  async function send(mode: "preview" | "commit"): Promise<unknown> {
    const columnMapping = apiMapping();
    const response = await fetch("/api/imports/csv", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        mode,
        csv,
        ...(columnMapping ? { mapping: columnMapping } : {}),
        ...(defaultAccountId ? { defaultAccountId } : {}),
      }),
    });
    const body: unknown = await response.json();
    if (!response.ok) {
      if (headers.length === 0 && isRecord(body) && Array.isArray(body.headers) && body.headers.every((item) => typeof item === "string")) {
        const foundHeaders = body.headers;
        setHeaders(foundHeaders);
        setMapping(inferredMapping(foundHeaders));
      }
      throw new Error(messageFrom(body));
    }
    return body;
  }

  async function handlePreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setStatusMessage("");
    setIsSubmitting(true);
    try {
      const body = await send("preview");
      if (headers.length === 0 && isRecord(body) && Array.isArray(body.headers) && body.headers.every((item) => typeof item === "string")) {
        const foundHeaders = body.headers;
        setHeaders(foundHeaders);
        setMapping(inferredMapping(foundHeaders));
      }
      const result = previewFrom(body);
      setPreview(result);
      if (result.errors.length > 0) setErrorMessage(result.errors.slice(0, 3).join(" "));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "CSV preview failed.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function commitImport() {
    setErrorMessage("");
    setIsSubmitting(true);
    try {
      const result = await send("commit");
      const importedCount =
        isRecord(result) && typeof result.importedCount === "number"
          ? result.importedCount
          : null;
      if (importedCount === null) throw new Error("The CSV import response was invalid.");
      onImported(importedCount);
      close();
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "CSV import failed.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function setColumn(field: keyof ColumnMapping, value: string) {
    setMapping((current) => {
      if (field === "amount" && value) return { ...current, amount: value, debit: "", credit: "" };
      if ((field === "debit" || field === "credit") && value) return { ...current, [field]: value, amount: "" };
      return { ...current, [field]: value };
    });
    setPreview(null);
    setErrorMessage("");
  }

  function applyPreset(id: string) {
    setSelectedPresetId(id);
    const preset = presets.find((item) => item.id === id);
    if (!preset) return;
    setMapping({
      date: preset.dateColumn,
      description: preset.descriptionColumn,
      amount: preset.amountColumn ?? "",
      debit: preset.debitColumn ?? "",
      credit: preset.creditColumn ?? "",
    });
    setDateFormat(preset.dateFormat);
    setInvertSign(preset.invertSign);
    setDefaultAccountId(preset.defaultAccountId ?? "");
    setPreview(null);
    setErrorMessage("");
  }

  async function savePreset() {
    const columnMapping = apiMapping();
    if (!columnMapping || !presetName.trim()) {
      setErrorMessage("Enter a preset name and complete the column mapping first.");
      return;
    }
    setErrorMessage("");
    setIsSubmitting(true);
    try {
      const response = await fetch("/api/imports/presets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: presetName.trim(),
          dateColumn: mapping.date,
          descriptionColumn: mapping.description,
          amountColumn: mapping.amount || null,
          debitColumn: mapping.debit || null,
          creditColumn: mapping.credit || null,
          dateFormat,
          invertSign,
          defaultAccountId: defaultAccountId || null,
        }),
      });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(messageFrom(body));
      const refresh = await fetch("/api/imports/presets");
      const values: unknown = await refresh.json();
      if (!refresh.ok) throw new Error(messageFrom(values));
      setPresets(presetFrom(values));
      setPresetName("");
      setStatusMessage("Preset saved.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Preset could not be saved.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function deletePreset() {
    if (!selectedPresetId) return;
    setErrorMessage("");
    setStatusMessage("");
    setIsSubmitting(true);
    try {
      const response = await fetch(
        `/api/imports/presets/${encodeURIComponent(selectedPresetId)}`,
        { method: "DELETE" },
      );
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(messageFrom(body));
      setPresets(presets.filter((preset) => preset.id !== selectedPresetId));
      setSelectedPresetId("");
      setStatusMessage("Preset deleted.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Preset could not be deleted.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const mappingReady = Boolean(mapping.date && mapping.description && (mapping.amount || mapping.debit || mapping.credit));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        aria-labelledby="csv-import-title"
        aria-modal="true"
        className="max-h-full w-full max-w-2xl overflow-y-auto rounded-lg border border-hairline bg-surface p-6"
        role="dialog"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.02em]" id="csv-import-title">Import CSV</h2>
            <p className="mt-1 text-sm text-secondary">Upload a statement or paste CSV text, then map its columns and preview duplicate skips.</p>
          </div>
          <button aria-label="Close CSV import" className="rounded-md px-2 py-1 text-secondary hover:bg-subtle" onClick={close} type="button">Close</button>
        </div>

        <form className="mt-5 space-y-4" onSubmit={(event) => void handlePreview(event)}>
          <label className="block space-y-2 text-sm text-secondary">
            CSV file
            <input
              accept=".csv,text/csv"
              className="block w-full rounded-md border border-hairline bg-canvas p-2 text-sm"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                resetSource();
                if (!file) return;
                setFileName(file.name);
                try {
                  setCsv(await file.text());
                } catch {
                  setCsv("");
                  setErrorMessage("The selected file could not be read.");
                }
              }}
              type="file"
            />
          </label>
          {fileName ? <p className="text-xs text-muted">{fileName}</p> : null}
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-56 flex-1 space-y-1 text-xs text-secondary">
              Saved CSV preset
              <select
                className="h-9 w-full rounded-md border border-hairline bg-canvas px-2 text-sm text-primary"
                onChange={(event) => applyPreset(event.target.value)}
                value={selectedPresetId}
              >
                <option value="">Choose a preset</option>
                {presets.map((preset) => (
                  <option key={preset.id} value={preset.id}>{preset.name}</option>
                ))}
              </select>
            </label>
            <button
              className="h-9 rounded-md border border-hairline px-3 text-xs text-negative disabled:opacity-50"
              disabled={!selectedPresetId || isSubmitting}
              onClick={() => void deletePreset()}
              type="button"
            >
              Delete preset
            </button>
          </div>
          <label className="block space-y-2 text-sm text-secondary">
            Or paste CSV
            <textarea
              className="min-h-28 w-full rounded-md border border-hairline bg-canvas px-3 py-2 font-mono text-xs text-primary"
              onChange={(event) => {
                setCsv(event.target.value);
                setFileName("");
                resetSource();
              }}
              placeholder={"Date,Description,Amount\n2026-03-01,Example Market,-12.50"}
              value={csv}
            />
          </label>

          {headers.length > 0 ? (
            <section className="rounded-lg border border-hairline bg-canvas p-4">
              <h3 className="text-xs font-semibold text-primary">Map CSV columns</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {([
                  ["date", "Date", true],
                  ["description", "Description", true],
                  ["amount", "Signed amount", false],
                  ["debit", "Debit / withdrawal", false],
                  ["credit", "Credit / deposit", false],
                ] as const).map(([field, label, required]) => (
                  <label className="space-y-1 text-xs text-secondary" key={field}>
                    {label}{required ? " *" : ""}
                    <select
                      className="h-9 w-full rounded-md border border-hairline bg-surface px-2 text-sm text-primary"
                      onChange={(event) => setColumn(field, event.target.value)}
                      value={mapping[field]}
                    >
                      <option value="">Not mapped</option>
                      {headers.map((header) => <option key={`${field}-${header}`} value={header}>{header}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs text-secondary">
                  Date format
                  <select
                    className="h-9 w-full rounded-md border border-hairline bg-surface px-2 text-sm text-primary"
                    onChange={(event) =>
                      setDateFormat(
                        event.target.value === ""
                          ? null
                          : event.target.value as NonNullable<CsvPreset["dateFormat"]>,
                      )
                    }
                    value={dateFormat ?? ""}
                  >
                    <option value="">Auto-detect / legacy M/D/YYYY</option>
                    <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                    <option value="DD-MM-YYYY">DD-MM-YYYY</option>
                    <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs text-secondary">
                  Default account
                  <select
                    className="h-9 w-full rounded-md border border-hairline bg-surface px-2 text-sm text-primary"
                    onChange={(event) => setDefaultAccountId(event.target.value)}
                    value={defaultAccountId}
                  >
                    <option value="">CSV Imports account</option>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>{account.name}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="mt-3 flex items-center gap-2 text-xs text-secondary">
                <input
                  checked={invertSign}
                  onChange={(event) => setInvertSign(event.target.checked)}
                  type="checkbox"
                />
                Invert transaction signs
              </label>
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <label className="min-w-48 flex-1 space-y-1 text-xs text-secondary">
                  Preset name
                  <input
                    className="h-9 w-full rounded-md border border-hairline bg-surface px-2 text-sm text-primary"
                    maxLength={80}
                    onChange={(event) => setPresetName(event.target.value)}
                    value={presetName}
                  />
                </label>
                <button
                  className="h-9 rounded-md border border-hairline px-3 text-xs text-secondary disabled:opacity-50"
                  disabled={!mappingReady || !presetName.trim() || isSubmitting}
                  onClick={() => void savePreset()}
                  type="button"
                >
                  Save mapping as preset
                </button>
              </div>
              {!mapping.amount && !mapping.debit && !mapping.credit ? (
                <p className="mt-2 text-[11px] text-muted">Choose either a signed amount column or debit/credit columns.</p>
              ) : null}
            </section>
          ) : null}

          {preview ? (
            <section className="overflow-hidden rounded-lg border border-hairline">
              <div className="flex flex-wrap justify-between gap-2 bg-canvas px-3 py-2 text-xs text-secondary">
                <span>{preview.acceptedCount} new row{preview.acceptedCount === 1 ? "" : "s"} ready</span>
                <span>{preview.duplicateCount} duplicate row{preview.duplicateCount === 1 ? "" : "s"} will be skipped</span>
              </div>
              {preview.rows.length ? (
                <div className="max-h-44 overflow-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-surface text-left text-muted">
                      <tr className="h-8 border-b border-hairline"><th className="px-3">Date</th><th className="px-3">Description</th><th className="px-3 text-right">Minor units</th><th className="px-3">Status</th></tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {preview.rows.slice(0, 10).map((row) => (
                        <tr className="h-8" key={row.rowNumber}>
                          <td className="px-3 tabular-nums lining-nums">{row.date}</td>
                          <td className="max-w-56 truncate px-3">{row.description}</td>
                          <td className="px-3 text-right tabular-nums lining-nums">{row.amountMinor}</td>
                          <td className="px-3 text-muted">{row.duplicate ? "Duplicate" : "Import"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          ) : null}
          {errorMessage ? (
            <p aria-live="polite" className="rounded-md border border-negative bg-negative-soft px-3 py-2 text-sm text-negative" role="alert">{errorMessage}</p>
          ) : null}
          {statusMessage ? (
            <p aria-live="polite" className="text-sm text-secondary" role="status">{statusMessage}</p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <button className="h-9 rounded-md border border-hairline px-3 text-sm text-secondary hover:bg-subtle" onClick={close} type="button">Cancel</button>
            <button className="h-9 rounded-md border border-hairline px-3 text-sm text-secondary hover:bg-subtle disabled:opacity-50" disabled={!csv.trim() || isSubmitting} type="submit">
              {isSubmitting && !preview ? "Validating..." : "Validate and preview"}
            </button>
            {preview && preview.errors.length === 0 ? (
              <button className="h-9 rounded-md bg-accent px-3 text-sm font-medium text-surface disabled:opacity-50" disabled={isSubmitting || !mappingReady || preview.acceptedCount === 0} onClick={() => void commitImport()} type="button">
                {isSubmitting ? "Importing..." : `Import ${preview.acceptedCount} rows`}
              </button>
            ) : null}
          </div>
        </form>
      </section>
    </div>
  );
}
