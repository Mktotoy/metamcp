"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useTranslations } from "@/hooks/useTranslations";
import { findNewBuild, UPDATE_CHECK_INTERVAL_MS } from "@/lib/app-update";

const TOAST_ID = "app-update";

/**
 * Tells an open page that the server now runs a newer build, and registers the
 * service worker (public/sw.js). It never reloads on its own: the operator may
 * be in the middle of a form. Closing the notice silences it for that build.
 */
export function AppUpdateNotice({ buildId }: { buildId: string | null }) {
  const { t, isLoading } = useTranslations();
  // The build that rendered this page. State, so that a later server render of
  // the layout cannot replace it while the old scripts are still running.
  const [pageBuildId] = useState(buildId);
  const [newBuildId, setNewBuildId] = useState<string | null>(null);

  useEffect(() => {
    // No build id means `next dev`, where a worker would only get in the way.
    if (!pageBuildId || !("serviceWorker" in navigator)) return;
    // Rejects where the reverse proxy does not publish /sw.js. The app works
    // the same without it.
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, [pageBuildId]);

  useEffect(() => {
    if (!pageBuildId) return;
    let active = true;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const found = await findNewBuild(pageBuildId);
      if (active && found) setNewBuildId(found);
    };
    void check();
    const timer = setInterval(check, UPDATE_CHECK_INTERVAL_MS);
    // An installed app is resumed far more often than it is started.
    document.addEventListener("visibilitychange", check);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [pageBuildId]);

  const title = t("common:appUpdate.title");
  const description = t("common:appUpdate.description");
  const action = t("common:appUpdate.action");
  useEffect(() => {
    if (!newBuildId || isLoading) return;
    toast.info(title, {
      id: TOAST_ID,
      description,
      duration: Infinity,
      action: { label: action, onClick: () => window.location.reload() },
    });
  }, [newBuildId, isLoading, title, description, action]);

  return null;
}
