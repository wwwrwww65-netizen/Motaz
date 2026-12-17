import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Upload,
  FileText,
  Image as ImageIcon,
  Eye,
  Download,
  Archive,
  Search,
  AlertTriangle,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import { createFactoryDoc, updateFactoryDoc } from '../../services/erpService';
import { buildDocumentsArchiveReport } from '../../services/pdfReportsService';
import { ExportPdfButton } from '../../components/printing/ExportPdfButton';
import type { DocumentRecord } from '../../types/erp';
import {
  PageHeader,
  Surface,
  MetricTile,
  Button,
  Modal,
  Field,
  inputClass,
  EmptyState,
  SkeletonRows,
} from '../../components/ui/DesignSystem';

const DOC_CATEGORIES = [
  'shipping',
  'customs',
  'commercial_invoice',
  'packing_list',
  'certificate_of_origin',
  'purchase_order',
  'supplier_contract',
  'payment_receipt',
  'task_attachment',
  'other',
] as const;

export const DocumentsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const isAr = i18n.language === 'ar';
  const { activeFactory, data, loadingWorkspace, refreshWorkspace, user } = useWorkspace();
  const showToast = useAppStore((s) => s.showToast);

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [showArchived, setShowArchived] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);

  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    setUploadOpen(true);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);
  const [previewDoc, setPreviewDoc] = useState<DocumentRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    fileName: '',
    mimeType: 'application/pdf',
    sizeBytes: 0,
    category: 'shipping',
    relatedLabel: '',
    visibility: 'internal',
    expirationDate: '',
    notes: '',
    dataUrl: '',
  });

  const filtered = useMemo(() => {
    return data.documents.filter((d) => {
      if (Boolean(d.archived) !== showArchived) return false;
      if (catFilter !== 'all' && d.category !== catFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        d.fileName.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        (d.relatedLabel || '').toLowerCase().includes(q) ||
        (d.notes || '').toLowerCase().includes(q)
      );
    });
  }, [data.documents, showArchived, catFilter, search]);

  const metrics = useMemo(() => {
    const today = new Date();
    const in30Days = new Date(today.getTime() + 30 * 86400000).toISOString().slice(0, 10);
    const active = data.documents.filter((d) => !d.archived).length;
    const expiringSoon = data.documents.filter(
      (d) => !d.archived && d.expirationDate && d.expirationDate <= in30Days,
    ).length;
    const archived = data.documents.filter((d) => d.archived).length;
    return { active, expiringSoon, archived, total: data.documents.length };
  }, [data.documents]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 320000) {
      showToast(
        isAr ? 'الحد الأقصى لحجم المستند المرفوع 320 كيلوبايت' : 'Maximum document upload size is 320KB',
        'error',
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setForm((prev) => ({
        ...prev,
        fileName: file.name.slice(0, 200),
        mimeType: (file.type || 'application/octet-stream').slice(0, 100),
        sizeBytes: file.size,
        dataUrl: String(reader.result || '').slice(0, 445000),
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory || !form.fileName.trim()) return;
    setSaving(true);
    try {
      await createFactoryDoc(activeFactory.id, 'documents', {
        fileName: form.fileName.trim().slice(0, 200),
        mimeType: form.mimeType,
        sizeBytes: form.sizeBytes,
        category: form.category,
        relatedLabel: form.relatedLabel.trim().slice(0, 140),
        visibility: form.visibility,
        expirationDate: form.expirationDate,
        notes: form.notes.trim().slice(0, 1500),
        dataUrl: form.dataUrl,
        archived: false,
        uploadedByName: user?.displayName || user?.email?.split('@')[0] || 'User',
      });
      await refreshWorkspace();
      setUploadOpen(false);
      setForm({
        fileName: '',
        mimeType: 'application/pdf',
        sizeBytes: 0,
        category: 'shipping',
        relatedLabel: '',
        visibility: 'internal',
        expirationDate: '',
        notes: '',
        dataUrl: '',
      });
      showToast(isAr ? 'تم رفع وحفظ المستند بنجاح' : 'Document uploaded successfully', 'success');
    } catch {
      showToast(isAr ? 'تعذر رفع المستند' : 'Failed to upload document', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async (docRec: DocumentRecord) => {
    if (!activeFactory) return;
    await updateFactoryDoc(activeFactory.id, 'documents', docRec.id, {
      archived: !docRec.archived,
    });
    await refreshWorkspace();
    showToast(
      docRec.archived
        ? isAr ? 'تمت استعادة المستند' : 'Document restored'
        : isAr ? 'تمت أرشفة المستند' : 'Document archived',
      'info',
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${activeFactory ? (isAr ? activeFactory.nameAr : activeFactory.nameEn) : ''} / ${t('nav.documents')}`}
        title={isAr ? 'مركز المستندات والأرشيف الرقمي' : 'Documents Center & Digital Archive'}
        description={
          isAr
            ? 'أرشفة ومعاينة بوالص الشحن، الفواتير التجارية، شهادات المنشأ، العقود، وتنبيهات انتهاء صلاحية المستندات.'
            : 'Store, preview, and categorize bills of lading, commercial invoices, certificates of origin, and expiry alerts.'
        }
        actions={
          <>
            <ExportPdfButton
              buildReport={() =>
                buildDocumentsArchiveReport({ factory: activeFactory, data, isAr })
              }
            />
            <Button size="sm" icon={<Upload className="w-4 h-4" />} onClick={() => setUploadOpen(true)}>
              {isAr ? 'رفع مستند جديد' : 'Upload Document'}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricTile label={isAr ? 'المستندات النشطة' : 'Active Documents'} value={metrics.active} accent="blue" />
        <MetricTile label={isAr ? 'تنتهي خلال 30 يوماً' : 'Expiring Within 30d'} value={metrics.expiringSoon} accent={metrics.expiringSoon > 0 ? 'amber' : 'navy'} />
        <MetricTile label={isAr ? 'المستندات المؤرشفة' : 'Archived Files'} value={metrics.archived} accent="navy" />
        <MetricTile label={isAr ? 'إجمالي الأرشيف' : 'Total Repository'} value={metrics.total} accent="teal" />
      </div>

      <Surface>
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isAr ? 'بحث باسم الملف، المرجع، أو التصنيف...' : 'Search by filename, ref, or category...'}
              className={`${inputClass} ps-9`}
            />
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className={`${inputClass} w-full sm:w-auto`}
            >
              <option value="all">{isAr ? 'كل التصنيفات' : 'All Categories'}</option>
              {DOC_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <Button
              variant={showArchived ? 'secondary' : 'outline'}
              size="sm"
              className="w-full sm:w-auto shrink-0"
              icon={<Archive className="w-4 h-4" />}
              onClick={() => setShowArchived((v) => !v)}
            >
              {showArchived ? (isAr ? 'عرض النشط' : 'Show Active') : (isAr ? 'الأرشيف' : 'Archived')}
            </Button>
          </div>
        </div>
      </Surface>

      {loadingWorkspace ? (
        <Surface><SkeletonRows rows={4} /></Surface>
      ) : filtered.length === 0 ? (
        <Surface>
          <EmptyState
            title={isAr ? 'لا توجد مستندات في هذا القسم' : 'No documents found'}
            action={<Button size="sm" onClick={() => setUploadOpen(true)}>{isAr ? 'رفع أول مستند' : 'Upload Document'}</Button>}
          />
        </Surface>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((d) => {
            const isImage = d.mimeType.startsWith('image/');
            const soonExpiry =
              d.expirationDate &&
              d.expirationDate <= new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
            return (
              <Surface key={d.id} className="flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                      {isImage ? (
                        <ImageIcon className="w-5 h-5 text-teal-600" />
                      ) : (
                        <FileText className="w-5 h-5 text-blue-600" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {d.fileName}
                      </div>
                      <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                        <span className="font-mono">{d.category}</span>
                        {d.sizeBytes ? <span>· {Math.round(d.sizeBytes / 1024)} KB</span> : null}
                      </div>
                    </div>
                  </div>
                  {d.relatedLabel && (
                    <div className="text-xs font-mono text-blue-600 dark:text-blue-400">
                      {isAr ? 'مرتبط بـ:' : 'Linked:'} {d.relatedLabel}
                    </div>
                  )}
                  {d.expirationDate && (
                    <div className={`text-xs font-mono flex items-center gap-1 ${soonExpiry ? 'text-amber-600 font-semibold' : 'text-slate-500'}`}>
                      {soonExpiry && <AlertTriangle className="w-3.5 h-3.5" />}
                      {isAr ? 'الانتهاء:' : 'Expires:'} {d.expirationDate}
                    </div>
                  )}
                  {d.notes && <p className="text-xs text-slate-500 line-clamp-2">{d.notes}</p>}
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-[11px] text-slate-400">{d.uploadedByName || ''}</span>
                  <div className="flex items-center gap-1.5">
                    {d.dataUrl && (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="min-w-[40px] min-h-[40px]"
                          icon={<Eye className="w-4 h-4" />}
                          onClick={() => setPreviewDoc(d)}
                          aria-label="Preview"
                        />
                        <a
                          href={d.dataUrl}
                          download={d.fileName}
                          className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Download"
                        >
                          <Download className="w-4 h-4" />
                        </a>
                      </>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="min-w-[40px] min-h-[40px]"
                      icon={<Archive className="w-4 h-4" />}
                      onClick={() => handleToggleArchive(d)}
                      aria-label="Archive"
                    />
                  </div>
                </div>
              </Surface>
            );
          })}
        </div>
      )}

      {/* Upload Document Modal */}
      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title={isAr ? 'رفع مستند جديد إلى الأرشيف' : 'Upload Document'} size="md">
        <form onSubmit={handleUpload} className="space-y-4">
          <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 space-y-2">
            <input
              type="file"
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
              onChange={handleFileChange}
              className="block w-full text-xs text-slate-500 file:me-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-blue-600 file:text-white file:font-semibold file:cursor-pointer"
            />
            <p className="text-[11px] text-slate-500">
              {isAr ? 'يدعم الصور وملفات PDF والمستندات حتى 320KB.' : 'Supports images, PDFs, and office docs up to 320KB.'}
            </p>
          </div>
          <Field label={isAr ? 'اسم الملف' : 'File Name'} required>
            <input required value={form.fileName} onChange={(e) => setForm({ ...form, fileName: e.target.value })} className={inputClass} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={isAr ? 'التصنيف' : 'Category'}>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputClass}>
                {DOC_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label={isAr ? 'تاريخ انتهاء الصلاحية' : 'Expiration Date'}>
              <input type="date" value={form.expirationDate} onChange={(e) => setForm({ ...form, expirationDate: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label={isAr ? 'مرجع السجل المرتبط (شحنة / PO / مورد)' : 'Linked Record Reference'}>
            <input value={form.relatedLabel} onChange={(e) => setForm({ ...form, relatedLabel: e.target.value })} placeholder="SHP-2026-0092" className={`${inputClass} font-mono`} />
          </Field>
          <Field label={isAr ? 'ملاحظات' : 'Notes'}>
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => setUploadOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" loading={saving} className="w-full sm:w-auto">{isAr ? 'حفظ المستند' : 'Upload & Save'}</Button>
          </div>
        </form>
      </Modal>

      {/* Preview Modal */}
      <Modal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.fileName || ''}
        size="xl"
      >
        {previewDoc?.dataUrl && (
          <div className="space-y-3">
            {previewDoc.mimeType.startsWith('image/') ? (
              <img src={previewDoc.dataUrl} alt={previewDoc.fileName} className="max-h-[65vh] mx-auto rounded-lg object-contain" />
            ) : previewDoc.mimeType === 'application/pdf' ? (
              <iframe src={previewDoc.dataUrl} title={previewDoc.fileName} className="w-full h-[65vh] rounded-lg border border-slate-200 dark:border-slate-800" />
            ) : (
              <div className="p-8 text-center space-y-3">
                <FileText className="w-12 h-12 mx-auto text-slate-400" />
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {isAr ? 'اضغط لتنزيل الملف وفتحه على جهازك.' : 'Download the file to open it locally.'}
                </p>
                <a href={previewDoc.dataUrl} download={previewDoc.fileName} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold">
                  <Download className="w-4 h-4" /> {isAr ? 'تنزيل الملف' : 'Download File'}
                </a>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
