import React, { useEffect, useState } from "react";
import { Eye, EyeOff, Globe, Mail } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import { TRANSLATIONS, type Locale } from "../i18n/translations";

type AuthMode = "login" | "signup" | "forgot" | "update-password";

export function LoginPage({
  locale,
  onToggleLocale,
}: {
  locale: Locale;
  onToggleLocale: () => void;
}) {
  const t = TRANSLATIONS[locale];
  const { signIn, resetPassword } = useAuth();
  const [mode, setMode] = useState<AuthMode>("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (window.location.hash.includes("type=recovery")) {
      setMode("update-password");
    }
  }, []);

  function switchMode(next: AuthMode) {
    setMode(next);
    setError(null);
    setMessage(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSubmitting(true);

    try {
      if (mode === "login") {
        const err = await signIn(email.trim(), password);
        if (err) setError(err);
      } else if (mode === "signup") {
        if (!supabase) {
          setError("Supabase is not configured");
        } else {
          const { data, error: signUpErr } = await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: {
              emailRedirectTo: window.location.origin,
              data: { full_name: fullName.trim() },
            },
          });
          if (signUpErr) setError(signUpErr.message);
          else if (!data.session) {
            setMessage(
              "Account created. Check your email to confirm before signing in."
            );
          }
        }
      } else if (mode === "forgot") {
        const err = await resetPassword(email.trim());
        if (err) setError(err);
        else setMessage(t.resetSent);
      } else if (mode === "update-password") {
        if (password !== confirmPassword) {
          setError("Passwords do not match");
        } else if (!supabase) {
          setError("Supabase is not configured");
        } else {
          const { error: updErr } = await supabase.auth.updateUser({ password });
          if (updErr) setError(updErr.message);
          else {
            setMessage("Password updated. You can now sign in.");
            setMode("login");
          }
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMagicLink() {
    if (!email.trim()) {
      setError("Enter your email address first to receive a magic login link.");
      return;
    }
    if (!supabase) return;
    setError(null);
    setMessage(null);
    const { error: otpErr } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    if (otpErr) setError(otpErr.message);
    else setMessage("Magic login link sent to your email.");
  }

  async function handleGoogleOAuth() {
    if (!supabase) return;
    setError(null);
    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (oauthErr) setError(oauthErr.message);
  }

  const isAr = locale === "ar";
  const titleText =
    mode === "login"
      ? isAr
        ? "مرحباً بعودتك"
        : "Welcome Back"
      : mode === "signup"
        ? isAr
          ? "إنشاء حساب"
          : "Create Account"
        : mode === "forgot"
          ? t.resetPasswordTitle
          : isAr
            ? "تعيين كلمة مرور جديدة"
            : "Set New Password";

  const subtitleText =
    mode === "login"
      ? isAr
        ? "يرجى تسجيل الدخول إلى حسابك"
        : "Please login to your account"
      : mode === "signup"
        ? isAr
          ? "أنشئ حساب بوابة HR360 الخاص بك"
          : "Create your HR360 portal account"
        : mode === "forgot"
          ? isAr
            ? "أدخل بريدك الإلكتروني لاستلام رابط إعادة التعيين"
            : "Enter your email to receive a reset link"
          : isAr
            ? "اختر كلمة مرور جديدة وقوية"
            : "Choose a strong new password";

  return (
    <main className="split-auth-page" dir={isAr ? "rtl" : "ltr"}>
      <div className="split-auth-container">
        {/* Left Orange Hero Card */}
        <section className="split-auth-hero">
          <div>
            {isAr ? (
              <h2>
                بسّط إدارة
                <br />
                الموارد البشرية عبر{" "}
                <span style={{ position: "relative", display: "inline-block" }}>
                  لوحة التحكم.
                  <svg
                    viewBox="0 0 180 14"
                    fill="none"
                    style={{
                      position: "absolute",
                      left: 0,
                      bottom: "-6px",
                      width: "100%",
                      height: "12px",
                    }}
                  >
                    <path
                      d="M3 10C48 3 128 2 177 8"
                      stroke="rgba(255,255,255,0.88)"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              </h2>
            ) : (
              <h2>
                Simplify
                <br />
                management with
                <br />
                our{" "}
                <span style={{ position: "relative", display: "inline-block" }}>
                  dashboard.
                  <svg
                    viewBox="0 0 180 14"
                    fill="none"
                    style={{
                      position: "absolute",
                      left: 0,
                      bottom: "-6px",
                      width: "100%",
                      height: "12px",
                    }}
                  >
                    <path
                      d="M3 10C48 3 128 2 177 8"
                      stroke="rgba(255,255,255,0.88)"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              </h2>
            )}
            <p className="split-auth-hero-sub">
              {isAr
                ? "أدر شؤون الموظفين والحضور والإجازات والرواتب بسهولة عبر نظام متكامل وواضح."
                : "Simplify your HR, attendance, leave and payroll management with our user-friendly admin dashboard."}
            </p>
          </div>

          <div className="split-auth-illustration" aria-hidden="true">
            <img
              src="/login-team.png"
              alt="HR360 team"
              style={{
                width: "100%",
                maxWidth: "390px",
                height: "auto",
                display: "block",
                objectFit: "contain",
              }}
            />
          </div>
        </section>

        {/* Right Auth Form Column */}
        <section className="split-auth-form-col">
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "8px" }}>
            <button
              type="button"
              onClick={onToggleLocale}
              className="split-auth-link-muted"
              style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
            >
              <Globe size={13} />
              {t.switchLang}
            </button>
          </div>

          <div className="split-auth-brand">
            <span className="split-auth-brand-icon">HR</span>
            <span className="split-auth-brand-name">HR360</span>
          </div>

          <h1 className="split-auth-title">{titleText}</h1>
          <p className="split-auth-subtitle">{subtitleText}</p>

          {!isSupabaseConfigured ? (
            <div className="auth-alert" role="alert" style={{ marginBottom: "14px" }}>
              <strong>{t.configMissingTitle}:</strong> {t.configMissingDesc}
            </div>
          ) : null}

          {error ? (
            <div className="auth-alert" role="alert" style={{ marginBottom: "14px" }}>
              {error}
            </div>
          ) : null}

          {message ? (
            <div className="auth-message" role="status" style={{ marginBottom: "14px" }}>
              {message}
            </div>
          ) : null}

          <form onSubmit={handleSubmit}>
            {mode === "signup" ? (
              <div className="split-auth-input-wrap">
                <input
                  type="text"
                  required
                  className="split-auth-input"
                  placeholder={isAr ? "الاسم الكامل" : "Full name"}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
            ) : null}

            {mode !== "update-password" ? (
              <div className="split-auth-input-wrap">
                <input
                  type="email"
                  required
                  autoComplete="email"
                  className="split-auth-input"
                  placeholder={isAr ? "البريد الإلكتروني" : "Email address"}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            ) : null}

            {mode !== "forgot" ? (
              <div className="split-auth-input-wrap">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  className="split-auth-input"
                  style={{ paddingInlineEnd: "44px" }}
                  placeholder={
                    mode === "update-password"
                      ? isAr
                        ? "كلمة المرور الجديدة"
                        : "New password"
                      : isAr
                        ? "كلمة المرور"
                        : "Password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="split-auth-eye"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            ) : null}

            {mode === "update-password" ? (
              <div className="split-auth-input-wrap">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  className="split-auth-input"
                  placeholder={isAr ? "تأكيد كلمة المرور الجديدة" : "Confirm new password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            ) : null}

            {mode === "login" ? (
              <div className="split-auth-forgot-row">
                <button
                  type="button"
                  className="split-auth-link-muted"
                  onClick={() => switchMode("forgot")}
                >
                  {t.forgotPassword}
                </button>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting || !isSupabaseConfigured}
              className="split-auth-submit"
            >
              {mode === "login"
                ? t.signIn
                : mode === "signup"
                  ? isAr
                    ? "إنشاء حساب"
                    : "Sign Up"
                  : mode === "forgot"
                    ? t.sendResetLink
                    : isAr
                      ? "تحديث كلمة المرور"
                      : "Update Password"}
            </button>
          </form>

          {mode === "login" ? (
            <>
              <div className="split-auth-divider">
                {isAr ? "أو سجل الدخول عبر" : "Or Login with"}
              </div>
              <div className="split-auth-socials">
                <button
                  type="button"
                  className="split-auth-social-btn"
                  onClick={() => void handleGoogleOAuth()}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.4c-.2 1.2-.9 2.3-2 3l3.2 2.5c1.9-1.7 3-4.3 3-7.4 0-.7-.1-1.4-.2-2H12z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 .9-3.4.9-2.6 0-4.8-1.8-5.6-4.2H3.1v2.6C4.7 19.7 8.1 22 12 22z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M6.4 13.8c-.2-.6-.3-1.2-.3-1.8s.1-1.2.3-1.8V7.6H3.1C2.4 9 2 10.5 2 12s.4 3 1.1 4.4l3.3-2.6z"
                    />
                    <path
                      fill="#4285F4"
                      d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9C17 3 14.7 2 12 2 8.1 2 4.7 4.3 3.1 7.6l3.3 2.6C7.2 7.8 9.4 6 12 6z"
                    />
                  </svg>
                  {isAr ? "جوجل" : "Google"}
                </button>
                <button
                  type="button"
                  className="split-auth-social-btn"
                  onClick={() => void handleMagicLink()}
                >
                  <Mail size={16} color="#2563eb" />
                  {isAr ? "رابط سحري" : "Magic Link"}
                </button>
              </div>
            </>
          ) : null}

          <div className="split-auth-footer">
            {mode === "login" ? (
              <>
                {isAr ? "ليس لديك حساب؟" : "Don't have an account?"}
                <button
                  type="button"
                  className="split-auth-accent-link"
                  onClick={() => switchMode("signup")}
                >
                  {isAr ? "إنشاء حساب" : "Signup"}
                </button>
              </>
            ) : (
              <>
                {isAr ? "لديك حساب بالفعل؟" : "Already have an account?"}
                <button
                  type="button"
                  className="split-auth-accent-link"
                  onClick={() => switchMode("login")}
                >
                  {t.signIn}
                </button>
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
