"use client";

import { Undo2 } from "lucide-react";
import { useEffect, useState } from "react";

import { AllowedRedirectsEditor } from "@/components/allowed-redirects-editor";
import { PageHeader } from "@/components/ui/page-header";
import { useTranslations } from "@/hooks/useTranslations";
import { authClient } from "@/lib/auth-client";

export default function AllowedRedirectsPage() {
  const { t } = useTranslations();
  // Presentation only: the backend refuses anyone but an administrator. null
  // while the session loads, so nobody sees a false "administrators only".
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    authClient
      .getSession()
      .then((session) => {
        const user = session?.data?.user as { role?: string } | undefined;
        setIsAdmin(user?.role === "admin");
      })
      .catch(() => setIsAdmin(false));
  }, []);

  return (
    <div className="space-y-6 min-w-0">
      <PageHeader
        icon={<Undo2 className="h-8 w-8 text-primary" />}
        title={t("oauth-clients:redirectsTitle")}
        description={t("oauth-clients:redirectsDescription")}
      />
      {isAdmin === false && (
        <p className="text-sm text-muted-foreground">
          {t("oauth-clients:redirectsAdminOnly")}
        </p>
      )}
      {isAdmin && <AllowedRedirectsEditor />}
    </div>
  );
}
