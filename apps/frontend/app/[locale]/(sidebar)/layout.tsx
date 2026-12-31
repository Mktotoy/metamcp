"use client";

import {
  FileTerminal,
  Key,
  KeyRound,
  Link as LinkIcon,
  type LucideIcon,
  Package,
  SearchCode,
  Server,
  Settings,
  ShieldCheck,
  Store,
  Undo2,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";

import { LanguageSwitcher } from "@/components/language-switcher";
import { LogsStatusIndicator } from "@/components/logs-status-indicator";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { useTranslations } from "@/hooks/useTranslations";
import { authClient } from "@/lib/auth-client";
import { getBranding } from "@/lib/branding";
import { getLocalizedPath } from "@/lib/i18n";
import { APP_VERSION, CHANGELOG_URL } from "@/lib/version";
import { Link, usePathname, withBase } from "@/lib/navigation";
import { startLogsPolling } from "@/lib/stores/logs-store";

interface NavItem {
  labelKey: string;
  path: string;
  icon: LucideIcon;
  /** Shown to administrators only: every query of the page is adminProcedure. */
  adminOnly?: boolean;
}

const NAV_GROUPS: { labelKey: string; items: NavItem[] }[] = [
  {
    labelKey: "navigation:groupGateway",
    items: [
      { labelKey: "navigation:mcpServers", path: "/mcp-servers", icon: Server },
      {
        labelKey: "navigation:catalog",
        path: "/catalog",
        icon: Store,
        adminOnly: true,
      },
      {
        labelKey: "navigation:metamcpNamespaces",
        path: "/namespaces",
        icon: Package,
      },
      {
        labelKey: "navigation:metamcpEndpoints",
        path: "/endpoints",
        icon: LinkIcon,
      },
    ],
  },
  {
    labelKey: "navigation:groupSecurity",
    items: [
      { labelKey: "navigation:apiKeys", path: "/api-keys", icon: Key },
      {
        labelKey: "navigation:oauthClients",
        path: "/oauth-clients",
        icon: KeyRound,
      },
      {
        labelKey: "navigation:access",
        path: "/access",
        icon: ShieldCheck,
        adminOnly: true,
      },
      {
        labelKey: "navigation:accessGroups",
        path: "/access-groups",
        icon: Users,
        adminOnly: true,
      },
      {
        labelKey: "navigation:allowedRedirects",
        path: "/allowed-redirects",
        icon: Undo2,
        adminOnly: true,
      },
    ],
  },
  {
    labelKey: "navigation:groupDiagnostics",
    items: [
      {
        labelKey: "navigation:mcpInspector",
        path: "/mcp-inspector",
        icon: SearchCode,
      },
      {
        labelKey: "navigation:liveLogs",
        path: "/live-logs",
        icon: FileTerminal,
      },
    ],
  },
  {
    labelKey: "navigation:groupSystem",
    items: [
      { labelKey: "navigation:settings", path: "/settings", icon: Settings },
    ],
  },
];

/**
 * The sidebar links, by group.
 *
 * Hiding the admin-only links is presentation, NOT the security boundary — the
 * backend gate is. A member who types such a URL still reaches the route and
 * still sees nothing, because the pages themselves fail closed on the same
 * session role. The session is read ONCE for all of them.
 */
function SidebarNav() {
  const { t, locale } = useTranslations();
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    // Fail closed: isAdmin starts false and a failed session lookup leaves it
    // false, so an error hides the link rather than showing a dead one.
    authClient
      .getSession()
      .then((session) => {
        const role = (session?.data?.user as { role?: string } | undefined)
          ?.role;
        setIsAdmin(role === "admin");
      })
      .catch(() => {
        setIsAdmin(false);
      });
  }, []);

  return NAV_GROUPS.map((group) => (
    <SidebarGroup key={group.labelKey} className="py-1">
      <SidebarGroupLabel>{t(group.labelKey)}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {group.items
            .filter((item) => isAdmin || !item.adminOnly)
            .map((item) => {
              const url = getLocalizedPath(item.path, locale);
              // Links inside the pages carry no locale, so compare both forms.
              const isActive = [url, item.path].some(
                (path) => pathname === path || pathname.startsWith(`${path}/`),
              );
              return (
                <SidebarMenuItem key={item.path}>
                  <SidebarMenuButton asChild isActive={isActive}>
                    <Link
                      href={url}
                      aria-current={isActive ? "page" : undefined}
                      // On a phone the menu covers the page it just opened.
                      onClick={() => setOpenMobile(false)}
                    >
                      <item.icon />
                      <span>{t(item.labelKey)}</span>
                      {item.path === "/live-logs" && <LogsStatusIndicator />}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  ));
}

function UserInfoFooter() {
  const { t } = useTranslations();
  // Only the display name and email are read below; type it to just those so
  // the footer does not lean on `any`.
  const [user, setUser] = useState<{
    name?: string | null;
    email?: string | null;
  } | null>(null);

  // Get user info
  useEffect(() => {
    authClient.getSession().then((session) => {
      if (session?.data?.user) {
        setUser(session.data.user);
      }
    });
  }, []);

  const handleSignOut = async () => {
    await authClient.signOut();
    window.location.href = withBase("/login");
  };

  return (
    <SidebarFooter>
      <div className="flex flex-col gap-4 p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
          <a
            href={CHANGELOG_URL}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-muted-foreground hover:underline"
          >
            v{APP_VERSION}
          </a>
        </div>
        <Separator />
        {user && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium">
                {user.name || user.email}
              </span>
              <span className="text-xs text-muted-foreground">
                {user.email}
              </span>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleSignOut}
              className="w-full"
            >
              {t("auth:signOut")}
            </Button>
          </div>
        )}
      </div>
    </SidebarFooter>
  );
}

export default function SidebarLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { orgName, logoPath } = getBranding();

  // Here and not in the indicator: on a small screen the sidebar's content is
  // not mounted until someone opens it.
  useEffect(() => {
    startLogsPolling();
  }, []);

  return (
    <SidebarProvider>
      <Sidebar>
        {/* Umbrella IT Group fork — see UMBRELLA_FORK.md. Sidebar brand
            uses the square color "Umbrella Bug" brandmark + the
            "Umbrella IT" text. Square asset renders crisply in the
            sidebar at any size; the previous wordmark-only attempt
            relied on a 3:1 aspect ratio that didn't fit.

            Both the mark and the text are deployment-configurable (see
            lib/branding.ts); the defaults are those same Umbrella assets.
            Width is `w-auto` rather than a fixed `w-10` so a non-square
            replacement logo scales on its own aspect ratio instead of being
            squashed into a square box — for the square default the rendered
            box is 40x40 either way. */}
        <SidebarHeader className="flex flex-col justify-center items-center px-2 py-4">
          <div className="flex items-center justify-center w-full mb-2 gap-3">
            <img
              src={logoPath}
              alt={orgName}
              width={256}
              height={256}
              className="h-10 w-auto"
            />
            <h2 className="text-xl font-semibold leading-tight">{orgName}</h2>
          </div>
        </SidebarHeader>

        <SidebarContent>
          <SidebarNav />
        </SidebarContent>

        <UserInfoFooter />
      </Sidebar>
      <SidebarInset>
        <header className="flex h-16 shrink-0 items-center gap-2 transition-[width,height] ease-linear group-has-[[data-collapsible=icon]]/sidebar-wrapper:h-12">
          <div className="flex items-center gap-2 px-4">
            <SidebarTrigger className="ml-1 cursor-pointer" />
            <Separator orientation="vertical" className="mr-2 h-4" />
          </div>
        </header>
        {/* min-w-0 so a wide page (e.g. a data table) shrinks to the inset
            width and scrolls inside its own wrapper rather than widening the
            whole column past the viewport. */}
        <div className="flex min-w-0 flex-1 flex-col gap-4 p-4 pt-0">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
