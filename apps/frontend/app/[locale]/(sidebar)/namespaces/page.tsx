"use client";

import {
  CreateNamespaceFormData,
  createNamespaceFormSchema,
  CreateNamespaceRequest,
} from "@repo/zod-types";
import { Package, Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { NamespaceServerPicker } from "@/components/namespace-server-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Textarea } from "@/components/ui/textarea";
import { useTranslations } from "@/hooks/useTranslations";
import {
  NamespaceOwnershipChoice,
  NEW_NAMESPACE_OWNERSHIP_CHOICES,
} from "@/lib/namespace-ownership";
import { usePrivateOwner } from "@/lib/server-ownership";
import { trpc } from "@/lib/trpc";
import { createTranslatedZodResolver } from "@/lib/zod-resolver";

import { NamespacesList } from "./namespaces-list";

export default function NamespacesPage() {
  const { t } = useTranslations();
  const [createOpen, setCreateOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedServerUuids, setSelectedServerUuids] = useState<string[]>([]);
  const [ownership, setOwnership] =
    useState<NamespaceOwnershipChoice>("forMyself");
  // The signed-in owner, read before the choice is submitted (see server-ownership).
  const { owner: privateOwner } = usePrivateOwner(null);

  // Get the tRPC query client for cache invalidation
  const utils = trpc.useUtils();

  // Fetch available MCP servers for selection
  const { data: serversResponse, isLoading: serversLoading } =
    trpc.frontend.mcpServers.list.useQuery();

  const availableServers = serversResponse?.success ? serversResponse.data : [];

  // tRPC mutation for creating namespace
  const createNamespaceMutation = trpc.frontend.namespaces.create.useMutation({
    onSuccess: (data) => {
      if (data.success) {
        toast.success(t("namespaces:namespaceCreated"), {
          description: t("namespaces:namespaceCreatedDescription", {
            name: form.getValues().name,
          }),
        });
        setCreateOpen(false);
        form.reset({ name: "", description: "", mcpServerUuids: [] });
        setSelectedServerUuids([]);
        setOwnership("forMyself");
        // Invalidate and refetch the namespace list
        utils.frontend.namespaces.list.invalidate();
      } else {
        // Handle backend error response
        toast.error(data.message || t("namespaces:createNamespaceError"));
      }
    },
    onError: (error) => {
      console.error("Error creating namespace:", error);
      toast.error(t("namespaces:createNamespaceError"), {
        description: error.message || "An unexpected error occurred",
      });
    },
    onSettled: () => {
      setIsSubmitting(false);
    },
  });

  const form = useForm<CreateNamespaceFormData>({
    resolver: createTranslatedZodResolver(createNamespaceFormSchema, t),
    defaultValues: {
      name: "",
      description: "",
      mcpServerUuids: [],
    },
  });

  const onSubmit = async (data: CreateNamespaceFormData) => {
    setIsSubmitting(true);
    try {
      // "For myself" names the signed-in owner, so the namespace is private
      // and may mount private servers. "Everyone" sends null: public.
      if (ownership === "forMyself" && privateOwner === undefined) {
        setIsSubmitting(false);
        toast.error(t("namespaces:createNamespaceError"));
        return;
      }
      const apiPayload: CreateNamespaceRequest = {
        name: data.name,
        description: data.description,
        mcpServerUuids: selectedServerUuids,
        user_id: ownership === "everyone" ? null : privateOwner,
      };

      // Use tRPC mutation
      createNamespaceMutation.mutate(apiPayload);
    } catch (error) {
      setIsSubmitting(false);
      console.error("Error preparing namespace data:", error);
      toast.error(t("namespaces:createNamespaceError"), {
        description:
          error instanceof Error
            ? error.message
            : "An unexpected error occurred",
      });
    }
  };

  const handleServerToggle = (serverUuid: string) => {
    setSelectedServerUuids((prev) =>
      prev.includes(serverUuid)
        ? prev.filter((uuid) => uuid !== serverUuid)
        : [...prev, serverUuid],
    );
  };

  const handleSetMany = (uuids: string[], on: boolean) => {
    setSelectedServerUuids((prev) =>
      on
        ? [...prev, ...uuids.filter((uuid) => !prev.includes(uuid))]
        : prev.filter((uuid) => !uuids.includes(uuid)),
    );
  };

  return (
    <div className="space-y-6 min-w-0">
      <PageHeader
        icon={<Package className="h-8 w-8 text-primary" />}
        title={t("namespaces:title")}
        description={t("namespaces:description")}
        actions={
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                {t("namespaces:createNamespace")}
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[760px] max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>{t("namespaces:createNamespace")}</DialogTitle>
                <DialogDescription>
                  {t("namespaces:createNamespaceDescription")}
                </DialogDescription>
              </DialogHeader>
              <form
                onSubmit={form.handleSubmit(onSubmit)}
                className="space-y-4"
              >
                <div className="flex flex-col gap-2">
                  <label htmlFor="name" className="text-sm font-medium">
                    {t("namespaces:name")}
                  </label>
                  <Input
                    id="name"
                    {...form.register("name")}
                    placeholder={t("namespaces:namePlaceholder")}
                  />
                  {form.formState.errors.name && (
                    <p className="text-sm text-red-500">
                      {form.formState.errors.name.message}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <label htmlFor="description" className="text-sm font-medium">
                    {t("namespaces:description")}
                  </label>
                  <Textarea
                    id="description"
                    {...form.register("description")}
                    placeholder={t("namespaces:descriptionPlaceholder")}
                    className="h-20"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <span className="text-sm font-medium">
                    {t("namespaces:ownership")}
                  </span>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {NEW_NAMESPACE_OWNERSHIP_CHOICES.map((choice) => (
                      <button
                        type="button"
                        key={choice}
                        disabled={isSubmitting}
                        aria-pressed={ownership === choice}
                        onClick={() => setOwnership(choice)}
                        className={`rounded-md border p-2 text-left text-sm transition-colors ${
                          ownership === choice
                            ? "border-blue-500 bg-blue-50"
                            : "hover:bg-gray-50"
                        }`}
                      >
                        {t(`namespaces:${choice}`)}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {ownership === "everyone"
                      ? t("namespaces:ownershipPublicNote")
                      : t("namespaces:ownershipPrivateNote")}
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <span className="text-sm font-medium">
                    {t("namespaces:mcpServers")}
                  </span>
                  <NamespaceServerPicker
                    servers={availableServers}
                    selectedUuids={selectedServerUuids}
                    loading={serversLoading}
                    disabled={isSubmitting}
                    onToggle={handleServerToggle}
                    onSetMany={handleSetMany}
                  />
                  <p className="text-xs text-muted-foreground">
                    {t("namespaces:selectMcpServersDescription")}
                  </p>
                </div>

                <div className="flex justify-end space-x-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setCreateOpen(false);
                      form.reset({
                        name: "",
                        description: "",
                        mcpServerUuids: [],
                      });
                      setSelectedServerUuids([]);
                      setOwnership("forMyself");
                    }}
                    disabled={isSubmitting}
                  >
                    {t("namespaces:cancel")}
                  </Button>
                  <Button type="submit" disabled={isSubmitting}>
                    {isSubmitting
                      ? t("namespaces:creating")
                      : t("namespaces:createNamespace")}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        }
      />

      <NamespacesList />
    </div>
  );
}
