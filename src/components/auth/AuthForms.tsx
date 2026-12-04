"use client";

import { Eye, EyeOff, MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";
import { Button, SegmentedTabs, TextField, cx } from "@/components/ui";
import {
  authClient,
  googleEnabled,
  resendVerification,
  safeNext,
  signIn,
  signInStudent,
  signInTeacher,
  signUpStudent,
  signUpTeacher,
} from "@/lib/auth-client";

type Errors = Record<string, string>;

const required = (v: string, text: string) => (v.trim() ? "" : text);
const emailProblem = (v: string) =>
  !v.trim()
    ? "Enter your email."
    : /^\S+@\S+\.\S+$/.test(v.trim())
      ? ""
      : "That email address does not look right.";
const passwordProblem = (v: string) =>
  v.length >= 8
    ? ""
    : v
      ? "Your password needs at least 8 characters."
      : "Choose a password.";
const problems = (all: Errors): Errors =>
  Object.fromEntries(Object.entries(all).filter(([, text]) => text));

function FieldError({ text }: { text?: string }) {
  return text ? (
    <p role="alert" className="-mt-2 text-sm font-semibold text-danger">
      {text}
    </p>
  ) : null;
}

type AuthError =
  { code?: string; message?: string; status?: number } | null | undefined;

const ERRORS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD:
    "That email and password do not match. Check them and try again, or reset your password.",
  USER_ALREADY_EXISTS:
    "There is already an account with this email. Please log in instead.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:
    "There is already an account with this email. Please log in instead.",
  PASSWORD_TOO_SHORT: "Your password needs at least 8 characters.",
  INVALID_EMAIL: "That email address does not look right.",
  INVALID_TOKEN:
    "This reset link has expired or was already used. Ask for a new one.",
  INVALID_USERNAME_OR_PASSWORD:
    "That username and password do not match. Check them and try again, or ask your teacher for a new password.",
  USERNAME_IS_ALREADY_TAKEN: "That username is taken. Try another one.",
  USERNAME_TOO_SHORT: "A username needs 3 to 20 letters, numbers or _.",
  USERNAME_TOO_LONG: "A username needs 3 to 20 letters, numbers or _.",
  INVALID_USERNAME: "A username needs 3 to 20 letters, numbers or _.",
  USERNAME_IS_INVALID: "A username needs 3 to 20 letters, numbers or _.",
  EMAIL_NOT_VERIFIED:
    "Please confirm your email first. Open the link we sent you, or ask for a new one below.",
};

const PLAIN = new Set([
  "BLOCKED",
  "WRONG_DOOR_TEACHER",
  "WRONG_DOOR_STUDENT",
  "TEACHER_GOOGLE",
]);

const GOOGLE_ERRORS: Record<string, string> = {
  account_not_linked:
    "There is already an account with this email. Log in with your email and password.",
  access_denied: "Google sign-in was cancelled.",
  signup_disabled: "New accounts cannot use Google sign-in right now.",
};

function message(error: AuthError): string {
  if (!error) return "";
  if (error.status === 429)
    return "Too many tries. Please wait a minute and try again.";
  if (error.code && ERRORS[error.code]) return ERRORS[error.code];
  // Our own sign-up and door checks already speak plain words; Better Auth's internal messages do not.
  if (
    error.message &&
    (PLAIN.has(error.code ?? "") ||
      error.code === "BAD_REQUEST" ||
      error.status === 400)
  )
    return error.message;
  return "Something went wrong. Please try again.";
}

function Banner({
  text,
  tone = "danger",
}: {
  text: string;
  tone?: "danger" | "ok";
}) {
  if (!text) return null;
  const ok = tone === "ok";
  return (
    <p
      role={ok ? "status" : "alert"}
      className={cx(
        "rounded-btn border px-3.5 py-3 text-sm leading-relaxed",
        ok
          ? "border-success-line bg-success-soft text-ink"
          : "border-danger-line bg-danger-soft text-ink",
      )}
    >
      {text}
    </p>
  );
}

function PasswordField({
  label,
  ...rest
}: Omit<React.ComponentProps<typeof TextField>, "type" | "end">) {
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
          {shown ? (
            <EyeOff size={18} aria-hidden="true" />
          ) : (
            <Eye size={18} aria-hidden="true" />
          )}
        </button>
      }
    />
  );
}

export function ClassSelect({
  value,
  onChange,
  id,
}: {
  value: number;
  onChange: (grade: number) => void;
  id: string;
}) {
  return (
    <label htmlFor={id} className="block">
      <span className="mb-1.5 block text-sm font-semibold text-ink">
        Your class
      </span>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="select min-h-11 w-full rounded-btn border border-line bg-surface px-3 text-base text-ink focus-visible:border-violet"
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

export function MediumPicker({
  value,
  onChange,
}: {
  value: "English" | "Hindi";
  onChange: (m: "English" | "Hindi") => void;
}) {
  return (
    <div>
      <span className="mb-1.5 block text-sm font-semibold text-ink">
        Medium you study in
      </span>
      <SegmentedTabs
        label="Medium"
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
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}

function GoogleButton({
  next,
  onError,
}: {
  next: string;
  onError: (text: string) => void;
}) {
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
          const { error } = await signIn.social({
            provider: "google",
            callbackURL: next,
          });
          if (error) {
            setBusy(false);
            onError("Google sign-in did not start. Please try again.");
          }
        }}
      >
        Continue with Google
      </Button>
      <div
        className="flex items-center gap-3 text-sm text-muted"
        role="presentation"
      >
        <span className="h-px flex-1 bg-line" />
        or use your email
        <span className="h-px flex-1 bg-line" />
      </div>
    </>
  );
}

type Door = "student" | "teacher";

const CHECK_KEY = "pathshala:check-email";

function rememberCheck(email: string, as: Door) {
  try {
    sessionStorage.setItem(CHECK_KEY, JSON.stringify({ email, as }));
  } catch {}
}

function WrongDoor({ code }: { code: string }) {
  const teacher = code === "WRONG_DOOR_TEACHER" || code === "TEACHER_GOOGLE";
  return (
    <div
      role="alert"
      className="rounded-btn border border-danger-line bg-danger-soft px-3.5 py-3 text-sm leading-relaxed text-ink"
    >
      {teacher ? "This is a teacher account. " : "This is a student account. "}
      <Link
        href={teacher ? "/teacher/login" : "/login"}
        className="font-semibold text-violet-strong underline underline-offset-2"
      >
        {teacher
          ? "Log in at Pathshala for Teachers"
          : "Log in on the student page"}
      </Link>
    </div>
  );
}

function ResendLink({ email, as }: { email: string; as: Door }) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  if (sent)
    return (
      <Banner
        tone="ok"
        text="If this email needs confirming, a new link is on its way. Check your inbox and spam folder."
      />
    );
  return (
    <Button
      variant="secondary"
      size="md"
      fullWidth
      loading={busy}
      onClick={async () => {
        setBusy(true);
        await resendVerification(email, as);
        setBusy(false);
        setSent(true);
      }}
    >
      Send the link again
    </Button>
  );
}

function LoginFormFor({ door }: { door: Door }) {
  const router = useRouter();
  const params = useSearchParams();
  const asked = safeNext(params.get("next"), "");
  const google = params.getAll("error").length
    ? (GOOGLE_ERRORS[
        params.getAll("error").find((c) => GOOGLE_ERRORS[c]) ?? ""
      ] ?? "Google sign-in did not finish. Please try again.")
    : "";
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(google);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const uid = useId();
  const [fields, setFields] = useState<Errors>({});
  const teacher = door === "teacher";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setCode("");
    const found = problems({
      login: required(
        login,
        teacher
          ? "Enter your organization email."
          : "Enter your email or username.",
      ),
      password: required(password, "Enter your password."),
    });
    setFields(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    const result = teacher
      ? await signInTeacher(login, password)
      : await signInStudent(login, password);
    if (!result.ok) {
      setBusy(false);
      setCode(result.code);
      setError(message(result));
      return;
    }
    router.replace(
      asked || (result.role === "teacher" ? "/teacher" : "/library"),
    );
    router.refresh();
  };

  const wrongDoor = code.startsWith("WRONG_DOOR") || code === "TEACHER_GOOGLE";
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      {params.get("reset") === "1" && (
        <Banner tone="ok" text="Your password is changed. Please log in." />
      )}
      {wrongDoor ? <WrongDoor code={code} /> : <Banner text={error} />}
      {code === "EMAIL_NOT_VERIFIED" && (
        <ResendLink email={login.trim()} as={door} />
      )}
      {!teacher && (
        <GoogleButton next={asked || "/library"} onError={setError} />
      )}
      {teacher ? (
        <>
          <TextField
            id={`${uid}-email`}
            label="Organization email"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            required
            aria-invalid={!!fields.login}
            value={login}
            onChange={(e) => setLogin(e.target.value)}
          />
          <FieldError text={fields.login} />
        </>
      ) : (
        <>
          <TextField
            id={`${uid}-username`}
            label="Email or username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            aria-invalid={!!fields.login}
            value={login}
            onChange={(e) => setLogin(e.target.value)}
          />
          <FieldError text={fields.login} />
        </>
      )}
      <PasswordField
        id={`${uid}-password`}
        label="Password"
        name="password"
        autoComplete="current-password"
        required
        aria-invalid={!!fields.password}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <FieldError text={fields.password} />
      <div className="-mt-2 text-right">
        <Link
          href="/forgot-password"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-violet-strong underline-offset-2 hover:underline"
        >
          Forgot your password?
        </Link>
      </div>
      {!teacher && (
        <p className="-mt-3 text-sm leading-relaxed text-muted">
          Signed up with a username? Ask your teacher to reset your password.
        </p>
      )}
      <Button type="submit" size="lg" loading={busy} fullWidth>
        Log in
      </Button>
    </form>
  );
}

export const LoginForm = () => <LoginFormFor door="student" />;
export const TeacherLoginForm = () => <LoginFormFor door="teacher" />;

export function SignupForm() {
  const router = useRouter();
  const asked = safeNext(useSearchParams().get("next"), "");
  const gradeId = useId();
  const [how, setHow] = useState<"email" | "username">("email");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [grade, setGrade] = useState(10);
  const [medium, setMedium] = useState<"English" | "Hindi">("English");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const uid = useId();
  const [fields, setFields] = useState<Errors>({});

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const found = problems({
      name: required(name, "Enter your name."),
      ...(how === "email"
        ? { email: emailProblem(email) }
        : {
            username: /^[a-z0-9_]{3,20}$/.test(username.trim().toLowerCase())
              ? ""
              : ERRORS.USERNAME_IS_INVALID,
          }),
      password: passwordProblem(password),
    });
    setFields(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    const result = await signUpStudent({
      name,
      password,
      grade,
      medium,
      ...(how === "email" ? { email } : { username }),
    });
    if (!result.ok) {
      setBusy(false);
      return setError(message(result));
    }
    if (result.needsVerification) {
      rememberCheck(email.trim(), "student");
      return router.replace("/check-email");
    }
    router.replace(asked || "/library");
    router.refresh();
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <Banner text={error} />
      <GoogleButton next={asked || "/library"} onError={setError} />
      <TextField
        id={`${uid}-name`}
        label="Your name"
        name="name"
        autoComplete="name"
        required
        maxLength={60}
        aria-invalid={!!fields.name}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <FieldError text={fields.name} />
      <div>
        <span className="mb-1.5 block text-sm font-semibold text-ink">
          Sign up with
        </span>
        <SegmentedTabs
          label="Sign up with"
          fullWidth
          value={how}
          onChange={setHow}
          options={[
            { value: "email", label: "Email" },
            { value: "username", label: "Username" },
          ]}
        />
      </div>
      {how === "email" ? (
        <>
          <TextField
            id={`${uid}-email`}
            label="Email (school or personal)"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            required
            aria-invalid={!!fields.email}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <FieldError text={fields.email} />
        </>
      ) : (
        <>
          <TextField
            id={`${uid}-username`}
            label="Username (3 to 20 letters, numbers or _)"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={20}
            aria-invalid={!!fields.username}
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase())}
          />
          <FieldError text={fields.username} />
          <p className="-mt-2 text-sm leading-relaxed text-muted">
            No email needed. If you forget your password, your teacher can give
            you a new one.
          </p>
        </>
      )}
      <PasswordField
        id={`${uid}-password`}
        label="Password (at least 8 characters)"
        name="password"
        autoComplete="new-password"
        required
        minLength={8}
        aria-invalid={!!fields.password}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <FieldError text={fields.password} />
      <ClassSelect id={gradeId} value={grade} onChange={setGrade} />
      <MediumPicker value={medium} onChange={setMedium} />
      <Button type="submit" size="lg" loading={busy} fullWidth>
        Create my account
      </Button>
    </form>
  );
}

export function TeacherSignupForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [school, setSchool] = useState("");
  const [subjects, setSubjects] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const uid = useId();
  const [fields, setFields] = useState<Errors>({});

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const found = problems({
      name: required(name, "Enter your name."),
      email: emailProblem(email),
      school: required(school, "Enter your school or organization."),
      password: passwordProblem(password),
    });
    setFields(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    const result = await signUpTeacher({
      name,
      email,
      password,
      school,
      subjects,
    });
    if (!result.ok) {
      setBusy(false);
      return setError(message(result));
    }
    if (result.needsVerification) {
      rememberCheck(email.trim(), "teacher");
      return router.replace("/check-email");
    }
    router.replace("/teacher");
    router.refresh();
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <Banner text={error} />
      <TextField
        id={`${uid}-name`}
        label="Your name"
        name="name"
        autoComplete="name"
        required
        maxLength={60}
        aria-invalid={!!fields.name}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <FieldError text={fields.name} />
      <TextField
        id={`${uid}-email`}
        label="Organization email"
        type="email"
        name="email"
        autoComplete="email"
        inputMode="email"
        required
        aria-invalid={!!fields.email}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <FieldError text={fields.email} />
      <p className="-mt-2 text-sm leading-relaxed text-muted">
        Use the email your school gave you. Personal emails like Gmail or Yahoo
        are not accepted.
      </p>
      <TextField
        id={`${uid}-organization`}
        label="School or organization"
        name="organization"
        autoComplete="organization"
        required
        maxLength={120}
        aria-invalid={!!fields.school}
        value={school}
        onChange={(e) => setSchool(e.target.value)}
      />
      <FieldError text={fields.school} />
      <TextField
        id={`${uid}-subjects`}
        label="Subjects you teach (optional)"
        name="subjects"
        maxLength={200}
        placeholder="For example: Science, Mathematics"
        value={subjects}
        onChange={(e) => setSubjects(e.target.value)}
      />
      <PasswordField
        id={`${uid}-password`}
        label="Password (at least 8 characters)"
        name="password"
        autoComplete="new-password"
        required
        minLength={8}
        aria-invalid={!!fields.password}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <FieldError text={fields.password} />
      <Button type="submit" size="lg" loading={busy} fullWidth>
        Create my teacher account
      </Button>
    </form>
  );
}

const subscribeNoop = () => () => {};

function readCheck(): string {
  try {
    return sessionStorage.getItem(CHECK_KEY) ?? "";
  } catch {
    return "";
  }
}

export function CheckEmail() {
  const raw = useSyncExternalStore(subscribeNoop, readCheck, () => "");
  let saved: { email: string; as: Door } | null = null;
  try {
    saved = raw ? (JSON.parse(raw) as { email: string; as: Door }) : null;
  } catch {}
  return (
    <div className="flex flex-col gap-4">
      <div
        role="status"
        className="rounded-card border border-line bg-surface p-5 shadow-card"
      >
        <MailCheck
          size={28}
          aria-hidden="true"
          className="text-violet-strong"
        />
        <h2 className="mt-3 font-display text-xl font-semibold text-ink">
          Check your email
        </h2>
        <p className="mt-1.5 text-base leading-relaxed text-muted">
          We sent a link to{" "}
          {saved?.email ? (
            <span className="font-semibold text-ink">{saved.email}</span>
          ) : (
            "your email"
          )}
          . Open it to confirm your account, then you can log in. It may take a
          minute, and it may land in spam.
        </p>
      </div>
      {saved?.email && <ResendLink email={saved.email} as={saved.as} />}
      <AuthLink href={saved?.as === "teacher" ? "/teacher/login" : "/login"}>
        Go to log in
      </AuthLink>
    </div>
  );
}

export function VerifiedNotice() {
  const params = useSearchParams();
  const teacher = params.get("as") === "teacher";
  if (params.get("error")) {
    return (
      <div className="flex flex-col gap-4">
        <Banner text="This link has expired or was already used. Log in and we will offer to send a new one." />
        <AuthLink href={teacher ? "/teacher/login" : "/login"}>
          Go to log in
        </AuthLink>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <Banner tone="ok" text="Your email is confirmed. Thank you!" />
      <Link
        href={teacher ? "/teacher" : "/library"}
        className="inline-flex min-h-14 items-center justify-center rounded-[14px] bg-accent-fill px-6 text-lg font-semibold text-on-accent hover:bg-accent-fill-strong"
      >
        {teacher ? "Open my classes" : "Start learning"}
      </Link>
    </div>
  );
}

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const uid = useId();
  const [fields, setFields] = useState<Errors>({});

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const found = problems({ email: emailProblem(email) });
    setFields(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    const { error: failed } = await authClient.requestPasswordReset({
      email: email.trim(),
      redirectTo: "/reset-password",
    });
    setBusy(false);
    if (failed) return setError(message(failed));
    setSent(true);
  };

  if (sent) {
    return (
      <div
        role="status"
        className="rounded-card border border-line bg-surface p-5 shadow-card"
      >
        <MailCheck
          size={28}
          aria-hidden="true"
          className="text-violet-strong"
        />
        <h2 className="mt-3 font-display text-xl font-semibold text-ink">
          Check your email
        </h2>
        <p className="mt-1.5 text-base leading-relaxed text-muted">
          If there is an account for{" "}
          <span className="font-semibold text-ink">{email.trim()}</span>, we
          have sent a link to choose a new password. It may take a minute.
        </p>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <Banner text={error} />
      <TextField
        id={`${uid}-email`}
        label="Email"
        type="email"
        name="email"
        autoComplete="email"
        inputMode="email"
        required
        aria-invalid={!!fields.email}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <FieldError text={fields.email} />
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
  const [error, setError] = useState(
    params.get("error") ? ERRORS.INVALID_TOKEN : "",
  );
  const [busy, setBusy] = useState(false);
  const uid = useId();
  const [fields, setFields] = useState<Errors>({});

  if (!token) {
    return (
      <div className="flex flex-col gap-4">
        <Banner text={error || ERRORS.INVALID_TOKEN} />
        <Link
          href="/forgot-password"
          className="inline-flex min-h-11 items-center font-semibold text-violet-strong underline underline-offset-2"
        >
          Get a new reset link
        </Link>
      </div>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const found = problems({
      password: passwordProblem(password),
      again:
        again === password
          ? ""
          : again
            ? "The two passwords are not the same."
            : "Type it again.",
    });
    setFields(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    const { error: failed } = await authClient.resetPassword({
      newPassword: password,
      token,
    });
    if (failed) {
      setBusy(false);
      setError(message(failed));
      return;
    }
    router.replace("/login?reset=1");
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <Banner text={error} />
      <PasswordField
        id={`${uid}-password`}
        label="New password (at least 8 characters)"
        name="password"
        autoComplete="new-password"
        required
        minLength={8}
        aria-invalid={!!fields.password}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <FieldError text={fields.password} />
      <PasswordField
        id={`${uid}-again`}
        label="Type it again"
        name="again"
        autoComplete="new-password"
        required
        aria-invalid={!!fields.again}
        value={again}
        onChange={(e) => setAgain(e.target.value)}
      />
      <FieldError text={fields.again} />
      <Button type="submit" size="lg" loading={busy} fullWidth>
        Save new password
      </Button>
    </form>
  );
}

export function AuthLink({
  children,
  href,
}: {
  children: ReactNode;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center font-semibold text-violet-strong underline-offset-2 hover:underline"
    >
      {children}
    </Link>
  );
}

export function SwitchLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  const next = safeNext(useSearchParams().get("next"), "");
  return (
    <AuthLink href={next ? `${href}?next=${encodeURIComponent(next)}` : href}>
      {children}
    </AuthLink>
  );
}
