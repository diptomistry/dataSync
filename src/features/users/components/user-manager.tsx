"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DataTable, appTableFeatures } from "@/components/common/data-table";
import { PageHeader, StatusBadge } from "@/components/common/feedback";
import { FormField } from "@/components/common/forms";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { requestJson } from "@/lib/client/http";
import { inviteSchema } from "@/schemas/api";
import { createClient } from "@/lib/supabase/client";
import type { AppRole, ProfileRow } from "@/types/database";

const helper = createColumnHelper<typeof appTableFeatures, ProfileRow>();

export function UserManager({ currentUserId }: { currentUserId: string }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const inviteForm = useForm({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: "", role: "user" as AppRole },
  });
  const query = useQuery({
    queryKey: ["profiles"],
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase.from("profiles").select("*").order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return data;
    },
  });

  async function invite(values: { email: string; role: AppRole }) {
    try {
      await requestJson("/api/users", { method: "POST", body: JSON.stringify(values) });
      toast.success("Invitation recorded.");
      setOpen(false);
      inviteForm.reset();
      await queryClient.invalidateQueries({ queryKey: ["profiles"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Invite failed.");
    }
  }

  async function updateUser(id: string, patch: { role?: AppRole; status?: "active" | "inactive" }) {
    try {
      await requestJson(`/api/users/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
      await queryClient.invalidateQueries({ queryKey: ["profiles"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Update failed.");
    }
  }

  const columns = helper.columns([
    helper.accessor("full_name", { header: "Name", cell: (info) => info.getValue() || "—" }),
    helper.accessor("email", { header: "Email" }),
    helper.accessor("role", { header: "Role" }),
    helper.accessor("status", { header: "Status", cell: (info) => <StatusBadge status={info.getValue()} /> }),
    helper.accessor("created_at", { header: "Joined", cell: (info) => new Date(info.getValue()).toLocaleDateString() }),
    helper.display({
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => updateUser(row.original.id, { role: row.original.role === "admin" ? "user" : "admin" })}>
            Make {row.original.role === "admin" ? "user" : "admin"}
          </Button>
          {row.original.id !== currentUserId ? (
            <ConfirmDialog
              title={row.original.status === "active" ? "Deactivate user" : "Activate user"}
              description="Deactivated users lose access even if their sign-in session is still valid."
              confirmLabel={row.original.status === "active" ? "Deactivate" : "Activate"}
              destructive={row.original.status === "active"}
              onConfirm={() => updateUser(row.original.id, { status: row.original.status === "active" ? "inactive" : "active" })}
              trigger={<Button size="sm" variant="outline">{row.original.status === "active" ? "Deactivate" : "Activate"}</Button>}
            />
          ) : null}
        </div>
      ),
    }),
  ]);

  return (
    <div>
      <PageHeader title="Users" description="Invite colleagues and control who can administer DataSync." actions={<Button onClick={() => setOpen(true)}>Invite user</Button>} />
      <DataTable columns={columns} data={query.data ?? []} isLoading={query.isLoading} error={query.error instanceof Error ? query.error.message : null} enableColumnFilters searchPlaceholder="Search users" />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite user</DialogTitle>
          </DialogHeader>
          <form onSubmit={inviteForm.handleSubmit(invite)} className="space-y-4">
            <FormField label="Email" htmlFor="invite-email" error={inviteForm.formState.errors.email?.message}>
              <Input id="invite-email" type="email" {...inviteForm.register("email")} />
            </FormField>
            <Controller
              control={inviteForm.control}
              name="role"
              render={({ field }) => (
                <FormField label="Role" error={inviteForm.formState.errors.role?.message}>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="user">User</SelectItem>
                      <SelectItem value="admin">Administrator</SelectItem>
                    </SelectContent>
                  </Select>
                </FormField>
              )}
            />
            <Button type="submit">Send invitation</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
