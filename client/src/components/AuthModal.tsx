import { useMutation } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError, type User } from "../api.ts";

export type AuthMode = "register" | "login";

interface Props {
  mode: AuthMode;
  reason: string | null;
  onModeChange: (mode: AuthMode) => void;
  onClose: () => void;
  onAuthenticated: (user: User) => void;
}

export function AuthModal({ mode, reason, onModeChange, onClose, onAuthenticated }: Props) {
  const titleId = useId();
  const firstField = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const submit = useMutation({
    mutationFn: () => (mode === "register" ? api.register({ name, email, password }) : api.login({ email, password })),
    onSuccess: onAuthenticated,
  });

  // Switching Register <-> Sign in: clear the old error, focus the first field.
  const { reset } = submit;
  useEffect(() => {
    firstField.current?.focus();
    reset();
  }, [mode, reset]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const err = submit.error instanceof ApiError ? submit.error : null;
  const fieldErrors = err?.fieldErrors() ?? {};
  const formError = err && Object.keys(fieldErrors).length === 0 ? err.message : null;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit.mutate();
  };

  const isRegister = mode === "register";

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-stone-900/40 p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="card w-full max-w-md p-6 shadow-xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="text-lg font-semibold">
              {isRegister ? "Create your account" : "Sign in"}
            </h2>
            {reason && <p className="mt-1 text-sm text-stone-600">{reason}</p>}
          </div>
          <button type="button" className="btn-ghost -mt-1 -mr-2 px-2" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <form className="space-y-4" onSubmit={onSubmit} noValidate>
          {isRegister && (
            <Field label="Name" error={fieldErrors.name}>
              <input ref={firstField} className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
            </Field>
          )}
          <Field label="Email" error={fieldErrors.email}>
            <input
              ref={isRegister ? undefined : firstField}
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </Field>
          <Field label="Password" error={fieldErrors.password} hint={isRegister ? "At least 8 characters" : undefined}>
            <input
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={isRegister ? "new-password" : "current-password"}
              required
            />
          </Field>

          {formError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {formError}
            </p>
          )}

          <button type="submit" className="btn-primary w-full" disabled={submit.isPending}>
            {submit.isPending ? "Please wait…" : isRegister ? "Create account" : "Sign in"}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-stone-600">
          {isRegister ? "Already have an account? " : "New here? "}
          <button
            type="button"
            className="font-medium text-brand-700 underline-offset-2 hover:underline"
            onClick={() => onModeChange(isRegister ? "login" : "register")}
          >
            {isRegister ? "Sign in" : "Create an account"}
          </button>
        </p>
      </div>
    </div>
  );
}

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-stone-700">{label}</span>
      {children}
      {error ? (
        <span className="mt-1 block text-xs text-red-600">{error}</span>
      ) : (
        hint && <span className="mt-1 block text-xs text-stone-500">{hint}</span>
      )}
    </label>
  );
}
