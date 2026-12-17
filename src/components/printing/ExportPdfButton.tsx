import React, { useState } from 'react';
import { FileDown, Loader2 } from 'lucide-react';
import type { PrintableDocumentPayload } from '../../types/erp';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import { exportDirectPdfFile } from '../../services/pdfDownloadEngine';
import { Button } from '../ui/DesignSystem';

interface ExportPdfButtonProps {
  buildReport: () => PrintableDocumentPayload;
  label?: string;
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const ExportPdfButton: React.FC<ExportPdfButtonProps> = ({
  buildReport,
  label,
  variant = 'outline',
  size = 'sm',
  className = '',
}) => {
  const { activeFactory, user } = useWorkspace();
  const language = useAppStore((s) => s.language);
  const showToast = useAppStore((s) => s.showToast);
  const [exporting, setExporting] = useState(false);
  const isRtl = language === 'ar';

  const handleExport = async () => {
    if (!activeFactory || exporting) return;
    setExporting(true);
    try {
      const payload = buildReport();
      await exportDirectPdfFile({
        doc: payload,
        factory: activeFactory,
        isRtl,
        preparedBy: user?.displayName || undefined,
      });
      showToast(
        isRtl ? 'تم تصدير وتنزيل ملف PDF بنجاح' : 'PDF file exported successfully',
        'success',
      );
    } catch (err) {
      console.error('PDF export error:', err);
      showToast(
        isRtl ? 'تعذر تصدير ملف PDF، يرجى المحاولة مجدداً' : 'Failed to export PDF file',
        'error',
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <Button
      variant={variant}
      size={size}
      disabled={exporting || !activeFactory}
      onClick={handleExport}
      className={className}
      icon={
        exporting ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <FileDown className="w-3.5 h-3.5" />
        )
      }
    >
      {exporting
        ? isRtl
          ? 'جاري تصدير PDF...'
          : 'Exporting PDF...'
        : label || (isRtl ? 'تصدير PDF' : 'Export PDF')}
    </Button>
  );
};
