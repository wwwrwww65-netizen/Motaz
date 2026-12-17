import React from 'react';
import { createRoot } from 'react-dom/client';
import type { Factory, PrintableDocumentPayload } from '../types/erp';
import { ReportSheetContent } from '../components/printing/ReportSheetContent';

function buildSafePdfFilename(doc: PrintableDocumentPayload, factory: Factory, isRtl: boolean): string {
  const baseName = (isRtl ? factory.tradeName || factory.nameAr : factory.nameEn || 'Factory')
    .replace(/[^\w\u0600-\u06FF-]+/g, '_')
    .slice(0, 32);
  const ref = (doc.referenceNumber || 'Report').replace(/[^\w\u0600-\u06FF-]+/g, '_');
  return `${baseName}_${ref}.pdf`;
}

/**
 * Renders any DOM element into a crisp, multi-page A4 portrait .pdf file and triggers direct download.
 * Uses html2canvas-pro so Tailwind CSS v4 oklch() colors and full Arabic RTL ligatures render accurately.
 */
export async function downloadElementAsPdf(element: HTMLElement, filename: string): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas-pro'),
    import('jspdf'),
  ]);

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    allowTaint: true,
    backgroundColor: '#FFFFFF',
    logging: false,
    windowWidth: element.scrollWidth || 860,
  });

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidthMm = pdf.internal.pageSize.getWidth(); // 210mm
  const pageHeightMm = pdf.internal.pageSize.getHeight(); // 297mm
  const marginMm = 8;
  const printableWidthMm = pageWidthMm - marginMm * 2;
  const printableHeightMm = pageHeightMm - marginMm * 2;

  const pxPerMm = canvas.width / printableWidthMm;
  const pageHeightPx = Math.floor(printableHeightMm * pxPerMm);

  let renderedPx = 0;
  let pageIndex = 0;

  while (renderedPx < canvas.height) {
    const sliceHeightPx = Math.min(pageHeightPx, canvas.height - renderedPx);
    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = canvas.width;
    pageCanvas.height = sliceHeightPx;

    const ctx = pageCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      ctx.drawImage(
        canvas,
        0,
        renderedPx,
        canvas.width,
        sliceHeightPx,
        0,
        0,
        canvas.width,
        sliceHeightPx,
      );
    }

    const imgData = pageCanvas.toDataURL('image/jpeg', 0.94);
    const sliceHeightMm = sliceHeightPx / pxPerMm;

    if (pageIndex > 0) {
      pdf.addPage();
    }
    pdf.addImage(imgData, 'JPEG', marginMm, marginMm, printableWidthMm, sliceHeightMm, undefined, 'FAST');

    renderedPx += sliceHeightPx;
    pageIndex += 1;
  }

  pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

/**
 * Direct one-click .pdf file download (just like exportToCsv) for any report or document.
 * Mounts an offscreen desktop-width A4 container so even mobile phones produce full-width crisp A4 PDFs.
 */
export async function exportDirectPdfFile(options: {
  doc: PrintableDocumentPayload;
  factory: Factory | null;
  isRtl: boolean;
  preparedBy?: string;
}): Promise<void> {
  const { doc, factory, isRtl, preparedBy } = options;
  if (!factory || typeof document === 'undefined') return;

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.top = '0';
  host.style.left = '-12000px';
  host.style.width = '860px';
  host.style.background = '#FFFFFF';
  host.style.zIndex = '-1';
  host.style.pointerEvents = 'none';
  host.dir = isRtl ? 'rtl' : 'ltr';
  document.body.appendChild(host);

  const root = createRoot(host);
  try {
    root.render(
      React.createElement(ReportSheetContent, {
        doc,
        factory,
        isRtl,
        preparedBy,
        forceDesktopLayout: true,
      }),
    );

    // Give React + layout + fonts two animation frames to paint cleanly
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 60))),
    );

    const target = (host.firstElementChild as HTMLElement) || host;
    const filename = buildSafePdfFilename(doc, factory, isRtl);
    await downloadElementAsPdf(target, filename);
  } finally {
    root.unmount();
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}
