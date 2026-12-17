import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { Printer, X, Building2 } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useWorkspace } from '../../context/WorkspaceContext';
import { formatMoney } from '../../services/erpService';
import { Button, lockBodyScroll } from '../ui/DesignSystem';

export const PrintDocumentModal: React.FC = () => {
  const doc = useAppStore((s) => s.printDocument);
  const setPrintDocument = useAppStore((s) => s.setPrintDocument);
  const language = useAppStore((s) => s.language);
  const { activeFactory } = useWorkspace();
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!doc) return;
    const unlock = lockBodyScroll();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPrintDocument(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unlock();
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

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-xs overflow-y-auto overscroll-contain p-2.5 sm:p-6 lg:p-8 flex items-start justify-center animate-fade-in"
      onClick={() => setPrintDocument(null)}
    >
      <div
        className="w-full max-w-4xl space-y-3 sm:space-y-4 my-0 pb-[calc(1rem+env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Print Action Bar (sticky on mobile, hidden during print) */}
        <div className="no-print sticky top-0 z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[#172B4D] text-white px-4 py-3 rounded-2xl shadow-xl">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="text-xs sm:text-sm font-semibold truncate">
              {isRtl ? doc.titleAr : doc.titleEn} — <span className="font-mono">{doc.referenceNumber}</span>
            </div>
            <button
              type="button"
              onClick={() => setPrintDocument(null)}
              className="sm:hidden w-9 h-9 rounded-xl flex items-center justify-center hover:bg-white/10 shrink-0 cursor-pointer"
              aria-label="Close print preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={() => window.print()}
              icon={<Printer className="w-4 h-4" />}
              className="w-full sm:w-auto"
            >
              {isRtl ? 'طباعة / حفظ PDF (A4)' : 'Print / Save PDF (A4)'}
            </Button>
            <button
              type="button"
              onClick={() => setPrintDocument(null)}
              className="hidden sm:flex w-10 h-10 rounded-xl items-center justify-center hover:bg-white/10 cursor-pointer"
              aria-label="Close print preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Sheet */}
        <div className="print-document bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 p-4 sm:p-8 lg:p-10 space-y-6 sm:space-y-8">
          {/* Commercial Header with Factory Logo */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 sm:gap-6 pb-5 sm:pb-6 border-b-2 border-[#172B4D]">
            <div className="flex items-start gap-3.5 sm:gap-4 min-w-0">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl border border-slate-200 flex items-center justify-center overflow-hidden bg-slate-50 shrink-0">
                {activeFactory.logoDataUrl ? (
                  <img
                    src={activeFactory.logoDataUrl}
                    alt={activeFactory.nameEn}
                    className="w-full h-full object-contain p-1"
                  />
                ) : (
                  <Building2 className="w-7 h-7 sm:w-8 sm:h-8 text-[#172B4D]" />
                )}
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-[#172B4D] leading-snug">{activeFactory.nameAr}</h1>
                <div className="text-xs sm:text-sm font-semibold text-slate-700">{activeFactory.nameEn}</div>
                <div className="text-xs text-slate-500 mt-1 break-words">
                  {activeFactory.address || `${activeFactory.city || ''} ${activeFactory.country || ''}`}
                  {activeFactory.phone ? ` · ${activeFactory.phone}` : ''}
                </div>
                {(activeFactory.commercialRegistration || activeFactory.taxNumber) && (
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5 break-all">
                    {activeFactory.commercialRegistration ? `CR: ${activeFactory.commercialRegistration}` : ''}
                    {activeFactory.taxNumber ? `  |  VAT: ${activeFactory.taxNumber}` : ''}
                  </div>
                )}
              </div>
            </div>

            <div className="sm:text-end shrink-0 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100">
              <div className="text-lg sm:text-xl font-bold text-[#172B4D]">{doc.titleAr}</div>
              <div className="text-xs font-semibold text-slate-500">{doc.titleEn}</div>
              <div className="text-sm font-mono font-bold text-[#2563EB] mt-1.5 sm:mt-2">{doc.referenceNumber}</div>
              <div className="text-xs text-slate-500 font-mono">{doc.issueDate}</div>
            </div>
          </div>

          {/* Counterparty / Process Info */}
          {doc.partyName && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4 bg-slate-50 rounded-xl p-3.5 sm:p-4 border border-slate-200">
              <div>
                <div className="text-[11px] font-semibold text-slate-500">
                  {isRtl ? 'الطرف المرتبط / Counterparty' : 'Counterparty'}
                </div>
                <div className="text-sm font-bold text-slate-900 mt-0.5">{doc.partyName}</div>
                {doc.partyMeta && <div className="text-xs text-slate-600 mt-0.5">{doc.partyMeta}</div>}
              </div>
              <div className="sm:text-end">
                <div className="text-[11px] font-semibold text-slate-500">
                  {isRtl ? 'العملة / Currency' : 'Currency'}
                </div>
                <div className="text-sm font-mono font-bold text-slate-900 mt-0.5">{doc.currency}</div>
              </div>
            </div>
          )}

          {/* Items Table */}
          {doc.items && doc.items.length > 0 && (
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full min-w-[520px] text-xs sm:text-sm border-collapse">
                <thead>
                  <tr className="bg-[#172B4D] text-white text-xs">
                    <th className="py-2.5 px-3 text-start">#</th>
                    <th className="py-2.5 px-3 text-start">{isRtl ? 'الصنف / Item' : 'Item'}</th>
                    <th className="py-2.5 px-3 text-end">{isRtl ? 'الكمية / Qty' : 'Qty'}</th>
                    <th className="py-2.5 px-3 text-end">{isRtl ? 'سعر الوحدة' : 'Unit Price'}</th>
                    <th className="py-2.5 px-3 text-end">{isRtl ? 'الإجمالي' : 'Total'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {doc.items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 px-3 font-mono text-xs text-slate-500">{idx + 1}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{item.name}</div>
                        {item.sku && <div className="text-xs font-mono text-slate-500">{item.sku}</div>}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono whitespace-nowrap">
                        {item.quantity} {item.unit}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono whitespace-nowrap">
                        {formatMoney(item.unitPrice, doc.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono font-semibold whitespace-nowrap">
                        {formatMoney(item.total, doc.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Summary Rows */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 pt-1">
            <div className="text-xs text-slate-600 space-y-1">
              <div className="font-bold text-slate-900">{isRtl ? 'ملاحظات وشروط:' : 'Notes & Terms:'}</div>
              <p className="leading-relaxed">
                {doc.notes ||
                  (isRtl
                    ? 'وثيقة رسمية صادرة إلكترونياً من نظام إدارة المشتريات والاستيراد.'
                    : 'Official document generated by Factory Procurement & Supply Chain ERP.')}
              </p>
            </div>
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-200">
              {doc.summaryRows.map((row, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2 px-3.5 sm:px-4 py-2.5 text-xs sm:text-sm">
                  <span className="text-slate-600">{isRtl ? row.labelAr : row.labelEn}</span>
                  <span className="font-mono font-bold text-slate-900 whitespace-nowrap">{row.value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Signature & Approval Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 sm:pt-10 border-t border-slate-200 text-center text-xs text-slate-500">
            <div>
              <div className="h-9 sm:h-10 border-b border-dashed border-slate-300 mb-2" />
              <div className="font-semibold text-slate-700">{isRtl ? 'إعداد / Prepared By' : 'Prepared By'}</div>
            </div>
            <div>
              <div className="h-9 sm:h-10 border-b border-dashed border-slate-300 mb-2" />
              <div className="font-semibold text-slate-700">{isRtl ? 'مراجعة المالية / Finance Review' : 'Finance Review'}</div>
            </div>
            <div>
              <div className="h-9 sm:h-10 border-b border-dashed border-slate-300 mb-2" />
              <div className="font-semibold text-slate-700">{isRtl ? 'اعتماد الإدارة / Approved By' : 'Approved By'}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
