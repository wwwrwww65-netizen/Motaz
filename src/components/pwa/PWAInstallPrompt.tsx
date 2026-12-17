import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, WifiOff, Share, CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { usePWAInstall, useOnlineStatus } from '../../hooks/usePWAInstall';
import { useAppStore } from '../../store/useAppStore';
import { Modal, Button } from '../ui/DesignSystem';

export const PWAInstallButton: React.FC = () => {
  const { t } = useTranslation();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={() => void install()}
        icon={<Download className="w-3.5 h-3.5" />}
      >
        {t('header.installPwa')}
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowIOSGuide(true)}
          icon={<Share className="w-3.5 h-3.5" />}
        >
          {t('header.installPwa')}
        </Button>
        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title={t('header.iosInstallTitle')}
          size="md"
        >
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
            <p>{t('header.iosInstallStep1')}</p>
            <p>{t('header.iosInstallStep2')}</p>
            <div className="pt-3 flex justify-end">
              <Button variant="secondary" onClick={() => setShowIOSGuide(false)}>
                {t('common.close')}
              </Button>
            </div>
          </div>
        </Modal>
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const { t } = useTranslation();
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-4 start-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg max-w-[calc(100vw-2rem)] no-print">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span className="truncate">{t('app.offlineBanner')}</span>
    </div>
  );
};

export const GlobalToast: React.FC = () => {
  const toast = useAppStore((s) => s.toast);
  const clearToast = useAppStore((s) => s.clearToast);

  if (!toast) return null;

  const styles = {
    success: 'bg-emerald-700 text-white',
    error: 'bg-red-700 text-white',
    info: 'bg-[#172B4D] text-white',
  };

  const Icon = toast.tone === 'success' ? CheckCircle2 : toast.tone === 'error' ? AlertCircle : Info;

  return (
    <div
      className={`fixed top-16 sm:top-20 end-3 sm:end-4 z-[60] flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-medium shadow-xl max-w-[calc(100vw-1.5rem)] no-print ${styles[toast.tone]}`}
    >
      <Icon className="w-4 h-4 shrink-0" />
      <span className="leading-snug">{toast.message}</span>
      <button type="button" onClick={clearToast} className="ms-1 p-1 opacity-80 hover:opacity-100 shrink-0 cursor-pointer">
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
