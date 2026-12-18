import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import {
  loginWithEmail,
  registerWithEmail,
  requestPasswordReset,
  sendVerification,
  signInWithGoogle,
  updateAuthDisplayName,
} from '../lib/firebase';
import { ensureUserProfile, isUsernameAvailable } from '../services/firestoreService';
import { loginSchema, registerSchema } from '../../shared/validation';
import { useAuthStore } from '../stores/useAuthStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useToastStore } from '../stores/useToastStore';
import { useT } from '../i18n/translations';
import { useUiCopy } from '../i18n/uiCopy';
import type { Language } from '../../shared/types';

interface AuthCopy {
  homeAria: string;
  opNotAllowed: string;
  invalidCred: string;
  emailInUse: string;
  popupClosed: string;
  tooMany: string;
  generic: string;
  welcomeBack: string;
  signedIn: string;
  accountReady: string;
  enterValidCreds: string;
  reviewDetails: string;
  usernameTaken: string;
  verifySentTitle: string;
  verifySentDesc: string;
  usernameHint: string;
  passwordHint: string;
  invalidEmail: string;
  passwordRequired: string;
  passwordTooShort: string;
  passwordTooLong: string;
  passwordWeak: string;
  passwordMismatch: string;
  usernameInvalid: string;
  resetBefore: string;
  resetAfter: string;
}

const AUTH_EXTRA: Record<Language, AuthCopy> = {
  en: {
    homeAria: 'EASYCHESS home',
    opNotAllowed:
      'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method). Use Google Sign-In or enable it in your Firebase project.',
    invalidCred: 'Invalid email or password.',
    emailInUse: 'An account with this email already exists.',
    popupClosed: 'Sign-in popup was closed before completing.',
    tooMany: 'Too many attempts. Please wait a moment and try again.',
    generic: 'Authentication failed. Please try again.',
    welcomeBack: 'Welcome back',
    signedIn: 'Signed in',
    accountReady: 'Account ready',
    enterValidCreds: 'Enter valid credentials.',
    reviewDetails: 'Please review your registration details.',
    usernameTaken: 'That username is already taken or reserved.',
    verifySentTitle: 'Verification email sent',
    verifySentDesc: 'Confirm your email address to activate your player profile.',
    usernameHint: '3–24 letters, numbers, or underscores.',
    passwordHint: 'At least 8 characters with a letter and a number.',
    invalidEmail: 'Enter a valid email address.',
    passwordRequired: 'Password is required.',
    passwordTooShort: 'Password must be at least 8 characters.',
    passwordTooLong: 'Password is too long.',
    passwordWeak: 'Password must include at least one letter and one number.',
    passwordMismatch: 'Passwords do not match.',
    usernameInvalid: 'Username must be 3–24 letters, numbers, or underscores and not reserved.',
    resetBefore: 'If an account matches ',
    resetAfter: ', a password reset link has been sent.',
  },
  uz: {
    homeAria: 'EASYCHESS bosh sahifa',
    opNotAllowed:
      "Email/parol orqali kirish Firebase konsolida yoqilmagan (Authentication → Sign-in method). Google orqali kiring yoki loyihada yoqing.",
    invalidCred: "Email yoki parol noto'g'ri.",
    emailInUse: "Bu email bilan hisob allaqachon mavjud.",
    popupClosed: "Kirish oynasi yakunlanmasdan yopildi.",
    tooMany: "Urinishlar soni juda ko'p. Biroz kutib qayta urining.",
    generic: "Autentifikatsiya amalga oshmadi. Qayta urinib ko'ring.",
    welcomeBack: 'Xush kelibsiz',
    signedIn: 'Tizimga kirdingiz',
    accountReady: 'Hisob tayyor',
    enterValidCreds: "To'g'ri ma'lumotlarni kiriting.",
    reviewDetails: "Ro'yxatdan o'tish ma'lumotlarini tekshiring.",
    usernameTaken: 'Bu foydalanuvchi nomi band yoki zahiralangan.',
    verifySentTitle: 'Tasdiqlash xati yuborildi',
    verifySentDesc: "Profilingizni faollashtirish uchun email manzilingizni tasdiqlang.",
    usernameHint: '3–24 ta harf, raqam yoki pastki chiziq (_).',
    passwordHint: 'Kamida 8 ta belgi, bitta harf va bitta raqam.',
    invalidEmail: "To'g'ri email manzilini kiriting.",
    passwordRequired: 'Parol kiritilishi shart.',
    passwordTooShort: 'Parol kamida 8 ta belgidan iborat bo‘lishi kerak.',
    passwordTooLong: 'Parol juda uzun.',
    passwordWeak: 'Parolda kamida bitta harf va bitta raqam bo‘lishi kerak.',
    passwordMismatch: 'Parollar bir-biriga mos emas.',
    usernameInvalid: "Foydalanuvchi nomi 3–24 ta harf, raqam yoki pastki chiziq bo‘lishi va band bo‘lmasligi kerak.",
    resetBefore: 'Agar ',
    resetAfter: " manziliga tegishli hisob bo'lsa, parolni tiklash havolasi yuborildi.",
  },
  ru: {
    homeAria: 'Главная EASYCHESS',
    opNotAllowed:
      'Вход по email/паролю не включён в Firebase Console (Authentication → Sign-in method). Используйте вход через Google или включите его в проекте.',
    invalidCred: 'Неверный email или пароль.',
    emailInUse: 'Аккаунт с этим email уже существует.',
    popupClosed: 'Окно входа было закрыто до завершения.',
    tooMany: 'Слишком много попыток. Подождите немного и попробуйте снова.',
    generic: 'Ошибка аутентификации. Попробуйте ещё раз.',
    welcomeBack: 'С возвращением',
    signedIn: 'Вы вошли в систему',
    accountReady: 'Аккаунт готов',
    enterValidCreds: 'Введите корректные данные.',
    reviewDetails: 'Проверьте данные регистрации.',
    usernameTaken: 'Это имя пользователя уже занято или зарезервировано.',
    verifySentTitle: 'Письмо для подтверждения отправлено',
    verifySentDesc: 'Подтвердите адрес email, чтобы активировать профиль игрока.',
    usernameHint: '3–24 буквы, цифры или символ подчёркивания.',
    passwordHint: 'Минимум 8 символов, включая букву и цифру.',
    invalidEmail: 'Введите корректный адрес email.',
    passwordRequired: 'Введите пароль.',
    passwordTooShort: 'Пароль должен содержать минимум 8 символов.',
    passwordTooLong: 'Пароль слишком длинный.',
    passwordWeak: 'Пароль должен содержать хотя бы одну букву и одну цифру.',
    passwordMismatch: 'Пароли не совпадают.',
    usernameInvalid: 'Имя должно содержать 3–24 буквы, цифры или «_» и не быть зарезервированным.',
    resetBefore: 'Если аккаунт с адресом ',
    resetAfter: ' существует, ссылка для сброса пароля отправлена.',
  },
};

function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const language = useSettingsStore((s) => s.language);
  const ex = AUTH_EXTRA[language];
  return (
    <div className="min-h-screen bg-[#090B12] text-[#F4F5FA] flex flex-col justify-center items-center px-4 py-12">
      <Link to="/" className="mb-8" aria-label={ex.homeAria}>
        <BrandMark size="lg" />
      </Link>
      <div className="w-full max-w-md bg-[#171C2B] border border-white/10 rounded-xl p-7 sm:p-8 shadow-2xl">
        <h1 className="text-2xl font-bold text-[#F4F5FA]">{title}</h1>
        <p className="text-sm text-[#9299AD] mt-1.5">{subtitle}</p>
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}

function formatAuthError(err: unknown, lang: Language): string {
  const ex = AUTH_EXTRA[lang];
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('auth/operation-not-allowed')) return ex.opNotAllowed;
  if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password') || msg.includes('auth/user-not-found')) {
    return ex.invalidCred;
  }
  if (msg.includes('auth/email-already-in-use')) return ex.emailInUse;
  if (msg.includes('auth/popup-closed-by-user')) return ex.popupClosed;
  if (msg.includes('auth/too-many-requests')) return ex.tooMany;
  return ex.generic;
}

function formatZodIssue(issue: { path: PropertyKey[]; message: string } | undefined, lang: Language, fallback: string): string {
  if (!issue) return fallback;
  const ex = AUTH_EXTRA[lang];
  const field = String(issue.path[0] ?? '');
  const m = issue.message;
  if (field === 'email' || m.includes('valid email')) return ex.invalidEmail;
  if (field === 'username') return ex.usernameInvalid;
  if (field === 'confirmPassword' || m.includes('do not match')) return ex.passwordMismatch;
  if (m.includes('required')) return ex.passwordRequired;
  if (m.includes('at least 8')) return ex.passwordTooShort;
  if (m.includes('too long')) return ex.passwordTooLong;
  if (m.includes('letter and one number')) return ex.passwordWeak;
  return fallback;
}

export function LoginPage() {
  const t = useT();
  const u = useUiCopy();
  const language = useSettingsStore((s) => s.language);
  const ex = AUTH_EXTRA[language];
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const pushToast = useToastStore((s) => s.push);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleGoogle = async () => {
    setError('');
    setBusy(true);
    try {
      const cred = await signInWithGoogle();
      const synced = await ensureUserProfile(cred.user);
      setAuth({ user: cred.user, ...synced });
      pushToast({ title: ex.welcomeBack, tone: 'success' });
      navigate('/lobby');
    } catch (err) {
      setError(formatAuthError(err, language));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(formatZodIssue(parsed.error.issues[0], language, ex.enterValidCreds));
      return;
    }
    setBusy(true);
    try {
      const cred = await loginWithEmail(parsed.data.email, parsed.data.password);
      const synced = await ensureUserProfile(cred.user);
      setAuth({ user: cred.user, ...synced });
      pushToast({ title: ex.signedIn, tone: 'success' });
      navigate('/lobby');
    } catch (err) {
      setError(formatAuthError(err, language));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title={t.auth.loginTitle} subtitle={t.auth.loginSubtitle}>
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleGoogle()}
        className="w-full py-2.5 px-4 rounded-lg bg-[#F4F5FA] hover:bg-white text-[#090B12] text-sm font-semibold transition-colors disabled:opacity-50"
      >
        {t.auth.googleCta}
      </button>

      <div className="my-5 flex items-center gap-3 text-xs text-[#9299AD]">
        <span className="h-px flex-1 bg-white/10" />
        <span>{t.auth.orEmail}</span>
        <span className="h-px flex-1 bg-white/10" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div className="p-3 rounded-lg bg-[#FF526B]/12 border border-[#FF526B]/30 text-xs text-[#FF8A9B]">
            {error}
          </div>
        )}
        <div>
          <label htmlFor="login-email" className="block text-xs font-semibold text-[#9299AD] mb-1.5">
            {t.auth.email}
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#111522] border border-white/10 text-sm text-[#F4F5FA] focus:border-[#7657FF] focus:outline-none"
          />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="login-password" className="text-xs font-semibold text-[#9299AD]">
              {t.auth.password}
            </label>
            <Link to="/forgot-password" className="text-xs text-[#28C5FF] hover:underline">
              {t.auth.forgotLink}
            </Link>
          </div>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#111522] border border-white/10 text-sm text-[#F4F5FA] focus:border-[#7657FF] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="w-full py-2.5 px-4 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] disabled:opacity-50 text-sm font-semibold text-white transition-colors"
        >
          {busy ? u.auth.loggingIn : t.auth.submitLogin}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-[#9299AD]">
        {t.auth.noAccount}{' '}
        <Link to="/register" className="text-[#28C5FF] font-semibold hover:underline">
          {t.nav.register}
        </Link>
      </p>
    </AuthShell>
  );
}

export function RegisterPage() {
  const t = useT();
  const u = useUiCopy();
  const language = useSettingsStore((s) => s.language);
  const ex = AUTH_EXTRA[language];
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const pushToast = useToastStore((s) => s.push);

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleGoogle = async () => {
    setError('');
    setBusy(true);
    try {
      const cred = await signInWithGoogle();
      const synced = await ensureUserProfile(cred.user, username || undefined);
      setAuth({ user: cred.user, ...synced });
      pushToast({ title: ex.accountReady, tone: 'success' });
      navigate('/lobby');
    } catch (err) {
      setError(formatAuthError(err, language));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = registerSchema.safeParse({ username, email, password, confirmPassword });
    if (!parsed.success) {
      setError(formatZodIssue(parsed.error.issues[0], language, ex.reviewDetails));
      return;
    }
    setBusy(true);
    try {
      const available = await isUsernameAvailable(parsed.data.username);
      if (!available) {
        setError(ex.usernameTaken);
        setBusy(false);
        return;
      }
      const cred = await registerWithEmail(parsed.data.email, parsed.data.password);
      await updateAuthDisplayName(parsed.data.username);
      await sendVerification().catch(() => undefined);
      setAuth({ user: cred.user, profile: null, privateInfo: null, isAdmin: false });
      pushToast({
        title: ex.verifySentTitle,
        description: ex.verifySentDesc,
        tone: 'success',
      });
      navigate('/lobby');
    } catch (err) {
      setError(formatAuthError(err, language));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title={t.auth.registerTitle} subtitle={t.auth.registerSubtitle}>
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleGoogle()}
        className="w-full py-2.5 px-4 rounded-lg bg-[#F4F5FA] hover:bg-white text-[#090B12] text-sm font-semibold transition-colors disabled:opacity-50"
      >
        {t.auth.googleCta}
      </button>

      <div className="my-5 flex items-center gap-3 text-xs text-[#9299AD]">
        <span className="h-px flex-1 bg-white/10" />
        <span>{t.auth.orEmail}</span>
        <span className="h-px flex-1 bg-white/10" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div className="p-3 rounded-lg bg-[#FF526B]/12 border border-[#FF526B]/30 text-xs text-[#FF8A9B]">
            {error}
          </div>
        )}
        <div>
          <label htmlFor="reg-username" className="block text-xs font-semibold text-[#9299AD] mb-1.5">
            {t.auth.username}
          </label>
          <input
            id="reg-username"
            type="text"
            maxLength={24}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Grandmaster_UZ"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#111522] border border-white/10 text-sm text-[#F4F5FA] focus:border-[#7657FF] focus:outline-none"
          />
          <p className="text-[11px] text-[#9299AD] mt-1">{ex.usernameHint}</p>
        </div>
        <div>
          <label htmlFor="reg-email" className="block text-xs font-semibold text-[#9299AD] mb-1.5">
            {t.auth.email}
          </label>
          <input
            id="reg-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#111522] border border-white/10 text-sm text-[#F4F5FA] focus:border-[#7657FF] focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="reg-password" className="block text-xs font-semibold text-[#9299AD] mb-1.5">
            {t.auth.password}
          </label>
          <input
            id="reg-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#111522] border border-white/10 text-sm text-[#F4F5FA] focus:border-[#7657FF] focus:outline-none"
          />
          <p className="text-[11px] text-[#9299AD] mt-1">{ex.passwordHint}</p>
        </div>
        <div>
          <label htmlFor="reg-confirm" className="block text-xs font-semibold text-[#9299AD] mb-1.5">
            {t.auth.confirmPassword}
          </label>
          <input
            id="reg-confirm"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#111522] border border-white/10 text-sm text-[#F4F5FA] focus:border-[#7657FF] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="w-full py-2.5 px-4 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] disabled:opacity-50 text-sm font-semibold text-white transition-colors"
        >
          {busy ? u.auth.registering : t.auth.submitRegister}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-[#9299AD]">
        {t.auth.haveAccount}{' '}
        <Link to="/login" className="text-[#28C5FF] font-semibold hover:underline">
          {t.nav.signIn}
        </Link>
      </p>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const t = useT();
  const u = useUiCopy();
  const language = useSettingsStore((s) => s.language);
  const ex = AUTH_EXTRA[language];
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.includes('@')) {
      setError(ex.invalidEmail);
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(email.trim());
      setSent(true);
    } catch (err) {
      setError(formatAuthError(err, language));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title={t.auth.forgotTitle} subtitle={t.auth.forgotSubtitle}>
      {sent ? (
        <div className="space-y-4">
          <div className="p-4 rounded-lg bg-[#27D980]/12 border border-[#27D980]/30 text-sm text-[#98F2C4]">
            {ex.resetBefore}
            <span className="font-semibold">{email}</span>
            {ex.resetAfter}
          </div>
          <Link
            to="/login"
            className="block text-center py-2.5 rounded-lg bg-[#7657FF] text-sm font-semibold text-white"
          >
            {t.auth.backToLogin}
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && (
            <div className="p-3 rounded-lg bg-[#FF526B]/12 border border-[#FF526B]/30 text-xs text-[#FF8A9B]">
              {error}
            </div>
          )}
          <div>
            <label htmlFor="reset-email" className="block text-xs font-semibold text-[#9299AD] mb-1.5">
              {t.auth.email}
            </label>
            <input
              id="reset-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#111522] border border-white/10 text-sm text-[#F4F5FA] focus:border-[#7657FF] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 px-4 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] disabled:opacity-50 text-sm font-semibold text-white"
          >
            {busy ? u.auth.sending : t.auth.submitReset}
          </button>
          <div className="text-center pt-2">
            <Link to="/login" className="text-xs text-[#9299AD] hover:text-[#F4F5FA]">
              {t.auth.backToLogin}
            </Link>
          </div>
        </form>
      )}
    </AuthShell>
  );
}
