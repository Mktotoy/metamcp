"use client";

import type { Namespace } from "@repo/zod-types";
import { Link } from "@/lib/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/hooks/useTranslations";
import { authClient } from "@/lib/auth-client";
import { includableNamespaces, toggleInclude } from "@/lib/namespace-includes";
import { trpc } from "@/lib/trpc";

/**
 * Which namespaces this one includes. Each switch saves at once: the servers
 * of an included namespace are mounted here and follow it afterwards.
 *
 * The switches are enabled only for an administrator. That is presentation;
 * `namespaces.setIncludes` is adminProcedure, and the backend is the boundary.
 */
export function NamespaceIncludes({
  namespace,
  onChange,
}: {
  namespace: Namespace;
  onChange: () => void;
}) {
  const { t } = useTranslations();
  const utils = trpc.useUtils();
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    authClient
      .getSession()
      .then((session) => {
        const user = session?.data?.user as { role?: string } | undefined;
        setIsAdmin(user?.role === "admin");
      })
      .catch(() => setIsAdmin(false));
  }, []);

  const listQuery = trpc.frontend.namespaces.list.useQuery();
  const includesQuery = trpc.frontend.namespaces.getIncludes.useQuery({
    namespaceUuid: namespace.uuid,
  });
  const state = includesQuery.data?.data;

  const mutation = trpc.frontend.namespaces.setIncludes.useMutation({
    onSuccess: (data) => {
      if (data.success) {
        toast.success(t("namespaces:includes.saved"));
        onChange();
      } else {
        toast.error(t("namespaces:includes.failed"), {
          description: data.message,
        });
      }
    },
    onError: (error) => {
      toast.error(t("namespaces:includes.failed"), {
        description: error.message,
      });
    },
    // Every namespace above this one may have changed as well.
    onSettled: () =>
      Promise.all([
        utils.frontend.namespaces.getIncludes.invalidate(),
        utils.frontend.namespaces.get.invalidate(),
        utils.frontend.namespaces.getTools.invalidate(),
      ]),
  });

  if (includesQuery.isLoading || listQuery.isLoading) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("namespaces:includes.loading")}
      </p>
    );
  }
  // Without the current list a switch would save the wrong one.
  if (!state || !listQuery.data?.success) {
    return (
      <p className="text-sm text-destructive">
        {t("namespaces:includes.loadFailed")}
      </p>
    );
  }

  const included = state.includes.map((entry) => entry.uuid);
  const choices = includableNamespaces(
    listQuery.data.data,
    namespace,
    state.ancestors,
    included,
  );

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {t("namespaces:includes.help")}
      </p>
      {choices.length === 0 ? (
        <p className="text-sm">{t("namespaces:includes.none")}</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {choices.map((choice) => (
            <li
              key={choice.uuid}
              className="flex items-center justify-between gap-3 px-3 py-2"
            >
              <div className="min-w-0">
                <Link
                  href={`/namespaces/${choice.uuid}`}
                  className="text-sm font-medium break-words hover:underline"
                >
                  {choice.name}
                </Link>
                {choice.description && (
                  <p className="text-xs text-muted-foreground break-words">
                    {choice.description}
                  </p>
                )}
              </div>
              <Switch
                aria-label={t("namespaces:includes.switchLabel", {
                  name: choice.name,
                })}
                checked={included.includes(choice.uuid)}
                disabled={
                  !isAdmin || mutation.isPending || includesQuery.isFetching
                }
                onCheckedChange={(on) =>
                  mutation.mutate({
                    namespaceUuid: namespace.uuid,
                    includedNamespaceUuids: toggleInclude(
                      included,
                      choice.uuid,
                      on,
                    ),
                  })
                }
              />
            </li>
          ))}
        </ul>
      )}
      {state.includedBy.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">
            {t("namespaces:includes.includedBy")}
          </span>
          {state.includedBy.map((parent) => (
            <Link key={parent.uuid} href={`/namespaces/${parent.uuid}`}>
              <Badge variant="neutral">{parent.name}</Badge>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
