import React from 'react';
import { Building2, CheckCircle2, Calendar, Hash } from 'lucide-react';
import type { Factory, PrintableDocumentPayload } from '../../types/erp';
import { formatMoney } from '../../services/erpService';

const KPI_TONE_CLASSES: Record<string, { border: string; bg: string; value: string; accent: string }> = {
  navy: {
    border: 'border-slate-200',
    bg: 'bg-slate-50',
    value: 'text-[#172B4D]',
    accent: 'bg-[#172B4D]',
  },
  blue: {
    border: 'border-blue-200',
    bg: 'bg-blue-50/70',
    value: 'text-[#1D4ED8]',
    accent: 'bg-[#2563EB]',
  },
  teal: {
    border: 'border-emerald-200',
    bg: 'bg-emerald-50/70',
    value: 'text-[#0F766E]',
    accent: 'bg-[#0F9D80]',
  },
  amber: {
    border: 'border-amber-200',
    bg: 'bg-amber-50/70',
    value: 'text-[#B45309]',
    accent: 'bg-[#F59E0B]',
  },
  rose: {
    border: 'border-rose-200',
    bg: 'bg-rose-50/70',
    value: 'text-[#BE123C]',
    accent: 'bg-[#DC2626]',
  },
};

interface ReportSheetContentProps {
  doc: PrintableDocumentPayload;
  factory: Factory;
  isRtl: boolean;
  preparedBy?: string;
  forceDesktopLayout?: boolean;
}

export const ReportSheetContent: React.FC<ReportSheetContentProps> = ({
  doc,
  factory,
  isRtl,
  preparedBy,
  forceDesktopLayout = false,
}) => {
  const signatures =
    doc.signatures && doc.signatures.length > 0
      ? doc.signatures
      : [
          { roleAr: 'إعداد التقرير', roleEn: 'Prepared By', name: preparedBy || '' },
          { roleAr: 'المراجعة المالية / التشغيلية', roleEn: 'Finance / Ops Review' },
          { roleAr: 'اعتماد الإدارة العليا', roleEn: 'Executive Approval' },
        ];

  const generatedAt = new Date().toLocaleTimeString(isRtl ? 'ar-YE' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const kpiCols = doc.kpis && doc.kpis.length >= 4
    ? forceDesktopLayout
      ? 'grid-cols-4'
      : 'grid-cols-2 sm:grid-cols-4'
    : forceDesktopLayout
      ? 'grid-cols-3'
      : 'grid-cols-2 sm:grid-cols-3';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="print-document bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
    >
      {/* Top Executive Accent Bar */}
      <div className="h-2 w-full bg-gradient-to-r from-[#172B4D] via-[#2563EB] to-[#0F9D80]" />

      <div className={forceDesktopLayout ? 'p-8 space-y-6' : 'p-5 sm:p-8 lg:p-10 space-y-6'}>
        {/* Executive Letterhead */}
        <header
          className={`flex ${
            forceDesktopLayout ? 'flex-row items-start' : 'flex-col sm:flex-row sm:items-start'
          } justify-between gap-4 pb-5 border-b-2 border-[#172B4D]`}
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl border border-slate-200 flex items-center justify-center overflow-hidden bg-[#172B4D] text-white shrink-0">
              {factory.logoDataUrl ? (
                <img
                  src={factory.logoDataUrl}
                  alt={factory.nameEn}
                  className="w-full h-full object-contain p-1 bg-white"
                />
              ) : (
                <Building2 className="w-7 h-7 sm:w-8 sm:h-8 text-white" />
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-bold text-[#172B4D] leading-snug">
                {factory.nameAr}
              </h1>
              {factory.tradeName && factory.tradeName !== factory.nameAr && (
                <div className="text-xs font-semibold text-[#0F9D80] mt-0.5">
                  {factory.tradeName}
                  {factory.industryActivity ? ` · ${factory.industryActivity}` : ''}
                </div>
              )}
              <div className="text-[11px] text-slate-500 mt-1 break-words">
                {factory.address || `${factory.city || ''} ${factory.country || ''}`}
                {factory.phone ? ` · ${factory.phone}` : ''}
                {factory.email ? ` · ${factory.email}` : ''}
              </div>
              {(factory.commercialRegistration || factory.taxNumber) && (
                <div className="text-[10.5px] font-mono text-slate-500 mt-0.5">
                  {factory.commercialRegistration
                    ? `سجل تجاري: ${factory.commercialRegistration}`
                    : ''}
                  {factory.taxNumber ? `  |  الرقم الضريبي: ${factory.taxNumber}` : ''}
                </div>
              )}
            </div>
          </div>

          <div
            className={`${
              forceDesktopLayout ? 'text-end' : 'sm:text-end pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100'
            } shrink-0 space-y-1`}
          >
            {doc.departmentAr && (
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#2563EB]">
                {isRtl ? doc.departmentAr : doc.departmentEn || doc.departmentAr}
              </div>
            )}
            <div className="text-base sm:text-lg font-bold text-[#172B4D] leading-tight">
              {isRtl ? doc.titleAr : doc.titleEn}
            </div>
            {doc.subtitleAr && (
              <div className="text-[11.5px] text-slate-500">
                {isRtl ? doc.subtitleAr : doc.subtitleEn || doc.subtitleAr}
              </div>
            )}
            <div
              className={`flex flex-wrap ${
                forceDesktopLayout ? 'justify-end' : 'sm:justify-end'
              } items-center gap-x-3 gap-y-1 pt-1 text-[11px] font-mono text-slate-600 tabular-nums`}
            >
              <span className="inline-flex items-center gap-1 font-bold text-[#172B4D]">
                <Hash className="w-3 h-3 text-[#2563EB]" />
                {doc.referenceNumber}
              </span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3 h-3 text-slate-400" />
                {doc.issueDate}
              </span>
            </div>
          </div>
        </header>

        {/* Counterparty / Process Info Band */}
        {doc.partyName && (
          <div
            className={`print-avoid-break grid ${
              forceDesktopLayout ? 'grid-cols-3' : 'grid-cols-1 sm:grid-cols-3'
            } gap-3 bg-slate-50 rounded-xl p-3.5 sm:p-4 border border-slate-200`}
          >
            <div className={forceDesktopLayout ? 'col-span-2' : 'sm:col-span-2'}>
              <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
                {isRtl ? 'الجهة / الطرف المرتبط' : 'Counterparty / Entity'}
              </div>
              <div className="text-sm font-bold text-slate-900 mt-0.5">{doc.partyName}</div>
              {doc.partyMeta && <div className="text-xs text-slate-600 mt-0.5">{doc.partyMeta}</div>}
            </div>
            <div className={forceDesktopLayout ? 'text-end' : 'sm:text-end'}>
              <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
                {isRtl ? 'عملة التقرير' : 'Reporting Currency'}
              </div>
              <div className="text-sm font-mono font-bold text-[#172B4D] mt-0.5">
                {doc.currency === 'YER'
                  ? isRtl
                    ? 'الريال اليمني (YER)'
                    : 'Yemeni Rial (YER)'
                  : doc.currency}
              </div>
            </div>
          </div>
        )}

        {/* Executive KPI Strip */}
        {doc.kpis && doc.kpis.length > 0 && (
          <div className={`print-avoid-break grid ${kpiCols} gap-3`}>
            {doc.kpis.map((kpi, idx) => {
              const tone = KPI_TONE_CLASSES[kpi.tone || 'navy'] || KPI_TONE_CLASSES.navy;
              return (
                <div
                  key={idx}
                  className={`rounded-xl border ${tone.border} ${tone.bg} p-3.5 relative overflow-hidden`}
                >
                  <div className={`h-1 w-full absolute top-0 inset-x-0 ${tone.accent}`} />
                  <div className="text-[11px] font-semibold text-slate-600 mt-0.5">
                    {isRtl ? kpi.labelAr : kpi.labelEn}
                  </div>
                  <div
                    className={`text-sm sm:text-base font-bold font-mono tabular-nums mt-1.5 ${tone.value}`}
                  >
                    {kpi.value}
                  </div>
                  {(kpi.subAr || kpi.subEn) && (
                    <div className="text-[10.5px] text-slate-500 mt-0.5 truncate">
                      {isRtl ? kpi.subAr : kpi.subEn || kpi.subAr}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Structured Multi-Section Report Tables */}
        {doc.sections && doc.sections.length > 0 && (
          <div className="space-y-6">
            {doc.sections.map((sec, sIdx) => (
              <section key={sIdx} className="space-y-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-1.5">
                  <div>
                    <h2 className="text-sm font-bold text-[#172B4D]">
                      {sIdx + 1}. {isRtl ? sec.titleAr : sec.titleEn}
                    </h2>
                    {(sec.descriptionAr || sec.descriptionEn) && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {isRtl ? sec.descriptionAr : sec.descriptionEn || sec.descriptionAr}
                      </p>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {isRtl ? `${sec.rows.length} سجل` : `${sec.rows.length} rows`}
                  </span>
                </div>

                {sec.rows.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 py-5 text-center text-xs text-slate-400">
                    {isRtl ? 'لا توجد سجلات مسجلة ضمن هذا القسم حالياً.' : 'No records in this section.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-[11.5px] sm:text-xs border-collapse">
                      <thead>
                        <tr className="bg-[#172B4D] text-white">
                          <th className="py-2.5 px-2.5 text-center font-semibold w-8">#</th>
                          {sec.columns.map((col) => (
                            <th
                              key={col.key}
                              className={`py-2.5 px-2.5 font-semibold whitespace-nowrap ${
                                col.align === 'end'
                                  ? 'text-end'
                                  : col.align === 'center'
                                    ? 'text-center'
                                    : 'text-start'
                              }`}
                            >
                              {isRtl ? col.labelAr : col.labelEn}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {sec.rows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={rIdx % 2 === 1 ? 'bg-slate-50/80' : 'bg-white'}
                          >
                            <td className="py-2 px-2.5 text-center font-mono text-[10.5px] text-slate-400">
                              {rIdx + 1}
                            </td>
                            {sec.columns.map((col) => (
                              <td
                                key={col.key}
                                className={`py-2 px-2.5 text-slate-800 ${
                                  col.mono ? 'font-mono tabular-nums' : ''
                                } ${
                                  col.align === 'end'
                                    ? 'text-end whitespace-nowrap'
                                    : col.align === 'center'
                                      ? 'text-center'
                                      : 'text-start'
                                }`}
                              >
                                {row[col.key] !== undefined && row[col.key] !== ''
                                  ? String(row[col.key])
                                  : '—'}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {(sec.footerSummaryAr || sec.footerSummaryEn) && (
                  <div className="text-[11px] font-semibold text-[#172B4D] bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-end font-mono tabular-nums">
                    {isRtl ? sec.footerSummaryAr : sec.footerSummaryEn || sec.footerSummaryAr}
                  </div>
                )}
              </section>
            ))}
          </div>
        )}

        {/* Transactional Line Items Table */}
        {doc.items && doc.items.length > 0 && (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full min-w-[520px] text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="bg-[#172B4D] text-white text-xs">
                  <th className="py-2.5 px-3 text-center w-10">#</th>
                  <th className="py-2.5 px-3 text-start">{isRtl ? 'الصنف / البند' : 'Item'}</th>
                  <th className="py-2.5 px-3 text-end">{isRtl ? 'الكمية' : 'Qty'}</th>
                  <th className="py-2.5 px-3 text-end">{isRtl ? 'سعر الوحدة' : 'Unit Price'}</th>
                  <th className="py-2.5 px-3 text-end">{isRtl ? 'الإجمالي' : 'Total'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {doc.items.map((item, idx) => (
                  <tr key={idx} className={idx % 2 === 1 ? 'bg-slate-50/80' : 'bg-white'}>
                    <td className="py-2.5 px-3 text-center font-mono text-xs text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900">{item.name}</div>
                      {item.sku && <div className="text-[11px] font-mono text-slate-500">{item.sku}</div>}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono whitespace-nowrap tabular-nums">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono whitespace-nowrap tabular-nums">
                      {formatMoney(item.unitPrice, doc.currency)}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono font-bold text-[#172B4D] whitespace-nowrap tabular-nums">
                      {formatMoney(item.total, doc.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Summary & Official Notes Grid */}
        <div
          className={`print-avoid-break grid ${
            forceDesktopLayout ? 'grid-cols-12' : 'grid-cols-1 sm:grid-cols-12'
          } gap-4 sm:gap-6 pt-1`}
        >
          <div
            className={`${
              forceDesktopLayout ? 'col-span-6' : 'sm:col-span-6'
            } text-xs text-slate-600 space-y-1.5 bg-slate-50 rounded-xl p-4 border border-slate-200`}
          >
            <div className="font-bold text-[#172B4D] flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#0F9D80]" />
              {isRtl ? 'ملاحظات وشروط رسمية:' : 'Official Notes & Terms:'}
            </div>
            <p className="leading-relaxed">
              {doc.notes ||
                (isRtl
                  ? `وثيقة وتقرير رسمي صادر إلكترونياً من نظام إدارة المشتريات وسلاسل الإمداد الخاص بمصنع ${factory.nameAr}.`
                  : `Official report generated by ${factory.nameEn} Supply Chain & Procurement System.`)}
            </p>
          </div>

          {doc.summaryRows && doc.summaryRows.length > 0 && (
            <div
              className={`${
                forceDesktopLayout ? 'col-span-6' : 'sm:col-span-6'
              } border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200`}
            >
              {doc.summaryRows.map((row, idx) => {
                const isLast = idx === doc.summaryRows.length - 1;
                return (
                  <div
                    key={idx}
                    className={`flex items-center justify-between gap-2 px-4 py-2.5 text-xs sm:text-[13px] ${
                      isLast ? 'bg-[#172B4D] text-white font-bold' : 'bg-white text-slate-800'
                    }`}
                  >
                    <span className={isLast ? 'text-slate-100' : 'text-slate-600'}>
                      {isRtl ? row.labelAr : row.labelEn}
                    </span>
                    <span className="font-mono font-bold whitespace-nowrap tabular-nums">
                      {row.value}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Signature & Approval Block */}
        <div className="print-avoid-break grid grid-cols-3 gap-5 pt-6 border-t border-slate-200 text-center text-xs text-slate-500">
          {signatures.map((sig, idx) => (
            <div key={idx}>
              <div className="h-9 border-b border-dashed border-slate-300 mb-2 flex items-end justify-center pb-1 text-[11px] font-medium text-slate-700">
                {sig.name || ''}
              </div>
              <div className="font-bold text-[#172B4D] text-[11.5px]">
                {isRtl ? sig.roleAr : sig.roleEn}
              </div>
            </div>
          ))}
        </div>

        {/* Official Footer */}
        <footer className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 font-mono">
          <span>
            {factory.nameAr} · {doc.referenceNumber}
          </span>
          <span>
            {isRtl
              ? `تاريخ الإصدار: ${doc.issueDate} (${generatedAt})`
              : `Issued: ${doc.issueDate} (${generatedAt})`}
          </span>
        </footer>
      </div>
    </div>
  );
};
