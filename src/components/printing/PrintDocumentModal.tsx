import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Printer, X, FileDown, Loader2 } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useWorkspace } from '../../context/WorkspaceContext';
import { exportDirectPdfFile } from '../../services/pdfDownloadEngine';
import { Button, lockBodyScroll } from '../ui/DesignSystem';
import { ReportSheetContent } from './ReportSheetContent';

export const PrintDocumentModal: React.FC = () => {
  const doc = useAppStore((s) => s.printDocument);
  const setPrintDocument = useAppStore((s) => s.setPrintDocument);
  const language = useAppStore((s) => s.language);
  const showToast = useAppStore((s) => s.showToast);
  const { activeFactory, user } = useWorkspace();
  const overlayRef = useRef<HTMLDivElement>(null);
  const [exportingPdf, setExportingPdf] = useState(false);

  useEffect(() => {
    if (!doc) return;
    const unlock = lockBodyScroll();
    document.body.classList.add('printing-active');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPrintDocument(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unlock();
      document.body.classList.remove('printing-active');
      window.removeEventListener('keydown', onKey);
    };
  }, [doc, setPrintDocument]);

  useLayoutEffect(() => {
    if (!doc) return;
    const reset = () => {
      if (overlayRef.current) overlayRef.current.scrollTop = 0;
    };
    reset();
    const raf = window.requestAnimationFrame(reset);
    return () => window.cancelAnimationFrame(raf);
  }, [doc]);

  if (!doc || !activeFactory) return null;
  const isRtl = language === 'ar';

  const handleExportPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportDirectPdfFile({
        doc,
        factory: activeFactory,
        isRtl,
        preparedBy: user?.displayName || undefined,
      });
      showToast(
        isRtl ? 'تم تصدير وتنزيل ملف PDF بنجاح' : 'PDF file exported successfully',
        'success',
      );
    } catch (err) {
      console.error('PDF export failed:', err);
      showToast(
        isRtl ? 'تعذر تصدير ملف PDF، يرجى المحاولة مرة أخرى' : 'Failed to export PDF',
        'error',
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePhysicalPrint = () => {
    const prevTitle = document.title;
    const cleanRef = (doc.referenceNumber || 'RPT').replace(/[^\w\u0600-\u06FF-]+/g, '_');
    const cleanFactory = (isRtl ? activeFactory.nameAr : activeFactory.nameEn)
      .slice(0, 32)
      .replace(/\s+/g, '_');
    document.title = `${cleanFactory}_${cleanRef}`;
    window.print();
    window.setTimeout(() => {
      document.title = prevTitle;
    }, 800);
  };

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-xs overflow-y-auto overscroll-contain p-2.5 sm:p-6 lg:p-8 flex items-start justify-center animate-fade-in"
      onClick={() => setPrintDocument(null)}
    >
      <div
        className="w-full max-w-5xl space-y-3 sm:space-y-4 my-0 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Action Bar: Clearly Separated Export PDF vs. Physical Print */}
        <div className="no-print sticky top-0 z-20 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[#172B4D] text-white px-4 py-3 rounded-2xl shadow-xl border border-slate-700/60">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold truncate">
                {isRtl ? doc.titleAr : doc.titleEn}
              </div>
              <div className="text-[11px] text-slate-300 font-mono truncate">
                {doc.referenceNumber} · {doc.issueDate} · A4
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPrintDocument(null)}
              className="sm:hidden w-9 h-9 rounded-xl flex items-center justify-center hover:bg-white/10 shrink-0 cursor-pointer"
              aria-label="Close preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="primary"
              disabled={exportingPdf}
              onClick={handleExportPdf}
              icon={
                exportingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileDown className="w-4 h-4" />
                )
              }
              className="flex-1 sm:flex-initial"
            >
              {exportingPdf
                ? isRtl
                  ? 'جاري تصدير PDF...'
                  : 'Exporting PDF...'
                : isRtl
                  ? 'تصدير PDF'
                  : 'Export PDF'}
            </Button>

            <button
              type="button"
              onClick={handlePhysicalPrint}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              {isRtl ? 'طباعة' : 'Print'}
            </button>

            <button
              type="button"
              onClick={() => setPrintDocument(null)}
              className="hidden sm:flex w-9 h-9 rounded-xl items-center justify-center hover:bg-white/10 cursor-pointer"
              aria-label="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Executive Report Canvas */}
        <div className="print-sheet-root">
          <ReportSheetContent
            doc={doc}
            factory={activeFactory}
            isRtl={isRtl}
            preparedBy={user?.displayName || undefined}
          />
        </div>
      </div>
    </div>
  );
};
