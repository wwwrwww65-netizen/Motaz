import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Building2,
  Upload,
  Trash2,
  Save,
  Download,
  Sun,
  Moon,
  Monitor,
  Globe,
  BellRing,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import { updateFactory, updateUserProfile } from '../../services/erpService';
import { requestBrowserNotificationPermission } from '../../hooks/usePWAInstall';
import { PWAInstallButton } from '../../components/pwa/PWAInstallPrompt';
import {
  PageHeader,
  Surface,
  Button,
  Field,
  inputClass,
} from '../../components/ui/DesignSystem';

function resizeLogoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Read failed'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png', 0.9));
      };
      img.onerror = () => reject(new Error('Invalid image'));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const SettingsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === 'ar';
  const { activeFactory, data, refreshAll, user } = useWorkspace();

  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const showToast = useAppStore((s) => s.showToast);

  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    nameAr: '',
    nameEn: '',
    tradeName: '',
    industryActivity: '',
    country: '',
    city: '',
    address: '',
    phone: '',
    email: '',
    commercialRegistration: '',
    taxNumber: '',
    industrialLicense: '',
    defaultCurrency: 'USD',
    logoDataUrl: '',
    prPrefix: 'PR-',
    rfqPrefix: 'RFQ-',
    poPrefix: 'PO-',
    shipmentPrefix: 'SHP-',
    grnPrefix: 'GRN-',
    defaultTaxRate: '15',
    rateYER: '535',
    rateSAR: '3.75',
    rateEUR: '0.92',
    rateAED: '3.67',
    rateCNY: '7.24',
  });

  useEffect(() => {
    if (!activeFactory) return;
    const s = activeFactory.settings || {};
    const rates = s.exchangeRates || {};
    setForm({
      nameAr: activeFactory.nameAr || '',
      nameEn: activeFactory.nameEn || '',
      tradeName: activeFactory.tradeName || '',
      industryActivity: activeFactory.industryActivity || '',
      country: activeFactory.country || '',
      city: activeFactory.city || '',
      address: activeFactory.address || '',
      phone: activeFactory.phone || '',
      email: activeFactory.email || '',
      commercialRegistration: activeFactory.commercialRegistration || '',
      taxNumber: activeFactory.taxNumber || '',
      industrialLicense: activeFactory.industrialLicense || '',
      defaultCurrency: activeFactory.defaultCurrency || 'USD',
      logoDataUrl: activeFactory.logoDataUrl || '',
      prPrefix: s.prPrefix || 'PR-',
      rfqPrefix: s.rfqPrefix || 'RFQ-',
      poPrefix: s.poPrefix || 'PO-',
      shipmentPrefix: s.shipmentPrefix || 'SHP-',
      grnPrefix: s.grnPrefix || 'GRN-',
      defaultTaxRate: String(s.defaultTaxRate ?? 15),
      rateYER: String(rates.YER ?? 535),
      rateSAR: String(rates.SAR ?? 3.75),
      rateEUR: String(rates.EUR ?? 0.92),
      rateAED: String(rates.AED ?? 3.67),
      rateCNY: String(rates.CNY ?? 7.24),
    });
  }, [activeFactory]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeLogoToDataUrl(file);
      setForm((prev) => ({ ...prev, logoDataUrl: dataUrl }));
      showToast(isAr ? 'تم تجهيز شعار المصنع — اضغط حفظ للاعتماد' : 'Logo ready — click Save to apply', 'info');
    } catch {
      showToast(isAr ? 'تعذر قراءة الصورة' : 'Invalid image file', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory) return;
    setSaving(true);
    try {
      await updateFactory(activeFactory.id, {
        nameAr: form.nameAr.trim().slice(0, 160),
        nameEn: form.nameEn.trim().slice(0, 160),
        tradeName: form.tradeName.trim().slice(0, 160),
        industryActivity: form.industryActivity.trim().slice(0, 160),
        country: form.country.trim().slice(0, 80),
        city: form.city.trim().slice(0, 80),
        address: form.address.trim().slice(0, 300),
        phone: form.phone.trim().slice(0, 40),
        email: form.email.trim().slice(0, 160),
        commercialRegistration: form.commercialRegistration.trim().slice(0, 80),
        taxNumber: form.taxNumber.trim().slice(0, 80),
        industrialLicense: form.industrialLicense.trim().slice(0, 80),
        defaultCurrency: form.defaultCurrency,
        logoDataUrl: form.logoDataUrl.slice(0, 290000),
        settings: {
          ...activeFactory.settings,
          prPrefix: form.prPrefix,
          rfqPrefix: form.rfqPrefix,
          poPrefix: form.poPrefix,
          shipmentPrefix: form.shipmentPrefix,
          grnPrefix: form.grnPrefix,
          defaultTaxRate: Number(form.defaultTaxRate) || 0,
          exchangeRates: {
            USD: 1,
            YER: Number(form.rateYER) || 535,
            SAR: Number(form.rateSAR) || 3.75,
            EUR: Number(form.rateEUR) || 0.92,
            AED: Number(form.rateAED) || 3.67,
            CNY: Number(form.rateCNY) || 7.24,
          },
        },
      });
      await refreshAll();
      showToast(isAr ? 'تم حفظ إعدادات وهوية المصنع بنجاح' : 'Factory settings saved', 'success');
    } catch {
      showToast(isAr ? 'تعذر حفظ الإعدادات' : 'Failed to save settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportJsonBackup = () => {
    if (!activeFactory) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      factory: activeFactory,
      workspace: data,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `masnaflow_backup_${activeFactory.nameEn.replace(/\s+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(isAr ? 'تم تنزيل النسخة الاحتياطية JSON' : 'JSON backup downloaded', 'success');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${activeFactory ? (isAr ? activeFactory.nameAr : activeFactory.nameEn) : ''} / ${t('nav.settings')}`}
        title={isAr ? 'إعدادات المصنع والهوية والنظام' : 'Factory Identity & System Settings'}
        description={
          isAr
            ? 'تحديث بيانات المصنع التجارية، الشعار الرسمي المطبوع على المستندات، أسعار الصرف، الترقيم، المظهر، والنسخ الاحتياطي.'
            : 'Configure factory commercial identity, printable logo, currencies & FX rates, numbering prefixes, appearance, and backups.'
        }
        actions={
          <Button variant="outline" size="sm" icon={<Download className="w-4 h-4" />} onClick={handleExportJsonBackup}>
            {isAr ? 'تصدير نسخة احتياطية JSON' : 'Export JSON Backup'}
          </Button>
        }
      />

      <form onSubmit={handleSave} className="space-y-6">
        {/* Factory Logo & Identity */}
        <Surface className="space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-600" />
            {isAr ? 'الهوية التجارية وشعار المصنع' : 'Commercial Identity & Logo'}
          </h3>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="w-20 h-20 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 flex items-center justify-center overflow-hidden shrink-0">
              {form.logoDataUrl ? (
                <img src={form.logoDataUrl} alt="Logo" className="w-full h-full object-contain p-1.5 bg-white" />
              ) : (
                <img src="/icon.svg" alt="Default" className="w-12 h-12" />
              )}
            </div>
            <div className="space-y-2">
              <div className="text-xs text-slate-500">
                {isAr
                  ? 'يظهر هذا الشعار في الشريط الجانبي ورأس أوامر الشراء والتقارير المطبوعة A4.'
                  : 'Displayed across the sidebar header and all printed A4 purchase orders and reports.'}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[42px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isAr ? 'رفع / تغيير الشعار' : 'Upload / Replace Logo'}</span>
                  <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                </label>
                {form.logoDataUrl && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    icon={<Trash2 className="w-3.5 h-3.5" />}
                    onClick={() => setForm({ ...form, logoDataUrl: '' })}
                  >
                    {isAr ? 'إزالة' : 'Remove'}
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <Field label={isAr ? 'اسم المصنع (عربي)' : 'Factory Name (AR)'} required>
              <input required value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} className={inputClass} />
            </Field>
            <Field label={isAr ? 'اسم المصنع (إنجليزي)' : 'Factory Name (EN)'} required>
              <input required value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} className={inputClass} />
            </Field>
            <Field label={isAr ? 'النشاط الصناعي' : 'Industry Activity'}>
              <input value={form.industryActivity} onChange={(e) => setForm({ ...form, industryActivity: e.target.value })} className={inputClass} />
            </Field>
            <Field label={isAr ? 'السجل التجاري (CR)' : 'Commercial Registration'}>
              <input value={form.commercialRegistration} onChange={(e) => setForm({ ...form, commercialRegistration: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label={isAr ? 'الرقم الضريبي (VAT)' : 'Tax / VAT Number'}>
              <input value={form.taxNumber} onChange={(e) => setForm({ ...form, taxNumber: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label={isAr ? 'الترخيص الصناعي' : 'Industrial License'}>
              <input value={form.industrialLicense} onChange={(e) => setForm({ ...form, industrialLicense: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label={isAr ? 'الدولة' : 'Country'}>
              <input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className={inputClass} />
            </Field>
            <Field label={isAr ? 'المدينة' : 'City'}>
              <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className={inputClass} />
            </Field>
            <Field label={isAr ? 'الهاتف الرسمي' : 'Phone'}>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
          </div>
        </Surface>

        {/* Currency, FX & Prefixes */}
        <Surface className="space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {isAr ? 'العملات وأسعار الصرف وبادئات الترقيم' : 'Currencies, FX Rates & Numbering Prefixes'}
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
            <Field label={isAr ? 'العملة الأساسية' : 'Base Currency'}>
              <select value={form.defaultCurrency} onChange={(e) => setForm({ ...form, defaultCurrency: e.target.value })} className={inputClass}>
                {['YER', 'USD', 'SAR', 'EUR', 'AED', 'GBP', 'CNY'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label={isAr ? 'الضريبة الافتراضية %' : 'Default VAT %'}>
              <input type="number" step="0.1" value={form.defaultTaxRate} onChange={(e) => setForm({ ...form, defaultTaxRate: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label="1 USD → YER">
              <input type="number" step="1" value={form.rateYER} onChange={(e) => setForm({ ...form, rateYER: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label="1 USD → SAR">
              <input type="number" step="0.01" value={form.rateSAR} onChange={(e) => setForm({ ...form, rateSAR: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label="1 USD → EUR">
              <input type="number" step="0.01" value={form.rateEUR} onChange={(e) => setForm({ ...form, rateEUR: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label="1 USD → AED">
              <input type="number" step="0.01" value={form.rateAED} onChange={(e) => setForm({ ...form, rateAED: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label="1 USD → CNY">
              <input type="number" step="0.01" value={form.rateCNY} onChange={(e) => setForm({ ...form, rateCNY: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <Field label="PR Prefix"><input value={form.prPrefix} onChange={(e) => setForm({ ...form, prPrefix: e.target.value })} className={`${inputClass} font-mono`} /></Field>
            <Field label="RFQ Prefix"><input value={form.rfqPrefix} onChange={(e) => setForm({ ...form, rfqPrefix: e.target.value })} className={`${inputClass} font-mono`} /></Field>
            <Field label="PO Prefix"><input value={form.poPrefix} onChange={(e) => setForm({ ...form, poPrefix: e.target.value })} className={`${inputClass} font-mono`} /></Field>
            <Field label="Shipment Prefix"><input value={form.shipmentPrefix} onChange={(e) => setForm({ ...form, shipmentPrefix: e.target.value })} className={`${inputClass} font-mono`} /></Field>
            <Field label="GRN Prefix"><input value={form.grnPrefix} onChange={(e) => setForm({ ...form, grnPrefix: e.target.value })} className={`${inputClass} font-mono`} /></Field>
          </div>
          <div className="flex justify-end pt-2">
            <Button type="submit" loading={saving} className="w-full sm:w-auto" icon={<Save className="w-4 h-4" />}>
              {isAr ? 'حفظ إعدادات المصنع' : 'Save Factory Settings'}
            </Button>
          </div>
        </Surface>
      </form>

      {/* Appearance, Language & PWA Controls */}
      <Surface className="space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          {isAr ? 'المظهر، اللغة، الإشعارات وتثبيت التطبيق (PWA)' : 'Appearance, Language, Notifications & PWA'}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">{isAr ? 'وضع العرض' : 'Theme Mode'}</div>
            <div className="flex gap-2">
              {(
                [
                  { id: 'light', icon: Sun, ar: 'نهاري', en: 'Light' },
                  { id: 'dark', icon: Moon, ar: 'ليلي', en: 'Dark' },
                  { id: 'system', icon: Monitor, ar: 'النظام', en: 'System' },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setTheme(m.id);
                      if (user) void updateUserProfile(user.uid, { theme: m.id });
                    }}
                    className={`flex-1 min-h-[44px] py-2 px-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      theme === m.id
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{isAr ? m.ar : m.en}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">{isAr ? 'لغة النظام والاتجاه' : 'Language & Direction'}</div>
            <div className="flex gap-2">
              {(
                [
                  { id: 'ar', label: 'العربية (RTL)' },
                  { id: 'en', label: 'English (LTR)' },
                ] as const
              ).map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    setLanguage(l.id);
                    if (user) void updateUserProfile(user.uid, { language: l.id });
                  }}
                  className={`flex-1 min-h-[44px] py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    language === l.id
                      ? 'bg-slate-900 text-white dark:bg-blue-600 border-transparent'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{l.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">{isAr ? 'تثبيت التطبيق والتنبيهات' : 'Install App & Alerts'}</div>
            <div className="flex items-center gap-2 flex-wrap">
              <PWAInstallButton />
              <Button
                type="button"
                variant="outline"
                size="sm"
                icon={<BellRing className="w-3.5 h-3.5" />}
                onClick={async () => {
                  const res = await requestBrowserNotificationPermission();
                  showToast(
                    res === 'granted'
                      ? isAr ? 'تم تفعيل تنبيهات المتصفح' : 'Browser notifications enabled'
                      : isAr ? 'لم يتم تفعيل التنبيهات' : 'Notifications not enabled',
                    res === 'granted' ? 'success' : 'info',
                  );
                }}
              >
                {isAr ? 'إذن التنبيهات' : 'Enable Alerts'}
              </Button>
            </div>
          </div>
        </div>
      </Surface>
    </div>
  );
};
