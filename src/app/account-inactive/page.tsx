import { Button } from "@/components/ui/button";

export default function AccountInactivePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4">
      <h1 className="text-2xl font-semibold">Account not active</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        This Google account is signed in, but it has not been invited or it has been deactivated.
        Ask an administrator to grant access.
      </p>
      <form action="/auth/signout" method="post" className="mt-6">
        <Button type="submit" variant="outline">Sign out</Button>
      </form>
    </main>
  );
}
