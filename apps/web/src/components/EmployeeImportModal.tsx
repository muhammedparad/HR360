import React, { useState } from "react";
import * as XLSX from "xlsx";
import { ActionButton, StatusPill } from "@hr360/ui";
import { Download, FileSpreadsheet, Upload, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { Locale } from "../i18n/translations";

interface ParsedRow {
  employeeCode: string;
  fullName: string;
  fullNameAr?: string;
  personalEmail?: string;
  workEmail?: string;
  phone: string;
  hireDate: string;
  employmentType: "full_time" | "part_time" | "contract" | "temporary";
  employmentStatus: "active" | "probation" | "on_leave" | "suspended" | "terminated";
  departmentName?: string;
  designationTitle?: string;
  reportingManagerCode?: string;
  notes?: string;
}

interface ImportJobResult {
  id: string;
  status: string;
  total_rows: number;
  imported_rows: number;
  failed_rows: number;
  errors: Array<{ row: number; employeeCode?: string; error: string }>;
}

export function EmployeeImportModal({
  open,
  locale,
  onClose,
  onImported,
}: {
  open: boolean;
  locale: Locale;
  onClose: () => void;
  onImported: () => Promise<void>;
}) {
  const isAr = locale === "ar";
  const { apiFetch } = useAuth();
  const { showToast } = useToast();
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportJobResult | null>(null);

  if (!open) return null;

  function downloadTemplate() {
    const wb = XLSX.utils.book_new();
    const sample = [
      {
        "Employee ID *": "EMP-101",
        "Full Name *": "Salim Al-Harthy",
        "Full Name (Arabic)": "سالم الحارثي",
        "Personal Email": "salim@example.com",
        "Work Email": "salim@company.om",
        "Phone *": "+968 90001122",
        "Join Date (YYYY-MM-DD) *": "2026-01-15",
        "Employment Type": "full_time",
        "Employment Status": "active",
        Department: "Operations",
        Designation: "Coordinator",
        "Reporting Manager ID": "EMP-001",
        Notes: "Imported via V2.0 template",
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    XLSX.utils.book_append_sheet(wb, ws, "Employees");
    XLSX.writeFile(wb, "HR360_Employee_Import_Template_v2.xlsx");
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setResult(null);
    const buffer = await file.arrayBuffer();
    const wb = XLSX.read(buffer, { type: "array" });
    const firstSheet = wb.SheetNames[0];
    if (!firstSheet) return;
    const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet]!);
    const mapped: ParsedRow[] = raw.map((r) => ({
      employeeCode: String(r["Employee ID *"] ?? r["Employee ID"] ?? "").trim(),
      fullName: String(r["Full Name *"] ?? r["Full Name"] ?? "").trim(),
      fullNameAr: String(r["Full Name (Arabic)"] ?? "").trim() || undefined,
      personalEmail: String(r["Personal Email"] ?? "").trim() || undefined,
      workEmail: String(r["Work Email"] ?? "").trim() || undefined,
      phone: String(r["Phone *"] ?? r["Phone"] ?? "").trim(),
      hireDate: String(r["Join Date (YYYY-MM-DD) *"] ?? r["Join Date"] ?? "").trim().slice(0, 10),
      employmentType: (String(r["Employment Type"] ?? "full_time").trim() || "full_time") as ParsedRow["employmentType"],
      employmentStatus: (String(r["Employment Status"] ?? "active").trim() || "active") as ParsedRow["employmentStatus"],
      departmentName: String(r["Department"] ?? "").trim() || undefined,
      designationTitle: String(r["Designation"] ?? "").trim() || undefined,
      reportingManagerCode: String(r["Reporting Manager ID"] ?? "").trim() || undefined,
      notes: String(r["Notes"] ?? "").trim() || undefined,
    }));
    setRows(mapped);
  }

  async function handleConfirmImport() {
    if (rows.length === 0) return;
    setImporting(true);
    try {
      const res = await apiFetch("/api/employees/import", {
        method: "POST",
        body: JSON.stringify({ fileName, rows }),
      });
      const json = (await res.json()) as { job?: ImportJobResult; error?: string };
      if (!res.ok || !json.job) {
        showToast({ message: json.error ?? "Import failed", tone: "error" });
        return;
      }
      setResult(json.job);
      showToast({
        message: `Imported ${json.job.imported_rows} of ${json.job.total_rows} employee(s).`,
        tone: json.job.failed_rows > 0 ? "warning" : "success",
      });
      await onImported();
    } finally {
      setImporting(false);
    }
  }

  function downloadErrorCsv() {
    if (!result || result.errors.length === 0) return;
    const csv = [
      ["Row", "Employee ID", "Error"],
      ...result.errors.map((e) => [String(e.row), e.employeeCode ?? "", e.error]),
    ]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "employee-import-errors.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="hr-modal-panel flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-100 p-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {isAr ? "استيراد الموظفين عبر Excel" : "Import Employees from Excel"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isAr
                ? "قم بتنزيل القالب الرسمي وتعبئته ثم معاينة السجلات قبل الحفظ."
                : "Download the official .xlsx template, upload your file, preview rows, and import."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3.5">
            <div className="flex items-center gap-2.5 text-sm font-medium text-slate-700">
              <FileSpreadsheet className="h-5 w-5 text-orange-600" />
              <span>Template v2.0 (.xlsx)</span>
            </div>
            <button type="button" onClick={downloadTemplate} className="btn-ghost">
              <Download size={15} />
              {isAr ? "تنزيل القالب" : "Download Template"}
            </button>
          </div>

          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-6 text-center hover:border-orange-400 hover:bg-orange-50/30">
            <Upload className="h-5 w-5 text-slate-500" />
            <span className="mt-2 text-sm font-semibold text-slate-900">
              {fileName || (isAr ? "اختر ملف Excel (.xlsx)" : "Choose Excel File (.xlsx)")}
            </span>
            <input
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(e) => void handleFileChange(e)}
            />
          </label>

          {rows.length > 0 && !result ? (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-slate-800">
                Preview ({rows.length} row(s) detected)
              </p>
              <div className="table-scroll max-h-56 rounded-xl border border-slate-100">
                <table className="w-full text-start text-xs">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Full Name</th>
                      <th>Phone</th>
                      <th>Join Date</th>
                      <th>Work Email</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.slice(0, 20).map((r, i) => (
                      <tr key={i}>
                        <td className="font-mono">{r.employeeCode || "—"}</td>
                        <td>{r.fullName || "—"}</td>
                        <td>{r.phone || "—"}</td>
                        <td>{r.hireDate || "—"}</td>
                        <td>{r.workEmail || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {result ? (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900">Import Summary</span>
                <StatusPill
                  label={result.status}
                  tone={result.failed_rows > 0 ? "warning" : "healthy"}
                />
              </div>
              <p className="text-slate-600">
                Imported: <strong>{result.imported_rows}</strong> · Failed:{" "}
                <strong>{result.failed_rows}</strong> · Total: <strong>{result.total_rows}</strong>
              </p>
              {result.errors.length > 0 ? (
                <button type="button" onClick={downloadErrorCsv} className="btn-ghost">
                  <Download size={14} />
                  Download Error Report CSV
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="flex justify-end gap-2.5 border-t border-slate-100 p-4">
          <button type="button" onClick={onClose} className="btn-ghost">
            {isAr ? "إغلاق" : "Close"}
          </button>
          <ActionButton
            type="button"
            variant="primary"
            loading={importing}
            loadingText={isAr ? "جارٍ الاستيراد..." : "Importing..."}
            disabled={rows.length === 0 || Boolean(result)}
            onClick={() => void handleConfirmImport()}
          >
            {isAr ? "تأكيد الاستيراد" : "Confirm Import"}
          </ActionButton>
        </div>
      </div>
    </div>
  );
}
