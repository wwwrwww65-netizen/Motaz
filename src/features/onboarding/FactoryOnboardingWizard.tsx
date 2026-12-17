import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Upload, Trash2, CheckCircle2, ArrowLeft, ArrowRight, LogOut } from 'lucide-react';
import { createFactory, createFactoryDoc, seedSampleFactoryCycle } from '../../services/erpService';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import { Button, Field, inputClass, Surface } from '../../components/ui/DesignSystem';

interface Props {
  isModal?: boolean;
  onComplete?: () => void;
  onCancel?: () => void;
}

export function resizeImageToDataUrl(file: File, maxDim = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.type === 'image/svg+xml') {
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || '');
        // Basic security sanitization: strip script tags & inline event handlers
        const sanitized = text
          .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
          .replace(/\son\w+="[^"]*"/gi, '');
        const b64 = btoa(unescape(encodeURIComponent(sanitized)));
        resolve(`data:image/svg+xml;base64,${b64}`);
      };
      reader.onerror = reject;
      reader.readAsText(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png', 0.9));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export const FactoryOnboardingWizard: React.FC<Props> = ({ isModal = false, onComplete, onCancel }) => {
  const { t } = useTranslation();
  const language = useAppStore((s) => s.language);
  const showToast = useAppStore((s) => s.showToast);
  const { refreshAll, setShowOnboarding, factories, signOutAll } = useWorkspace();
  const isRtl = language === 'ar';

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [includeSampleData, setIncludeSampleData] = useState(true);

  const [form, setForm] = useState({
    nameAr: '',
    nameEn: '',
    tradeName: '',
    entityType: 'Industrial Factory',
    industryActivity: '',
    description: '',
    country: 'Saudi Arabia',
    city: 'Riyadh',
    address: '',
    phone: '',
    email: '',
    website: '',
    commercialRegistration: '',
    taxNumber: '',
    industrialLicense: '',
    contactPerson: '',
    defaultCurrency: 'USD',
    timezone: 'Asia/Riyadh',
    logoDataUrl: '',
    defaultTaxRate: 15,
    approvalThreshold: 10000,
    initialWarehouseName: 'المستودع الرئيسي / Main Warehouse',
    initialWarehouseCode: 'WH-01',
    initialWarehouseLocation: 'Zone A — Gate 1',
  });

  const handleLogoFile = async (file: File | undefined) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/svg+xml'].includes(file.type)) {
      showToast(isRtl ? 'الصيغ المدعومة: PNG, JPG, SVG فقط' : 'Only PNG, JPG, SVG files are supported', 'error');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      showToast(isRtl ? 'حجم الشعار يجب أن يكون أقل من 4 ميجابايت' : 'Logo must be under 4MB', 'error');
      return;
    }
    try {
      const dataUrl = await resizeImageToDataUrl(file, 320);
      setForm((prev) => ({ ...prev, logoDataUrl: dataUrl }));
    } catch {
      showToast(isRtl ? 'فشل معالجة الصورة' : 'Image processing failed', 'error');
    }
  };

  const handleLaunch = async () => {
    if (!form.nameAr.trim() || !form.nameEn.trim()) {
      showToast(isRtl ? 'يرجى إدخال اسم المصنع بالعربية والإنجليزية' : 'Please enter both Arabic and English factory names', 'error');
      setStep(1);
      return;
    }
    setSubmitting(true);
    try {
      const created = await createFactory({
        nameAr: form.nameAr.trim(),
        nameEn: form.nameEn.trim(),
        tradeName: form.tradeName.trim() || form.nameEn.trim(),
        entityType: form.entityType,
        industryActivity: form.industryActivity.trim(),
        description: form.description.trim(),
        country: form.country.trim(),
        city: form.city.trim(),
        address: form.address.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        website: form.website.trim(),
        commercialRegistration: form.commercialRegistration.trim(),
        taxNumber: form.taxNumber.trim(),
        industrialLicense: form.industrialLicense.trim(),
        contactPerson: form.contactPerson.trim(),
        defaultCurrency: form.defaultCurrency,
        timezone: form.timezone,
        logoDataUrl: form.logoDataUrl,
        settings: {
          prPrefix: 'PR-',
          rfqPrefix: 'RFQ-',
          poPrefix: 'PO-',
          shipmentPrefix: 'SHP-',
          grnPrefix: 'GRN-',
          defaultTaxRate: Number(form.defaultTaxRate) || 15,
          approvalThreshold: Number(form.approvalThreshold) || 10000,
          exchangeRates: { USD: 1, YER: 535, SAR: 3.75, EUR: 0.92, AED: 3.67, CNY: 7.24 },
          notificationsEnabled: true,
        },
      });

      if (includeSampleData) {
        await seedSampleFactoryCycle(created.id, form.defaultCurrency);
      } else if (form.initialWarehouseName.trim()) {
        await createFactoryDoc(created.id, 'warehouses', {
          code: form.initialWarehouseCode.trim() || 'WH-01',
          name: form.initialWarehouseName.trim(),
          location: form.initialWarehouseLocation.trim(),
          managerName: form.contactPerson.trim() || 'Warehouse Manager',
          capacity: 'Standard',
          status: 'active',
        });
      }

      setShowOnboarding(false);
      await refreshAll();
      showToast(
        isRtl ? `تم تأسيس مصنع ${form.nameAr} بنجاح` : `Factory ${form.nameEn} launched successfully`,
        'success',
      );
      onComplete?.();
    } catch (err) {
      console.error(err);
      showToast(isRtl ? 'تعذر حفظ بيانات المصنع' : 'Failed to create factory', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const steps = [
    { id: 1, label: t('onboarding.step1') },
    { id: 2, label: t('onboarding.step2') },
    { id: 3, label: t('onboarding.step3') },
    { id: 4, label: t('onboarding.step4') },
    { id: 5, label: t('onboarding.step5') },
  ];

  const NextIcon = isRtl ? ArrowLeft : ArrowRight;
  const PrevIcon = isRtl ? ArrowRight : ArrowLeft;

  const content = (
    <div className="w-full max-w-3xl mx-auto space-y-6">
      {!isModal && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img src="/icon.svg" alt="MasnaFlow" className="w-9 h-9 rounded-lg shrink-0" />
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-[#172B4D] dark:text-white truncate">{t('onboarding.title')}</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{t('onboarding.subtitle')}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {factories.length > 0 ? (
              <Button variant="ghost" size="sm" onClick={() => setShowOnboarding(false)}>
                {t('common.cancel')}
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                icon={<LogOut className="w-4 h-4" />}
                onClick={() => void signOutAll()}
              >
                {isRtl ? 'تغيير الحساب' : 'Switch Account'}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Progress Indicator */}
      <div className="space-y-2">
        <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
          {steps.map((s) => {
            const active = s.id === step;
            const done = s.id < step;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id)}
                className={`text-center sm:text-start p-2 sm:p-2.5 rounded-lg border transition-colors cursor-pointer touch-manipulation min-w-0 ${
                  active
                    ? 'border-[#2563EB] bg-blue-50/70 dark:bg-blue-950/30 text-[#2563EB] dark:text-blue-400'
                    : done
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-400'
                    : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                }`}
              >
                <div className="text-xs sm:text-[11px] font-mono font-bold">0{s.id}</div>
                <div className="hidden sm:block text-xs font-semibold truncate mt-0.5">{s.label}</div>
              </button>
            );
          })}
        </div>
        <div className="sm:hidden flex items-center justify-between text-xs px-1">
          <span className="font-semibold text-[#2563EB] dark:text-blue-400">
            {steps.find((s) => s.id === step)?.label}
          </span>
          <span className="font-mono text-slate-500 dark:text-slate-400">
            {step} / {steps.length}
          </span>
        </div>
      </div>

      <Surface className="space-y-5">
        {step === 1 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={isRtl ? 'اسم المصنع بالعربية' : 'Factory Name (Arabic)'} required>
              <input
                className={inputClass}
                value={form.nameAr}
                onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
                placeholder="مثال: مصنع النخبة للصناعات البلاستيكية"
              />
            </Field>
            <Field label={isRtl ? 'اسم المصنع بالإنجليزية' : 'Factory Name (English)'} required>
              <input
                className={inputClass}
                value={form.nameEn}
                onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
                placeholder="e.g. Elite Polymer Industries Ltd."
              />
            </Field>
            <Field label={isRtl ? 'النشاط الصناعي' : 'Industrial Activity'}>
              <input
                className={inputClass}
                value={form.industryActivity}
                onChange={(e) => setForm({ ...form, industryActivity: e.target.value })}
                placeholder={isRtl ? 'تشكيل البوليمر / تعبئة وتغليف / معادن' : 'Polymers / Packaging / Metal Fabrication'}
              />
            </Field>
            <Field label={isRtl ? 'الشخص المسؤول' : 'Responsible Manager'}>
              <input
                className={inputClass}
                value={form.contactPerson}
                onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                placeholder={isRtl ? 'المدير العام أو مدير المشتريات' : 'General / Procurement Manager'}
              />
            </Field>
            <Field label={isRtl ? 'الدولة' : 'Country'}>
              <input
                className={inputClass}
                value={form.country}
                onChange={(e) => setForm({ ...form, country: e.target.value })}
              />
            </Field>
            <Field label={isRtl ? 'المدينة' : 'City'}>
              <input
                className={inputClass}
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
              />
            </Field>
            <Field label={isRtl ? 'رقم السجل التجاري' : 'Commercial Registration (CR)'}>
              <input
                className={inputClass}
                value={form.commercialRegistration}
                onChange={(e) => setForm({ ...form, commercialRegistration: e.target.value })}
                placeholder="CR-1010482910"
              />
            </Field>
            <Field label={isRtl ? 'الرقم الضريبي' : 'VAT / Tax Number'}>
              <input
                className={inputClass}
                value={form.taxNumber}
                onChange={(e) => setForm({ ...form, taxNumber: e.target.value })}
                placeholder="310048291000003"
              />
            </Field>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              {t('onboarding.uploadLogo')}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t('onboarding.logoHint')}</p>

            <div className="flex flex-col sm:flex-row items-center gap-6 p-6 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-900/40">
              <div className="w-28 h-28 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
                {form.logoDataUrl ? (
                  <img src={form.logoDataUrl} alt="Factory Logo Preview" className="w-full h-full object-contain p-2" />
                ) : (
                  <Building2 className="w-10 h-10 text-slate-400" />
                )}
              </div>
              <div className="space-y-3 text-center sm:text-start">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-medium cursor-pointer">
                  <Upload className="w-4 h-4" />
                  <span>{isRtl ? 'اختيار ملف الشعار' : 'Choose Logo File'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/svg+xml"
                    className="hidden"
                    onChange={(e) => void handleLogoFile(e.target.files?.[0])}
                  />
                </label>
                {form.logoDataUrl && (
                  <div>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Trash2 className="w-3.5 h-3.5 text-red-500" />}
                      onClick={() => setForm({ ...form, logoDataUrl: '' })}
                    >
                      {t('onboarding.removeLogo')}
                    </Button>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label={isRtl ? 'البريد الإلكتروني الرسمي' : 'Official Email'}>
                <input
                  className={inputClass}
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="procurement@factory.com"
                />
              </Field>
              <Field label={isRtl ? 'رقم الهاتف' : 'Phone Number'}>
                <input
                  className={inputClass}
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+966 11 000 0000"
                />
              </Field>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={isRtl ? 'العملة الأساسية للمصنع' : 'Base Currency'} required>
              <select
                className={inputClass}
                value={form.defaultCurrency}
                onChange={(e) => setForm({ ...form, defaultCurrency: e.target.value })}
              >
                <option value="YER">YER — الريال اليمني (ر.ي)</option>
                <option value="USD">USD — US Dollar ($)</option>
                <option value="SAR">SAR — Saudi Riyal (﷼)</option>
                <option value="AED">AED — UAE Dirham</option>
                <option value="EUR">EUR — Euro (€)</option>
                <option value="EGP">EGP — Egyptian Pound</option>
                <option value="QAR">QAR — Qatari Riyal</option>
                <option value="KWD">KWD — Kuwaiti Dinar</option>
              </select>
            </Field>
            <Field label={isRtl ? 'المنطقة الزمنية' : 'Timezone'}>
              <select
                className={inputClass}
                value={form.timezone}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              >
                <option value="Asia/Aden">Asia/Aden — اليمن (GMT+3)</option>
                <option value="Asia/Riyadh">Asia/Riyadh (GMT+3)</option>
                <option value="Asia/Dubai">Asia/Dubai (GMT+4)</option>
                <option value="Africa/Cairo">Africa/Cairo (GMT+2)</option>
                <option value="Europe/Istanbul">Europe/Istanbul (GMT+3)</option>
                <option value="UTC">UTC (GMT+0)</option>
              </select>
            </Field>
            <Field label={isRtl ? 'نسبة ضريبة القيمة المضافة الافتراضية (%)' : 'Default VAT / Tax Rate (%)'}>
              <input
                type="number"
                className={inputClass}
                value={form.defaultTaxRate}
                onChange={(e) => setForm({ ...form, defaultTaxRate: Number(e.target.value) })}
              />
            </Field>
            <Field label={isRtl ? 'حد الاعتماد الإداري التلقائي' : 'Approval Workflow Threshold'}>
              <input
                type="number"
                className={inputClass}
                value={form.approvalThreshold}
                onChange={(e) => setForm({ ...form, approvalThreshold: Number(e.target.value) })}
              />
            </Field>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label={isRtl ? 'اسم المستودع الافتراضي' : 'Default Warehouse Name'}>
                <input
                  className={inputClass}
                  value={form.initialWarehouseName}
                  onChange={(e) => setForm({ ...form, initialWarehouseName: e.target.value })}
                />
              </Field>
              <Field label={isRtl ? 'رمز المستودع' : 'Warehouse Code'}>
                <input
                  className={inputClass}
                  value={form.initialWarehouseCode}
                  onChange={(e) => setForm({ ...form, initialWarehouseCode: e.target.value })}
                />
              </Field>
            </div>
            <Field label={isRtl ? 'موقع المستودع / العنوان' : 'Warehouse Location / Address'}>
              <input
                className={inputClass}
                value={form.initialWarehouseLocation}
                onChange={(e) => setForm({ ...form, initialWarehouseLocation: e.target.value })}
              />
            </Field>
            <label className="flex items-start gap-3 p-4 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 cursor-pointer">
              <input
                type="checkbox"
                checked={includeSampleData}
                onChange={(e) => setIncludeSampleData(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isRtl
                    ? 'تهيئة المصنع بدورة مشتريات واستيراد نموذجية جاهزة للتجربة'
                    : 'Pre-populate a complete sample procurement & import cycle'}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {isRtl
                    ? 'يضيف موردين دوليين، أصناف، طلب شراء، مقارنة 3 عروض RFQ، أمر شراء، شحنة بحرية بحاويتين 40FT، بيان جمركي ومهمة تذكير.'
                    : 'Adds suppliers, catalog items, a requisition, 3-quote RFQ comparison, PO, 40FT container shipment, customs clearance, and task reminder.'}
                </div>
              </div>
            </label>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <div className="flex items-center gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
              <div className="w-16 h-16 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
                {form.logoDataUrl ? (
                  <img src={form.logoDataUrl} alt="Logo" className="w-full h-full object-contain p-1.5" />
                ) : (
                  <Building2 className="w-7 h-7 text-[#172B4D] dark:text-blue-400" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-base font-bold text-slate-900 dark:text-white">
                  {form.nameAr || '—'} · {form.nameEn || '—'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {form.country} / {form.city} · {form.defaultCurrency} · CR: {form.commercialRegistration || '—'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                {isRtl
                  ? 'جميع قواعد العزل الأمني للمصنع وصلاحيات المالك وسجل التدقيق جاهزة للتفعيل.'
                  : 'Multi-tenant isolation, owner RBAC permissions, and immutable audit log are ready.'}
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            {step > 1 && (
              <Button variant="outline" onClick={() => setStep(step - 1)} icon={<PrevIcon className="w-4 h-4" />}>
                {t('onboarding.prev')}
              </Button>
            )}
            {onCancel && (
              <Button variant="ghost" onClick={onCancel}>
                {t('common.cancel')}
              </Button>
            )}
          </div>
          <div className="ms-auto">
            {step < 5 ? (
              <Button onClick={() => setStep(step + 1)} icon={<NextIcon className="w-4 h-4" />}>
                {t('onboarding.next')}
              </Button>
            ) : (
              <Button loading={submitting} onClick={() => void handleLaunch()}>
                {t('onboarding.finish')}
              </Button>
            )}
          </div>
        </div>
      </Surface>
    </div>
  );

  if (isModal) return content;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] py-6 sm:py-10 px-3 sm:px-6 flex items-start sm:items-center justify-center">
      {content}
    </div>
  );
};
