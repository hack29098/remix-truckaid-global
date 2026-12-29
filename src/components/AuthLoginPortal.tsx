import React, { useState } from 'react';
import { Truck, Wrench, Radio, ArrowRight, ShieldCheck, LogIn } from 'lucide-react';
import { AuthSession, Language, UserRole, Workshop } from '../types/truckaid';

interface AuthLoginPortalProps {
  language: Language;
  initialRole?: UserRole;
  workshops: Workshop[];
  onToggleLanguage: () => void;
  onLogin: (session: AuthSession) => void;
  onClose?: () => void;
}

const ROLE_META: Record<
  UserRole,
  {
    titleAr: string;
    titleEn: string;
    subAr: string;
    subEn: string;
    demoNameAr: string;
    demoNameEn: string;
    demoId: string;
    demoPlate?: string;
    accent: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  driver: {
    titleAr: 'دخول السائق',
    titleEn: 'Driver Login',
    subAr: 'حدد موقعك على الخريطة وشاهد السائقين والورش المتواجدة الآن بالقرب منك.',
    subEn: 'Share your live GPS pin to see nearby active drivers, mobile rigs, and OSM shops.',
    demoNameAr: 'خالد الحربي',
    demoNameEn: 'Khalid Al-Harbi',
    demoId: '+966501234567',
    demoPlate: 'Actros 1845 · KSA 4821',
    accent: '#F5B800',
    icon: Truck,
  },
  workshop: {
    titleAr: 'دخول الورشة',
    titleEn: 'Workshop Login',
    subAr: 'إدارة حالة التوفر 24/7، نطاق التغطية، واستقبال طلبات الطوارئ الواردة.',
    subEn: 'Manage 24/7 availability, service radius, and incoming roadside repair orders.',
    demoNameAr: 'مدير ورشة الدرع الثقيل',
    demoNameEn: 'HeavyShield Workshop Lead',
    demoId: 'workshop@hemoservice.io',
    accent: '#4ADE80',
    icon: Wrench,
  },
  dispatch: {
    titleAr: 'دخول الدسباتش',
    titleEn: 'Dispatch Login',
    subAr: 'غرفة العمليات المركزية لمتابعة جميع السائقين المتواجدين وتوجيه الورش لحظياً.',
    subEn: 'Central command console to monitor live road presence and route rescue units.',
    demoNameAr: 'مراقب عمليات hemoservice',
    demoNameEn: 'hemoservice Ops Dispatcher',
    demoId: 'dispatch@hemoservice.io',
    accent: '#60A5FA',
    icon: Radio,
  },
};

export function AuthLoginPortal({
  language,
  initialRole = 'driver',
  workshops,
  onToggleLanguage,
  onLogin,
  onClose,
}: AuthLoginPortalProps) {
  const [role, setRole] = useState<UserRole>(initialRole);
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [workshopId, setWorkshopId] = useState(workshops[0]?.id ?? '');
  const [error, setError] = useState('');

  const meta = ROLE_META[role];
  const RoleIcon = meta.icon;

  const handleSelectRole = (nextRole: UserRole) => {
    setRole(nextRole);
    setError('');
  };

  const handleFillDemo = () => {
    setName(language === 'ar' ? meta.demoNameAr : meta.demoNameEn);
    setIdentifier(meta.demoId);
    setPassword('demo1234');
    if (role === 'driver') {
      setVehiclePlate(meta.demoPlate ?? 'Volvo FH16');
    }
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError(language === 'ar' ? 'يرجى إدخال الاسم الكامل.' : 'Please enter your full name.');
      return;
    }
    if (identifier.trim().length < 5) {
      setError(
        language === 'ar'
          ? 'يرجى إدخال رقم الجوال أو البريد الإلكتروني.'
          : 'Please enter a valid phone or email.'
      );
      return;
    }
    if (password.trim().length < 4) {
      setError(
        language === 'ar' ? 'كلمة المرور يجب أن لا تقل عن 4 أحرف.' : 'Password must be at least 4 characters.'
      );
      return;
    }
    if (role === 'driver' && vehiclePlate.trim().length < 2) {
      setError(
        language === 'ar'
          ? 'يرجى إدخال رقم اللوحة أو نوع الشاحنة.'
          : 'Please enter your truck model or plate number.'
      );
      return;
    }

    setError('');
    onLogin({
      role,
      name: name.trim(),
      identifier: identifier.trim(),
      vehiclePlate: role === 'driver' ? vehiclePlate.trim() : undefined,
      workshopId: role === 'workshop' ? workshopId : undefined,
      loggedInAt: new Date().toISOString(),
    });
  };

  return (
    <div
      className="stage-3d-auth min-h-screen px-5 py-8 text-[#F1F3F6]"
      data-testid="auth-login-portal"
      data-role={role}
    >
      <div className="mx-auto flex max-w-[1160px] flex-col gap-8">
        {/* Clean Top Strip */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="font-display text-3xl font-extrabold tracking-wide text-[#F5B800]">
              hemoservice
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleLanguage}
              className="btn-3d-steel rounded-lg px-3.5 py-2 text-xs font-bold"
            >
              {language === 'ar' ? 'English' : 'العربية'}
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="btn-3d-steel rounded-lg px-3.5 py-2 text-xs font-semibold"
              >
                {language === 'ar' ? 'العودة للمنصة' : 'Back to Platform'}
              </button>
            )}
          </div>
        </div>

        {/* Hero Heading */}
        <div className="max-w-2xl">
          <h1 className="text-balance text-3xl font-extrabold text-white sm:text-4xl">
            {language === 'ar'
              ? 'بوابة الدخول الموحدة لمنصة hemoservice'
              : 'hemoservice Unified 3D Access Portal'}
          </h1>
          <p className="mt-2 text-sm text-[#9AA4B5]">
            {language === 'ar'
              ? 'اختر حسابك للدخول إلى لوحة السائق أو الورشة أو غرفة عمليات الدسباتش بتصميم ثلاثي الأبعاد وتغطية OpenStreetMap حية.'
              : 'Choose your role portal to enter Driver Dispatch, Workshop Command, or Central Operations.'}
          </p>
        </div>

        {/* 3D Role Selector Cards */}
        <div className="grid gap-4 md:grid-cols-3">
          {(['driver', 'workshop', 'dispatch'] as UserRole[]).map((r) => {
            const info = ROLE_META[r];
            const Icon = info.icon;
            const active = r === role;
            return (
              <button
                key={r}
                type="button"
                onClick={() => handleSelectRole(r)}
                className={`card-3d-tilt flex flex-col items-start rounded-2xl border p-5 text-start ${
                  active
                    ? 'border-[#F5B800] bg-gradient-to-br from-[#1C212A] to-[#12161D]'
                    : 'border-[#272E3B] bg-[#12161D]/90'
                }`}
              >
                <div
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10"
                  style={{ backgroundColor: `${info.accent}1A`, color: info.accent }}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-lg font-bold text-white">
                  {language === 'ar' ? info.titleAr : info.titleEn}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#9AA4B5]">
                  {language === 'ar' ? info.subAr : info.subEn}
                </p>
              </button>
            );
          })}
        </div>

        {/* 3D Role-Specific Login Form Card (re-triggers 3D enter animation on role change) */}
        <div
          key={role}
          className="page-transition-3d surface-3d mx-auto w-full max-w-xl rounded-2xl p-6 sm:p-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#272D38] pb-4">
            <div className="flex items-center gap-3">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10"
                style={{ backgroundColor: `${meta.accent}1F`, color: meta.accent }}
              >
                <RoleIcon className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">
                  {language === 'ar' ? meta.titleAr : meta.titleEn}
                </h3>
                <p className="text-[11px] text-[#9AA4B5]">
                  {language === 'ar' ? 'تسجيل دخول آمن إلى hemoservice' : 'Secure sign-in to hemoservice'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleFillDemo}
              className="btn-3d-steel rounded-lg px-3 py-1.5 text-xs font-semibold text-[#F5B800]"
            >
              {language === 'ar' ? 'تعبئة بيانات تجريبية' : 'Fill Demo Info'}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <label className="block text-xs font-semibold text-[#CFD6E3]">
              {language === 'ar' ? 'الاسم الكامل' : 'Full Name'} *
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={language === 'ar' ? meta.demoNameAr : meta.demoNameEn}
                className="recessed-input mt-1.5 w-full rounded-lg px-3.5 py-2.5 text-sm text-white"
              />
            </label>

            <label className="block text-xs font-semibold text-[#CFD6E3]">
              {role === 'driver'
                ? language === 'ar'
                  ? 'رقم الجوال أو البريد الإلكتروني'
                  : 'Mobile Phone or Email'
                : language === 'ar'
                  ? 'البريد الإلكتروني الرسمي'
                  : 'Work Email'} *
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                dir="ltr"
                placeholder={meta.demoId}
                className="recessed-input mt-1.5 w-full rounded-lg px-3.5 py-2.5 font-mono text-sm text-white"
              />
            </label>

            {role === 'driver' && (
              <label className="block text-xs font-semibold text-[#CFD6E3]">
                {language === 'ar' ? 'نوع الشاحنة / رقم اللوحة' : 'Truck Model / Plate Number'} *
                <input
                  type="text"
                  value={vehiclePlate}
                  onChange={(e) => setVehiclePlate(e.target.value)}
                  placeholder="Mercedes Actros · KSA 4821"
                  className="recessed-input mt-1.5 w-full rounded-lg px-3.5 py-2.5 text-sm text-white"
                />
              </label>
            )}

            {role === 'workshop' && (
              <label className="block text-xs font-semibold text-[#CFD6E3]">
                {language === 'ar' ? 'اختر الورشة المرتبطة' : 'Assigned Workshop'}
                <select
                  value={workshopId}
                  onChange={(e) => setWorkshopId(e.target.value)}
                  className="recessed-input mt-1.5 w-full rounded-lg px-3.5 py-2.5 text-sm text-white"
                >
                  {workshops.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {language === 'ar' ? ws.nameAr : ws.nameEn}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="block text-xs font-semibold text-[#CFD6E3]">
              {language === 'ar' ? 'كلمة المرور' : 'Password'} *
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                dir="ltr"
                placeholder="••••••••"
                className="recessed-input mt-1.5 w-full rounded-lg px-3.5 py-2.5 font-mono text-sm text-white"
              />
            </label>

            {error && (
              <p className="rounded-lg border border-[#7F1D1D] bg-[#3B1212] px-3 py-2 text-xs text-[#FCA5A5]">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="btn-3d-amber flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-extrabold"
            >
              <LogIn className="h-4 w-4" />
              <span>
                {language === 'ar'
                  ? role === 'driver'
                    ? 'الدخول إلى حساب السائق'
                    : role === 'workshop'
                      ? 'الدخول إلى بوابة الورشة'
                      : 'الدخول إلى غرفة الدسباتش'
                  : `Enter ${meta.titleEn}`}
              </span>
              <ArrowRight className={`h-4 w-4 ${language === 'ar' ? 'rotate-180' : ''}`} />
            </button>

            <div className="flex items-center justify-center gap-2 pt-1 text-[11px] text-[#7E8799]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#4ADE80]" />
              <span>
                {language === 'ar'
                  ? 'بيانات الدخول تحفظ محلياً في المتصفح للتجربة الفورية.'
                  : 'Demo session is stored locally in your browser for instant testing.'}
              </span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
