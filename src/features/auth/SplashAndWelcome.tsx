import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FileSpreadsheet,
  Ship,
  Calculator,
  BellRing,
  Globe,
  Sun,
  Moon,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  Lock,
  Mail,
  User,
  Cloud,
} from 'lucide-react';
import { signInWithGoogle } from '../../lib/firebase';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import { DEMO_CREDENTIALS } from '../../services/localAuthAndStore';
import { Button, Field, inputClass } from '../../components/ui/DesignSystem';

export const SplashScreen: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-[#0B1120] text-white px-6">
      <div className="w-16 h-16 rounded-2xl bg-[#172B4D] border border-blue-500/30 flex items-center justify-center shadow-2xl mb-5">
        <img src="/icon.svg" alt="MasnaFlow" className="w-11 h-11" />
      </div>
      <h1 className="text-2xl font-bold tracking-tight">{t('app.brand')}</h1>
      <p className="text-sm text-slate-400 mt-1.5">{t('app.loading')}</p>
      <div className="mt-6 w-48 h-1 bg-slate-800 rounded-full overflow-hidden">
        <div className="h-full w-1/2 bg-[#2563EB] rounded-full animate-pulse" />
      </div>
    </div>
  );
};

export const WelcomeAuthScreen: React.FC = () => {
  const { t } = useTranslation();
  const { signInLocal, signUpLocal, enterDemoAccount } = useWorkspace();
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);

  const [authTab, setAuthTab] = useState<'local_login' | 'local_register'>('local_login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loadingMode, setLoadingMode] = useState<'google' | 'local' | 'demo' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  const isAr = language === 'ar';

  const handleGoogleLogin = async () => {
    setLoadingMode('google');
    setErrorMsg(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : isAr ? 'تم إلغاء أو فشل تسجيل الدخول عبر Google.' : 'Google sign-in cancelled or failed.';
      setErrorMsg(msg);
    } finally {
      setLoadingMode(null);
    }
  };

  const handleDemoEnter = async () => {
    setLoadingMode('demo');
    setErrorMsg(null);
    try {
      await enterDemoAccount(false);
    } catch {
      setErrorMsg(isAr ? 'تعذر فتح الحساب التجريبي' : 'Failed to open demo account');
    } finally {
      setLoadingMode(null);
    }
  };

  const handleLocalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoadingMode('local');
    setErrorMsg(null);
    try {
      if (authTab === 'local_register') {
        await signUpLocal(fullName, email, password);
      } else {
        await signInLocal(email, password);
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'EMAIL_EXISTS') {
        setErrorMsg(isAr ? 'هذا البريد مسجل بالفعل كحساب محلي. اختر "تسجيل الدخول".' : 'This email already has a local account. Please sign in.');
      } else if (code === 'ACCOUNT_NOT_FOUND') {
        setErrorMsg(isAr ? 'لم يتم العثور على حساب محلي بهذا البريد. يمكنك إنشاء حساب محلي جديد.' : 'No local account found with this email. Create a new local account.');
      } else if (code === 'WRONG_PASSWORD') {
        setErrorMsg(isAr ? 'كلمة المرور غير صحيحة.' : 'Incorrect password.');
      } else if (code === 'INVALID_INPUT') {
        setErrorMsg(isAr ? 'أكمل جميع الحقول (كلمة المرور 4 أحرف على الأقل).' : 'Complete all fields (password min 4 characters).');
      } else {
        setErrorMsg(isAr ? 'حدث خطأ أثناء تسجيل الدخول المحلي.' : 'Local authentication error.');
      }
    } finally {
      setLoadingMode(null);
    }
  };

  const features = [
    { icon: FileSpreadsheet, title: t('welcome.f1Title'), desc: t('welcome.f1Desc') },
    { icon: Ship, title: t('welcome.f2Title'), desc: t('welcome.f2Desc') },
    { icon: Calculator, title: t('welcome.f3Title'), desc: t('welcome.f3Desc') },
    { icon: BellRing, title: t('welcome.f4Title'), desc: t('welcome.f4Desc') },
  ];

  return (
    <div className="min-h-[100dvh] flex flex-col bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Compact, Overflow-Proof Header for Mobile & Desktop */}
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#111827]/90 backdrop-blur-sm sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img src="/icon.svg" alt="MasnaFlow" className="w-8 h-8 rounded-lg shrink-0" />
            <span className="text-base sm:text-lg font-bold tracking-tight text-[#172B4D] dark:text-white truncate">
              {t('app.brand')}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle Theme"
              className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')}
              className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'EN' : 'AR'}</span>
            </button>
            <Button
              size="sm"
              variant="secondary"
              loading={loadingMode === 'demo'}
              onClick={handleDemoEnter}
              icon={<Sparkles className="w-3.5 h-3.5 text-teal-400" />}
            >
              {isAr ? 'تجريبي' : 'Demo'}
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-10 lg:py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left / Start: Unified Auth Panel (Demo + Local Account + Google Cloud) */}
          <div className="lg:col-span-6 space-y-5 order-1">
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[#0F9D80] dark:text-teal-400">
                {t('app.subtitle')}
              </div>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#172B4D] dark:text-white leading-tight text-balance">
                {t('welcome.headline')}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t('welcome.subheadline')}
              </p>
            </div>

            {/* Auth Card */}
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-4">
              {/* Instant Demo + Google Cloud Primary Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <Button
                  size="lg"
                  variant="secondary"
                  loading={loadingMode === 'demo'}
                  onClick={handleDemoEnter}
                  icon={<Sparkles className="w-4 h-4 text-teal-400" />}
                  className="w-full"
                >
                  {isAr ? 'دخول بحساب تجريبي جاهز' : 'Try Demo Account'}
                </Button>
                <Button
                  size="lg"
                  variant="primary"
                  loading={loadingMode === 'google'}
                  onClick={handleGoogleLogin}
                  icon={<Cloud className="w-4 h-4" />}
                  className="w-full"
                >
                  {isAr ? 'حساب Google السحابي' : 'Google Cloud Sync'}
                </Button>
              </div>

              <div className="relative flex items-center py-1">
                <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                <span className="px-3 text-[11px] font-semibold text-slate-400">
                  {isAr ? 'أو الدخول / التسجيل بحساب محلي على جهازك' : 'OR SIGN IN / REGISTER LOCAL ACCOUNT'}
                </span>
                <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
              </div>

              {/* Local Account Tabs */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('local_login');
                    setErrorMsg(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    authTab === 'local_login'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>{isAr ? 'دخول بحساب محلي' : 'Local Sign In'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('local_register');
                    setErrorMsg(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    authTab === 'local_register'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{isAr ? 'إنشاء حساب محلي' : 'Create Local Account'}</span>
                </button>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {errorMsg}
                </div>
              )}

              {authTab === 'local_login' && (
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-900/60 text-xs">
                  <div className="text-slate-700 dark:text-slate-200 leading-relaxed">
                    <span className="font-bold text-teal-700 dark:text-teal-300">
                      {isAr ? 'بيانات الحساب التجريبي (تعمل في أي جهاز):' : 'Universal Demo Credentials:'}
                    </span>{' '}
                    <span className="font-mono font-bold text-slate-900 dark:text-white" dir="ltr">
                      {DEMO_CREDENTIALS.username}
                    </span>
                    <span className="mx-1 text-slate-400">/</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white" dir="ltr">
                      {DEMO_CREDENTIALS.password}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail(DEMO_CREDENTIALS.username);
                      setPassword(DEMO_CREDENTIALS.password);
                      setErrorMsg(null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-800 text-[11px] font-bold text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/60 transition-colors cursor-pointer shrink-0"
                  >
                    {isAr ? 'تعبئة تلقائية' : 'Auto-fill'}
                  </button>
                </div>
              )}

              <form onSubmit={handleLocalSubmit} className="space-y-3">
                {authTab === 'local_register' && (
                  <Field label={isAr ? 'الاسم الكامل' : 'Full Name'} required>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                      <input
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={isAr ? 'مثال: م. أحمد السالم' : 'e.g., Eng. Ahmed Salem'}
                        className={`${inputClass} ps-9`}
                      />
                    </div>
                  </Field>
                )}

                <Field label={isAr ? 'البريد الإلكتروني أو اسم المستخدم' : 'Email or Username'} required>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={authTab === 'local_login' ? '1234  |  manager@factory.com' : 'manager@factory.com'}
                      className={`${inputClass} ps-9`}
                      dir="ltr"
                    />
                  </div>
                </Field>

                <Field label={isAr ? 'كلمة المرور' : 'Password'} required>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={4}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={authTab === 'local_login' ? '7777' : '••••••'}
                      className={`${inputClass} ps-9`}
                      dir="ltr"
                    />
                  </div>
                </Field>

                <Button
                  type="submit"
                  variant="outline"
                  size="lg"
                  loading={loadingMode === 'local'}
                  className="w-full border-slate-300 dark:border-slate-700 font-bold"
                >
                  {authTab === 'local_register'
                    ? isAr ? 'إنشاء الحساب المحلي وتأسيس المصنع' : 'Create Local Account & Setup Factory'
                    : isAr ? 'تسجيل الدخول بالحساب المحلي' : 'Sign In with Local Account'}
                </Button>
              </form>

              <div className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                <ShieldCheck className="w-4 h-4 text-[#0F9D80] shrink-0 mt-0.5" />
                <span>
                  {isAr
                    ? 'الحساب التجريبي يفتح مصنعاً متكاملاً ببيانات جاهزة فوراً، والحساب المحلي يحفظ بياناتك على جهازك بدون إنترنت، وحساب Google يزامن بياناتك سحابياً.'
                    : 'Demo opens a pre-populated factory instantly, Local saves offline on your device, and Google syncs securely to the cloud.'}
                </span>
              </div>
            </div>
          </div>

          {/* Right / End: Industrial Port Visual */}
          <div className="lg:col-span-6 order-2">
            <div className="relative h-56 sm:h-72 lg:h-[520px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#172B4D]">
              {!imgError ? (
                <img
                  src="/src/assets/images/welcome_industrial_port_1797195243331.jpg"
                  alt="International Maritime Port & Factory Logistics Hub"
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-8 text-white/80 text-sm">
                  {t('app.subtitle')}
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B1120]/90 via-[#0B1120]/25 to-transparent" />
              <div className="absolute bottom-4 sm:bottom-6 inset-x-4 sm:inset-x-6 text-white">
                <div className="text-xs font-semibold text-teal-300">
                  {isAr ? 'سلسلة إمداد موحدة من المورد إلى المستودع' : 'Unified Supplier-to-Warehouse Supply Chain'}
                </div>
                <div className="text-sm sm:text-base font-bold mt-1">
                  {isAr
                    ? 'طلبات الشراء · عروض الأسعار · الحاويات · الجمارك · التكلفة النهائية'
                    : 'Requisitions · RFQs · 40FT Containers · Customs · Landed Cost'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4-Column Capabilities Grid */}
        <section id="capabilities" className="mt-10 sm:mt-14 pt-8 border-t border-slate-200 dark:border-slate-800">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            {features.map((f, idx) => (
              <div
                key={idx}
                className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-2"
              >
                <f.icon className="w-5 h-5 text-[#2563EB] dark:text-blue-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{f.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
};
