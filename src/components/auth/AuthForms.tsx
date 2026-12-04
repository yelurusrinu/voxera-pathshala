"use client";

import { Eye, EyeOff, MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { Button, SegmentedTabs, TextField, cx } from "@/components/ui";
import { authClient, googleEnabled, safeNext, signIn, signUp } from "@/lib/auth-client";

type AuthError = { code?: string; message?: string; status?: number } | null | undefined;

const ERRORS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password do not match. Check them and try again, or reset your password.",
  USER_ALREADY_EXISTS: "There is already an account with this email. Please log in instead.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "There is already an account with this email. Please log in instead.",
  PASSWORD_TOO_SHORT: "Your password needs at least 8 characters.",
  INVALID_EMAIL: "That email address does not look right.",
  INVALID_TOKEN: "This reset link has expired or was already used. Ask for a new one.",
};

const GOOGLE_ERRORS: Record<string, string> = {
  account_not_linked: "There is already an account with this email. Log in with your email and password.",
  access_denied: "Google sign-in was cancelled.",
  signup_disabled: "New accounts cannot use Google sign-in right now.",
};

function message(error: AuthError): string {
  if (!error) return "";
  if (error.status === 429) return "Too many tries. Please wait a minute and try again.";
  return (error.code && ERRORS[error.code]) || "Something went wrong. Please try again.";
}

function useNext() {
  return safeNext(useSearchParams().get("next"));
}

function Banner({ text, tone = "danger" }: { text: string; tone?: "danger" | "ok" }) {
  if (!text) return null;
  const ok = tone === "ok";
  return (
    <p
      role={ok ? "status" : "alert"}
      className={cx(
        "rounded-btn border px-3.5 py-3 text-sm leading-relaxed",
        ok ? "border-success-line bg-success-soft text-ink" : "border-danger-line bg-danger-soft text-ink",
      )}
    >
      {text}
    </p>
  );
}

function PasswordField({ label, ...rest }: Omit<React.ComponentProps<typeof TextField>, "type" | "end">) {
  const [shown, setShown] = useState(false);
  return (
    <TextField
      {...rest}
      label={label}
      type={shown ? "text" : "password"}
      end={
        <button
          type="button"
          onClick={() => setShown((v) => !v)}
          aria-pressed={shown}
          aria-label={shown ? "Hide password" : "Show password"}
          className="-mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-btn text-muted hover:text-ink"
        >
          {shown ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      }
    />
  );
}

export function ClassSelect({ value, onChange, id }: { value: number; onChange: (grade: number) => void; id: string }) {
  return (
    <label htmlFor={id} className="block">
      <span className="mb-1.5 block text-sm font-semibold text-ink">Your class</span>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="min-h-11 w-full rounded-btn border border-line bg-surface px-3 text-base text-ink focus-visible:border-violet"
      >
        {[6, 7, 8, 9, 10, 11, 12].map((n) => (
          <option key={n} value={n}>
            Class {n}
          </option>
        ))}
      </select>
    </label>
  );
}

export function MediumPicker({ value, onChange }: { value: "English" | "Hindi"; onChange: (m: "English" | "Hindi") => void }) {
  return (
    <div>
      <span className="mb-1.5 block text-sm font-semibold text-ink">Medium you study in</span>
      <SegmentedTabs
        label="Medium"
        tone="accent"
        fullWidth
        value={value}
        onChange={onChange}
        options={[
          { value: "English", label: "English" },
          { value: "Hindi", label: "हिन्दी", lang: "hi" },
        ]}
      />
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function GoogleButton({ next, onError }: { next: string; onError: (text: string) => void }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    googleEnabled()
      .then((on) => live && setEnabled(on))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (!enabled) return null;
  return (
    <>
      <Button
        variant="secondary"
        size="md"
        fullWidth
        loading={busy}
        icon={<GoogleIcon />}
        onClick={async () => {
          setBusy(true);
          const { error } = await signIn.social({ provider: "google", callbackURL: next });
          if (error) {
            setBusy(false);
            onError("Google sign-in did not start. Please try again.");
          }
        }}
      >
        Continue with Google
      </Button>
      <div className="flex items-center gap-3 text-sm text-muted" role="presentation">
        <span className="h-px flex-1 bg-line" />
        or use your email
        <span className="h-px flex-1 bg-line" />
      </div>
    </>
  );
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = useNext();
  const google = params.getAll("error").includes("google")
    ? GOOGLE_ERRORS[params.getAll("error").find((c) => GOOGLE_ERRORS[c]) ?? ""] ?? "Google sign-in did not finish. Please try again."
    : "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(google);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    const { error: failed } = await signIn.email({ email: email.trim(), password });
    if (failed) {
      setBusy(false);
      setError(message(failed));
      return;
    }
    router.replace(next);
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {params.get("reset") === "1" && <Banner tone="ok" text="Your password is changed. Please log in." />}
      <Banner text={error} />
      <GoogleButton next={next} onError={setError} />
      <TextField label="Email" type="email" name="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <PasswordField label="Password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      <div className="-mt-2 text-right">
        <Link href="/forgot-password" className="inline-flex min-h-11 items-center text-sm font-semibold text-violet-strong underline-offset-2 hover:underline">
          Forgot your password?
        </Link>
      </div>
      <Button type="submit" size="lg" loading={busy} fullWidth>
        Log in
      </Button>
    </form>
  );
}

export function SignupForm() {
  const router = useRouter();
  const next = useNext();
  const gradeId = useId();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [grade, setGrade] = useState(10);
  const [medium, setMedium] = useState<"English" | "Hindi">("English");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError(ERRORS.PASSWORD_TOO_SHORT);
    setBusy(true);
    const { error: failed } = await signUp.email({ name: name.trim(), email: email.trim(), password, grade, medium });
    if (failed) {
      setBusy(false);
      setError(message(failed));
      return;
    }
    router.replace(next);
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Banner text={error} />
      <GoogleButton next={next} onError={setError} />
      <TextField label="Your name" name="name" autoComplete="name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      <TextField label="Email" type="email" name="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <PasswordField label="Password (at least 8 characters)" name="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
      <ClassSelect id={gradeId} value={grade} onChange={setGrade} />
      <MediumPicker value={medium} onChange={setMedium} />
      <Button type="submit" size="lg" loading={busy} fullWidth>
        Create my account
      </Button>
    </form>
  );
}

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    const { error: failed } = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: "/reset-password" });
    setBusy(false);
    if (failed) return setError(message(failed));
    setSent(true);
  };

  if (sent) {
    return (
      <div role="status" className="rounded-card border border-line bg-surface p-5 shadow-card">
        <MailCheck size={28} aria-hidden="true" className="text-violet-strong" />
        <h2 className="mt-3 font-display text-xl font-semibold text-ink">Check your email</h2>
        <p className="mt-1.5 text-base leading-relaxed text-muted">
          If there is an account for <span className="font-semibold text-ink">{email.trim()}</span>, we have sent a link to choose a new password. It may take a minute.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Banner text={error} />
      <TextField label="Email" type="email" name="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <Button type="submit" size="lg" loading={busy} fullWidth>
        Send me a reset link
      </Button>
    </form>
  );
}

export function ResetForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState(params.get("error") ? ERRORS.INVALID_TOKEN : "");
  const [busy, setBusy] = useState(false);

  if (!token) {
    return (
      <div className="flex flex-col gap-4">
        <Banner text={error || ERRORS.INVALID_TOKEN} />
        <Link href="/forgot-password" className="inline-flex min-h-11 items-center font-semibold text-violet-strong underline underline-offset-2">
          Get a new reset link
        </Link>
      </div>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError(ERRORS.PASSWORD_TOO_SHORT);
    if (password !== again) return setError("The two passwords are not the same.");
    setBusy(true);
    const { error: failed } = await authClient.resetPassword({ newPassword: password, token });
    if (failed) {
      setBusy(false);
      setError(message(failed));
      return;
    }
    router.replace("/login?reset=1");
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Banner text={error} />
      <PasswordField label="New password (at least 8 characters)" name="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
      <PasswordField label="Type it again" name="again" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
      <Button type="submit" size="lg" loading={busy} fullWidth>
        Save new password
      </Button>
    </form>
  );
}

export function AuthLink({ children, href }: { children: ReactNode; href: string }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center font-semibold text-violet-strong underline-offset-2 hover:underline">
      {children}
    </Link>
  );
}

export function SwitchLink({ href, children }: { href: string; children: ReactNode }) {
  const next = safeNext(useSearchParams().get("next"), "");
  return <AuthLink href={next ? `${href}?next=${encodeURIComponent(next)}` : href}>{children}</AuthLink>;
}
