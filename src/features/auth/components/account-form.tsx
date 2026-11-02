"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { FormField } from "@/components/common/forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import type { ProfileRow } from "@/types/database";

const accountSchema = z.object({
  fullName: z.string().trim().max(120, "Name must be 120 characters or fewer."),
});

export function AccountForm({ profile }: { profile: ProfileRow }) {
  const form = useForm({
    resolver: zodResolver(accountSchema),
    defaultValues: { fullName: profile.full_name ?? "" },
  });

  async function save(values: z.infer<typeof accountSchema>) {
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: values.fullName })
      .eq("id", profile.id);
    if (error) toast.error(error.message);
    else toast.success("Account updated.");
  }

  return (
    <form onSubmit={form.handleSubmit(save)} className="max-w-lg space-y-4 rounded-xl border border-border bg-card p-5">
      <FormField label="Name" htmlFor="full-name" error={form.formState.errors.fullName?.message}>
        <Input id="full-name" {...form.register("fullName")} />
      </FormField>
      <FormField label="Email">
        <Input value={profile.email} disabled />
      </FormField>
      <Button type="submit" disabled={form.formState.isSubmitting}>Save</Button>
    </form>
  );
}
