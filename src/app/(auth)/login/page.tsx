"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/config/public-env";
import { Button } from "@/components/ui/button";
import { AlertCircle, FileDiff, Library, Loader2, ShieldCheck, Table2 } from "lucide-react";

const CALLBACK_ERRORS: Record<string, string> = {
  missing_code: "Sign-in was cancelled or the link was incomplete. Please try again.",
  auth: "Google sign-in could not be completed. Please try again.",
  server_config: "The server is missing its Supabase configuration (service role key). Contact an administrator.",
  profile_missing: "Your account profile could not be created. The database setup may be incomplete.",
  server: "Something went wrong while signing you in. Please try again.",
};

const FEATURES = [
  { icon: Table2, title: "Side-by-side comparisons", text: "Upload two files and get a clear, row-level diff." },
  { icon: Library, title: "Reusable mappings", text: "Save column mappings and apply them to future runs." },
  { icon: ShieldCheck, title: "Invite-only access", text: "Admins control who can sign in, with a full audit log." },
];

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const configured = isSupabaseConfigured();
  const errorCode = useSearchParams().get("error");
  const callbackError = errorCode
    ? (CALLBACK_ERRORS[errorCode] ?? "Sign-in failed. Please try again.")
    : null;
  const shownError = error ?? callbackError;

  async function signIn() {
    setPending(true);
    setError(null);
    const supabase = createClient();
    const { error: authError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (authError) {
      setError(authError.message);
      setPending(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-background lg:grid-cols-2">
      <section className="relative hidden overflow-hidden bg-primary p-12 text-primary-foreground lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-primary-foreground/10 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-primary-foreground/5 blur-3xl"
        />
        <div className="relative flex items-center gap-2 text-lg font-semibold tracking-tight">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-foreground/15">
            <FileDiff className="h-5 w-5" />
          </span>
          DataSync
        </div>
        <div className="relative max-w-md space-y-8">
          <div className="space-y-3">
            <h1 className="text-4xl font-semibold leading-tight tracking-tight">
              Reconcile your data with confidence.
            </h1>
            <p className="text-base text-primary-foreground/80">
              Compare files, map columns once and reuse them, and see every difference in one place.
            </p>
          </div>
          <ul className="space-y-4">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary-foreground/15">
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-medium">{title}</p>
                  <p className="text-sm text-primary-foreground/75">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-primary-foreground/60">© {new Date().getFullYear()} DataSync</p>
      </section>

      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm space-y-8">
          <div className="flex items-center gap-2 text-lg font-semibold tracking-tight text-primary lg:hidden">
            <FileDiff className="h-5 w-5" />
            DataSync
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-semibold tracking-tight">Welcome back</h2>
            <p className="text-sm text-muted-foreground">
              Sign in with your Google account to continue.
            </p>
          </div>

          {configured ? (
            <Button
              variant="outline"
              size="lg"
              className="h-11 w-full gap-3 text-sm font-medium"
              onClick={signIn}
              disabled={pending}
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleIcon />}
              {pending ? "Redirecting…" : "Continue with Google"}
            </Button>
          ) : (
            <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
              Add the Supabase URL and publishable key to the environment before signing in.
            </p>
          )}

          {shownError ? (
            <div
              role="alert"
              className="flex gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{shownError}</span>
            </div>
          ) : null}

          <div className="flex gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>
              Access is limited to invited Google accounts and the initial administrators. Ask an
              administrator if you need an invitation.
            </span>
          </div>
        </div>
      </section>
    </main>
  );
}

function GoogleIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4">
      <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.53 5.53 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.8.14-1.57.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4.01-3.1z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75z" />
    </svg>
  );
}
