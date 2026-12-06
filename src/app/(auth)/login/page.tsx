"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/config/public-env";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const CALLBACK_ERRORS: Record<string, string> = {
  missing_code: "Sign-in was cancelled or the link was incomplete. Please try again.",
  auth: "Google sign-in could not be completed. Please try again.",
  server_config: "The server is missing its Supabase configuration (service role key). Contact an administrator.",
  profile_missing: "Your account profile could not be created. The database setup may be incomplete.",
  server: "Something went wrong while signing you in. Please try again.",
};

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
    <main className="flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <p className="text-sm font-medium text-primary">DataSync</p>
          <CardTitle>Sign in</CardTitle>
          <CardDescription>
            Access is limited to invited Google accounts and the initial administrators.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {configured ? (
            <Button className="w-full" onClick={signIn} disabled={pending}>
              {pending ? "Redirecting…" : "Continue with Google"}
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">
              Add the Supabase URL and publishable key to the environment before signing in.
            </p>
          )}
          {shownError ? <p className="text-sm text-destructive">{shownError}</p> : null}
        </CardContent>
      </Card>
    </main>
  );
}
