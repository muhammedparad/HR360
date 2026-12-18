import React, { useEffect, useState } from "react";
import { Select } from "../components/Select";
import {
  ActionButton,
  Avatar,
  EmptyState,
  ErrorState,
  HairlineProgressBar,
  ProgressBar,
  StatusPill,
  TableSkeleton,
  useDelayedSkeleton,
} from "@hr360/ui";
import {
  Calendar,
  ChevronRight,
  Download,
  FileText,
  Folder,
  Hash,
  Upload,
  User,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { supabase } from "../lib/supabase";
import { TRANSLATIONS, type Locale } from "../i18n/translations";

interface DocRow {
  id: string;
  title: string;
  document_number: string | null;
  expiry_date: string | null;
  status: string;
  document_categories?: { name: string; name_ar: string | null } | null;
  employees?: { full_name: string; full_name_ar?: string | null; employee_code?: string } | null;
}

interface DocCategory {
  id: string;
  name: string;
  name_ar: string | null;
}

interface EmployeeOption {
  id: string;
  employee_code: string;
  full_name: string;
}

export function DocumentsPage({ locale }: { locale: Locale }) {
  const t = TRANSLATIONS[locale];
  const isAr = locale === "ar";
  const { apiFetch, hasAnyRole, session } = useAuth();
  const { showToast } = useToast();
  const isHr = hasAnyRole(["hr_manager"]);

  const [docs, setDocs] = useState<DocRow[]>([]);
  const [categories, setCategories] = useState<DocCategory[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showAllDocs, setShowAllDocs] = useState(false);
  const [detailDoc, setDetailDoc] = useState<DocRow | null>(null);
  const showSkeleton = useDelayedSkeleton(loading && docs.length === 0);

  const [form, setForm] = useState({
    employeeId: "",
    categoryId: "",
    title: "",
    documentNumber: "",
    expiryDate: "",
  });

  async function load(isInitial = false) {
    setLoadError(null);
    if (isInitial) setLoading(true);
    else setSyncing(true);
    try {
      const [dRes, eRes] = await Promise.all([
        apiFetch("/api/documents"),
        isHr ? apiFetch("/api/employees") : Promise.resolve(null),
      ]);

      if (!dRes.ok) {
        setLoadError(
          isAr
            ? "تعذر تحميل المستندات. يرجى المحاولة مرة أخرى."
            : "Could not load documents. Please try again."
        );
        return;
      }

      const json = (await dRes.json()) as {
        documents: DocRow[];
        categories: DocCategory[];
      };
      setDocs(json.documents ?? []);
      setCategories(json.categories ?? []);
      if (!form.categoryId && json.categories?.[0]?.id) {
        setForm((f) => ({ ...f, categoryId: json.categories[0]!.id }));
      }

      if (eRes && eRes.ok) {
        const empJson = (await eRes.json()) as { employees: EmployeeOption[] };
        setEmployees(empJson.employees ?? []);
        if (!form.employeeId && empJson.employees?.[0]?.id) {
          setForm((f) => ({ ...f, employeeId: empJson.employees[0]!.id }));
        }
      }
    } catch {
      setLoadError(
        isAr
          ? "خطأ في الشبكة أثناء جلب المستندات."
          : "Network error while fetching documents."
      );
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }

  useEffect(() => {
    if (session?.access_token) void load(true);
  }, [session?.access_token]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!file) {
      setErrorMsg(
        isAr
          ? "يرجى اختيار ملف PDF أو JPG أو PNG للرفع (بحد أقصى 10 ميجابايت)."
          : "Please select a PDF, JPG, or PNG file to upload (max 10 MB)."
      );
      return;
    }

    setUploading(true);
    setUploadProgress(15);
    try {
      const signRes = await apiFetch("/api/documents", {
        method: "POST",
        body: JSON.stringify({
          action: "create_upload_url",
          employeeId: form.employeeId,
          fileName: file.name,
          mimeType: file.type || "application/pdf",
          fileSizeBytes: file.size,
        }),
      });

      if (!signRes.ok) {
        const err = (await signRes.json()) as { error?: string };
        setErrorMsg(err.error ?? "Failed to initialize upload");
        return;
      }

      setUploadProgress(45);
      const { storagePath, token } = (await signRes.json()) as {
        storagePath: string;
        token: string;
      };

      if (!supabase) {
        setErrorMsg("Supabase client not configured");
        return;
      }

      const { error: uploadErr } = await supabase.storage
        .from("hr-documents")
        .uploadToSignedUrl(storagePath, token, file);

      if (uploadErr) {
        setErrorMsg(uploadErr.message);
        return;
      }

      setUploadProgress(85);
      const metaRes = await apiFetch("/api/documents", {
        method: "POST",
        body: JSON.stringify({
          employeeId: form.employeeId,
          categoryId: form.categoryId,
          title: form.title.trim() || undefined,
          documentNumber: form.documentNumber || undefined,
          storagePath,
          mimeType: file.type || "application/pdf",
          fileSizeBytes: file.size,
          expiryDate: form.expiryDate || undefined,
        }),
      });

      if (!metaRes.ok) {
        const err = (await metaRes.json()) as { error?: string };
        setErrorMsg(err.error ?? "Failed to save document metadata");
        return;
      }

      setUploadProgress(100);
      setForm((f) => ({ ...f, title: "", documentNumber: "", expiryDate: "" }));
      setFile(null);
      setStatusMsg(
        isAr
          ? "تم رفع المستند وحفظه بأمان في الخزنة الخاصة."
          : "Document uploaded securely to private vault."
      );
      showToast({
        message: isAr ? "تم رفع المستند بنجاح" : "Document uploaded to vault",
        tone: "success",
      });
      await load();
    } finally {
      setUploading(false);
      window.setTimeout(() => setUploadProgress(null), 400);
    }
  }

  async function handleDownload(docId: string) {
    const res = await apiFetch(`/api/documents?signedUrlFor=${docId}`);
    if (res.ok) {
      const { signedUrl } = (await res.json()) as { signedUrl: string };
      window.open(signedUrl, "_blank", "noopener,noreferrer");
    }
  }

  const displayedDocs = showAllDocs ? docs : docs.slice(0, 5);

  return (
    <div className="space-y-6">
      <HairlineProgressBar active={syncing} />

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
          {isHr
            ? isAr
              ? "رفع مستند موظف"
              : "Upload Employee Document"
            : t.navDocuments}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {isAr
            ? "إضافة وحفظ مستندات الموظفين بأمان."
            : "Add and store employee documents securely."}
        </p>
      </div>

      {isHr ? (
        <form onSubmit={handleCreate} className="space-y-3.5">
          {errorMsg ? (
            <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
              {errorMsg}
            </p>
          ) : null}
          {statusMsg ? (
            <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">
              {statusMsg}
            </p>
          ) : null}

          <Select
            required
            value={form.employeeId}
            onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
            icon={<User className="h-4 w-4" />}
            className="w-full"
            aria-label={isAr ? "الموظف" : "Employee"}
          >
            <option value="">{isAr ? "اختر الموظف" : "Select Employee"}</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.employee_code} — {emp.full_name}
              </option>
            ))}
          </Select>

          <Select
            value={form.categoryId}
            onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
            icon={<Folder className="h-4 w-4" />}
            className="w-full"
            aria-label={isAr ? "الفئة" : "Category"}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {isAr && c.name_ar ? c.name_ar : c.name}
              </option>
            ))}
          </Select>

          <div className="relative flex items-center">
            <FileText className="pointer-events-none absolute start-3.5 h-4 w-4 text-slate-400" />
            <input
              placeholder={isAr ? "عنوان المستند (اختياري)" : "Document Title (optional)"}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="hr-input-icon w-full"
            />
          </div>

          <div className="relative flex items-center">
            <Hash className="pointer-events-none absolute start-3.5 h-4 w-4 text-slate-400" />
            <input
              placeholder={isAr ? "رقم المستند" : "Document Number"}
              value={form.documentNumber}
              onChange={(e) =>
                setForm({ ...form, documentNumber: e.target.value })
              }
              className="hr-input-icon w-full"
            />
          </div>

          <div className="relative flex items-center">
            <Calendar className="pointer-events-none absolute start-3.5 h-4 w-4 text-slate-400" />
            <input
              type="date"
              value={form.expiryDate}
              onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
              className="hr-input-icon w-full"
              aria-label={isAr ? "تاريخ الانتهاء" : "Expiry Date"}
            />
          </div>

          {/* Dashed File Dropzone */}
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-6 text-center transition-colors hover:border-orange-400 hover:bg-orange-50/30">
            <Upload className="h-5 w-5 text-slate-500" />
            <span className="mt-2 text-sm font-bold text-slate-900">
              {file
                ? file.name
                : isAr
                  ? "اختر ملف PDF أو صورة"
                  : "Choose PDF / Image"}
            </span>
            <span className="mt-1 text-xs text-slate-500">
              {file
                ? `${(file.size / 1024 / 1024).toFixed(2)} MB`
                : isAr
                  ? "PDF أو JPG أو PNG · الحد الأقصى 10 ميجابايت"
                  : "PDF, JPG or PNG · Max 10 MB"}
            </span>
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>

          {uploadProgress !== null ? (
            <ProgressBar
              value={uploadProgress}
              label={isAr ? "جارٍ رفع المستند إلى الخزنة..." : "Uploading document to private vault"}
            />
          ) : null}

          <ActionButton
            type="submit"
            variant="primary"
            loading={uploading}
            loadingText={isAr ? "جارٍ الرفع..." : "Uploading..."}
            disabled={!form.employeeId || !file}
            disabledReason={
              isAr
                ? "اختر موظفاً وملفاً لتفعيل الرفع"
                : "Select an employee and a PDF/JPG/PNG file to enable upload"
            }
            className="w-full justify-center rounded-xl py-3.5"
          >
            <Upload size={16} />
            {isAr ? "رفع وحفظ المستند" : "Upload & Save Document"}
          </ActionButton>
        </form>
      ) : null}

      {loadError ? (
        <ErrorState message={loadError} onRetry={() => void load(docs.length === 0)} />
      ) : null}

      {/* Documents List Card */}
      <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">{t.navDocuments}</h2>
          {docs.length > 5 ? (
            <button
              type="button"
              onClick={() => setShowAllDocs((prev) => !prev)}
              className="text-sm font-semibold text-orange-600 hover:text-orange-700"
            >
              {showAllDocs
                ? isAr
                  ? "عرض أقل"
                  : "Show Less"
                : isAr
                  ? "عرض الكل"
                  : "View All"}
            </button>
          ) : null}
        </div>

        <div className="mt-3">
          {showSkeleton ? (
            <TableSkeleton rows={5} withAvatar />
          ) : !loading && docs.length === 0 && !loadError ? (
            <EmptyState
              icon={<FileText size={20} />}
              title={isAr ? "لا توجد مستندات مرفوعة بعد" : "No documents uploaded yet"}
              description={
                isAr
                  ? "ستظهر هنا جوازات السفر والتأشيرات والعقود والشهادات."
                  : "Uploaded employee passports, visas, contracts, and certificates will appear here."
              }
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {displayedDocs.map((d) => {
                const empName =
                  (isAr ? d.employees?.full_name_ar : null) ??
                  d.employees?.full_name ??
                  (isAr ? "أنا" : "Self");
                const categoryName =
                  (isAr ? d.document_categories?.name_ar : null) ??
                  d.document_categories?.name ??
                  "Document";

                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDetailDoc(d)}
                    className="flex w-full items-center justify-between gap-3 py-3.5 text-start transition-colors hover:bg-slate-50/70"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Avatar name={empName} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {empName}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {d.employees?.employee_code
                            ? `${d.employees.employee_code} · `
                            : ""}
                          {d.title}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                        {categoryName}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 rtl:rotate-180" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Document Details Modal */}
      {detailDoc ? (
        <div
          className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailDoc(null);
          }}
        >
          <div className="hr-modal-panel w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {detailDoc.title}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {(isAr ? detailDoc.employees?.full_name_ar : null) ??
                    detailDoc.employees?.full_name ??
                    "Employee"}{" "}
                  ·{" "}
                  {(isAr ? detailDoc.document_categories?.name_ar : null) ??
                    detailDoc.document_categories?.name ??
                    "Document"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailDoc(null)}
                aria-label={isAr ? "إغلاق" : "Close"}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 rounded-xl bg-slate-50 p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">{isAr ? "الحالة" : "Status"}</span>
                <StatusPill
                  label={detailDoc.status}
                  tone={detailDoc.status === "expired" ? "error" : "healthy"}
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">
                  {isAr ? "رقم المستند" : "Document Number"}
                </span>
                <span className="hr-num font-mono font-medium text-slate-900">
                  {detailDoc.document_number ?? "—"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">
                  {isAr ? "تاريخ الانتهاء" : "Expiry Date"}
                </span>
                <span className="hr-num font-mono font-medium text-slate-900">
                  {detailDoc.expiry_date ?? "—"}
                </span>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDetailDoc(null)}
                className="btn-ghost"
              >
                {isAr ? "إغلاق" : "Close"}
              </button>
              <button
                type="button"
                onClick={() => void handleDownload(detailDoc.id)}
                className="btn-primary"
              >
                <Download size={16} />
                {isAr ? "عرض / تحميل" : "View / Download"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
