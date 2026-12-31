"use client";

import {
  McpServer,
  McpServerErrorStatusEnum,
  McpServerTypeEnum,
} from "@repo/zod-types";
import {
  ColumnDef,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  SortingState,
  useReactTable,
} from "@tanstack/react-table";
import {
  Archive,
  ArchiveRestore,
  ArrowUpDown,
  Copy,
  Edit,
  Eye,
  FileText,
  Image as ImageIcon,
  MoreHorizontal,
  Search,
  SearchCode,
  Server,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { EditMcpServer } from "@/components/edit-mcp-server";
import { LastConnectFailedBadge } from "@/components/last-connect-failed-badge";
import { ResponsiveDataTable } from "@/components/responsive-data-table";
import { ServerHealthFilterBar } from "@/components/server-health-filter";
import { ServerIconDialog } from "@/components/server-icon-dialog";
import { ServiceLogo } from "@/components/service-logo";
import { McpServersListSkeleton } from "@/components/skeletons/mcp-servers-list-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useServerIcons } from "@/hooks/useServiceIcons";
import { useSetServerAside } from "@/hooks/useSetServerAside";
import { useTranslations } from "@/hooks/useTranslations";
import { Link, useRouter } from "@/lib/navigation";
import {
  healthRank,
  serverHealth,
  type ServerHealthFilter,
} from "@/lib/server-health";
import { trpc } from "@/lib/trpc";

const SERVER_TYPE_LABELS: Record<McpServer["type"], string> = {
  STDIO: "STDIO",
  SSE: "SSE",
  STREAMABLE_HTTP: "Streamable HTTP",
};

interface McpServersListProps {
  onRefresh?: () => void;
}

export function McpServersList({ onRefresh }: McpServersListProps) {
  const { t } = useTranslations();
  const router = useRouter();
  const [sorting, setSorting] = useState<SortingState>([
    // What needs attention first, then by name.
    { id: "health", desc: false },
    { id: "name", desc: false },
  ]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [healthFilter, setHealthFilter] = useState<ServerHealthFilter>("all");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [serverToDelete, setServerToDelete] = useState<McpServer | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [serverToEdit, setServerToEdit] = useState<McpServer | null>(null);
  const [iconServer, setIconServer] = useState<McpServer | null>(null);
  const { icons, sites } = useServerIcons();
  const { setAside } = useSetServerAside();

  // Get tRPC utils for cache invalidation
  const utils = trpc.useUtils();

  // Use tRPC query for data fetching
  const {
    data: serversResponse,
    error,
    isLoading,
    refetch,
  } = trpc.frontend.mcpServers.list.useQuery();

  // Read-only: stored grant state, never an upstream connection. Admin-only
  // procedure, so a member simply gets no badge.
  const { data: reauthData } = trpc.frontend.oauth.reauthNeeded.useQuery(
    undefined,
    { retry: false, refetchOnWindowFocus: true },
  );
  const needsReauth = useMemo(
    () => new Set(reauthData?.mcp_server_uuids ?? []),
    [reauthData],
  );

  // tRPC mutation for deleting server
  const deleteServerMutation = trpc.frontend.mcpServers.delete.useMutation({
    onSuccess: (result) => {
      // Check if the operation was actually successful
      if (result.success) {
        // Invalidate and refetch the server list
        utils.frontend.mcpServers.list.invalidate();
        setDeleteDialogOpen(false);
        setServerToDelete(null);
        toast.success(t("mcp-servers:list.deleteServerSuccess"));
      } else {
        // Handle business logic failures
        console.error("Delete failed:", result.message);
        toast.error(t("mcp-servers:list.deleteServerError"), {
          description:
            result.message || t("mcp-servers:list.deleteServerError"),
        });
      }
    },
    onError: (error) => {
      console.error("Error deleting server:", error);
      toast.error(t("mcp-servers:list.deleteServerError"), {
        description: error.message,
      });
    },
    onSettled: () => {
      setIsDeleting(false);
    },
  });

  const servers = useMemo(
    () => (serversResponse?.success ? serversResponse.data : []),
    [serversResponse],
  );
  const states = useMemo(
    () => servers.map((server) => serverHealth(server, needsReauth)),
    [servers, needsReauth],
  );
  const shownServers = useMemo(
    () =>
      healthFilter === "all"
        ? servers
        : servers.filter((_, index) => states[index] === healthFilter),
    [servers, states, healthFilter],
  );

  // Handle delete server
  const handleDeleteServer = async (server: McpServer) => {
    setIsDeleting(true);
    deleteServerMutation.mutate({
      uuid: server.uuid,
    });
  };

  // Handle successful edit
  const handleEditSuccess = () => {
    // Invalidate and refetch the server list
    utils.frontend.mcpServers.list.invalidate();
    setEditDialogOpen(false);
    setServerToEdit(null);
  };

  // Define columns for the data table
  const columns: ColumnDef<McpServer>[] = [
    {
      accessorKey: "name",
      size: 200,
      header: ({ column }) => {
        return (
          <Button
            variant="ghost"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          >
            {t("common:name")}
            <ArrowUpDown className="ml-2 h-4 w-4" />
          </Button>
        );
      },
      cell: ({ row }) => {
        const server = row.original;
        return (
          <div className="flex items-center gap-3 px-3 py-2">
            <ServiceLogo name={server.name} src={icons[server.uuid]} />
            <Link
              href={`/mcp-servers/${server.uuid}`}
              className="font-medium hover:text-primary hover:underline"
            >
              {server.name}
            </Link>
          </div>
        );
      },
    },
    {
      id: "health",
      // Sorts by urgency; a number, so it stays out of the text search.
      accessorFn: (server) => healthRank(serverHealth(server, needsReauth)),
      enableGlobalFilter: false,
      size: 120,
      header: ({ column }) => {
        return (
          <Button
            variant="ghost"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          >
            {t("mcp-servers:list.errorStatus")}
            <ArrowUpDown className="ml-2 h-4 w-4" />
          </Button>
        );
      },
      cell: ({ row }) => {
        const health = serverHealth(row.original, needsReauth);
        if (health === "aside") {
          return (
            <div className="px-3 py-2">
              <Badge variant="neutral" title={t("mcp-servers:aside.hint")}>
                {t("mcp-servers:health.aside")}
              </Badge>
            </div>
          );
        }
        const hasError =
          row.original.error_status === McpServerErrorStatusEnum.enum.ERROR;
        const lastConnectFailure = row.original.last_connect_failure;
        return (
          <div className="flex flex-wrap items-center gap-1 px-3 py-2">
            {(hasError || health === "ok") && (
              <Badge variant={hasError ? "destructive" : "success"}>
                {hasError
                  ? t("mcp-servers:list.error")
                  : t("mcp-servers:list.noError")}
              </Badge>
            )}
            {health === "reconnect" && (
              <Badge asChild variant="warning">
                <Link
                  href={`/mcp-servers/${row.original.uuid}`}
                  title={t("mcp-servers:health.reconnectHint")}
                >
                  {t("mcp-servers:health.reconnect")}
                </Link>
              </Badge>
            )}
            {lastConnectFailure && health === "error" && (
              <LastConnectFailedBadge failure={lastConnectFailure} t={t} />
            )}
          </div>
        );
      },
    },
    {
      accessorKey: "user_id",
      size: 120,
      header: ({ column }) => {
        return (
          <Button
            variant="ghost"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          >
            {t("mcp-servers:list.ownership")}
            <ArrowUpDown className="ml-2 h-4 w-4" />
          </Button>
        );
      },
      cell: ({ row }) => {
        const server = row.original;
        const isPublic = server.user_id === null;
        return (
          <div className="px-3 py-2">
            <Badge variant={isPublic ? "success" : "neutral"}>
              {isPublic ? t("mcp-servers:public") : t("mcp-servers:private")}
            </Badge>
          </div>
        );
      },
    },
    {
      accessorKey: "details",
      header: t("mcp-servers:list.configuration"),
      cell: ({ row }) => {
        const server = row.original;
        const details = [];

        if (server.command) {
          details.push(
            t("mcp-servers:list.command", { command: server.command }),
          );
        }
        if (server.args.length > 0) {
          details.push(
            t("mcp-servers:list.args", { args: server.args.join(" ") }),
          );
        }
        if (server.url) {
          details.push(t("mcp-servers:list.url", { url: server.url }));
        }
        if (Object.keys(server.env).length > 0) {
          details.push(
            t("mcp-servers:list.envVars", {
              count: Object.keys(server.env).length,
            }),
          );
        }

        return (
          <div className="text-sm space-y-1 w-full">
            <div className="text-xs text-muted-foreground">
              {SERVER_TYPE_LABELS[server.type]}
            </div>
            {details.map((detail, index) => (
              <div
                key={index}
                className="text-muted-foreground break-words whitespace-normal overflow-wrap-anywhere"
              >
                {detail}
              </div>
            ))}
          </div>
        );
      },
    },
    {
      accessorKey: "created_at",
      size: 180,
      header: ({ column }) => {
        return (
          <Button
            variant="ghost"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          >
            {t("mcp-servers:list.created")}
            <ArrowUpDown className="ml-2 h-4 w-4" />
          </Button>
        );
      },
      cell: ({ row }) => {
        const date = new Date(row.getValue("created_at"));
        return (
          <div className="text-sm text-muted-foreground px-3 py-2">
            {date.toLocaleDateString()} {date.toLocaleTimeString()}
          </div>
        );
      },
    },
    {
      id: "actions",
      size: 100,
      header: t("mcp-servers:list.actions"),
      cell: ({ row }) => {
        const server = row.original;

        const copyServerJson = () => {
          const config: Record<string, unknown> = {
            type: server.type,
          };

          if (server.description) {
            config.description = server.description;
          }

          if (server.type === McpServerTypeEnum.enum.STDIO) {
            if (server.command) {
              config.command = server.command;
            }
            if (server.args && server.args.length > 0) {
              config.args = server.args;
            }
            if (server.env && Object.keys(server.env).length > 0) {
              config.env = server.env;
            }
          } else if (
            server.type === McpServerTypeEnum.enum.SSE ||
            server.type === McpServerTypeEnum.enum.STREAMABLE_HTTP
          ) {
            if (server.url) {
              config.url = server.url;
            }
            if (server.bearerToken) {
              config.bearerToken = server.bearerToken;
            }
            if (server.headers && Object.keys(server.headers).length > 0) {
              config.headers = server.headers;
            }
          }

          const exportFormat = {
            mcpServers: {
              [server.name]: config,
            },
          };

          const serverJson = JSON.stringify(exportFormat, null, 2);
          navigator.clipboard.writeText(serverJson);
        };

        const handleInspect = () => {
          router.push(
            `/mcp-inspector?server=${encodeURIComponent(server.uuid)}`,
          );
        };

        const handleViewDetails = () => {
          router.push(`/mcp-servers/${server.uuid}`);
        };

        const handleDeleteClick = () => {
          setServerToDelete(server);
          setDeleteDialogOpen(true);
        };

        const handleEditClick = () => {
          setServerToEdit(server);
          setEditDialogOpen(true);
        };

        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="h-8 w-8 p-0">
                <span className="sr-only">Open menu</span>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() => navigator.clipboard.writeText(server.uuid)}
              >
                <Copy className="mr-2 h-4 w-4" />
                {t("mcp-servers:list.copyServerUuid")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={copyServerJson}>
                <FileText className="mr-2 h-4 w-4" />
                {t("mcp-servers:list.copyServerJson")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleInspect}>
                <SearchCode className="mr-2 h-4 w-4" />
                {t("mcp-servers:list.inspect")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleViewDetails}>
                <Eye className="mr-2 h-4 w-4" />
                {t("mcp-servers:list.viewDetails")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleEditClick}>
                <Edit className="mr-2 h-4 w-4" />
                {t("mcp-servers:editServer")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setIconServer(server)}>
                <ImageIcon className="mr-2 h-4 w-4" />
                {t("mcp-servers:icon.action")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => setAside(server.uuid, !server.set_aside_at)}
              >
                {server.set_aside_at ? (
                  <ArchiveRestore className="mr-2 h-4 w-4" />
                ) : (
                  <Archive className="mr-2 h-4 w-4" />
                )}
                {server.set_aside_at
                  ? t("mcp-servers:aside.putBack")
                  : t("mcp-servers:aside.set")}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-red-600 focus:text-red-600"
                onClick={handleDeleteClick}
              >
                <Trash2 className="mr-2 h-4 w-4 text-destructive" />
                {t("mcp-servers:deleteServer")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    },
  ];

  const table = useReactTable({
    data: shownServers,
    columns,
    onSortingChange: setSorting,
    onGlobalFilterChange: (value) => setGlobalFilter(value || ""),
    globalFilterFn: "includesString",
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: (row) => row.uuid,
    state: {
      sorting,
      globalFilter,
    },
  });

  // Expose mutate function for parent component
  const handleRefresh = () => {
    refetch();
    onRefresh?.();
  };

  if (error) {
    return (
      <div className="rounded-lg border border-dashed p-12 text-center">
        <div className="flex flex-col items-center justify-center mx-auto max-w-md">
          <Server className="size-12 text-red-400" />
          <h3 className="mt-4 text-lg font-semibold">
            {t("mcp-servers:list.errorLoadingTitle")}
          </h3>
          <p className="mt-2 text-sm text-muted-foreground">
            {error.message || t("mcp-servers:list.errorLoadingDescription")}
          </p>
          <Button onClick={handleRefresh} className="mt-4" variant="outline">
            {t("mcp-servers:list.retry")}
          </Button>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return <McpServersListSkeleton />;
  }

  if (servers.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-12 text-center">
        <div className="flex flex-col items-center justify-center mx-auto max-w-md">
          <Server className="size-12 text-muted-foreground" />
          <h3 className="mt-4 text-lg font-semibold">
            {t("mcp-servers:list.noServersTitle")}
          </h3>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("mcp-servers:list.noServersDescription")}
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Edit Server Dialog */}
      <EditMcpServer
        server={serverToEdit}
        isOpen={editDialogOpen}
        onClose={() => {
          setEditDialogOpen(false);
          setServerToEdit(null);
        }}
        onSuccess={handleEditSuccess}
      />

      {iconServer && (
        <ServerIconDialog
          server={iconServer}
          site={sites[iconServer.uuid]}
          onClose={() => setIconServer(null)}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("mcp-servers:list.deleteConfirmTitle")}
            </DialogTitle>
            <DialogDescription>
              {t("mcp-servers:list.deleteConfirmDescription", {
                name: serverToDelete?.name || "",
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setDeleteDialogOpen(false);
                setServerToDelete(null);
              }}
              disabled={isDeleting}
            >
              {t("common:cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() =>
                serverToDelete && handleDeleteServer(serverToDelete)
              }
              disabled={isDeleting}
            >
              {isDeleting
                ? t("mcp-servers:list.deleting")
                : t("mcp-servers:deleteServer")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={t("mcp-servers:list.searchPlaceholder")}
              value={globalFilter || ""}
              onChange={(event) => setGlobalFilter(event.target.value || "")}
              className="pl-8"
            />
          </div>
          <ServerHealthFilterBar
            value={healthFilter}
            onChange={setHealthFilter}
            states={states}
          />
        </div>
        <ResponsiveDataTable
          table={table}
          empty={t("mcp-servers:list.noResults")}
          cardFields={[
            { column: "health" },
            { column: "details" },
            { column: "user_id", label: t("mcp-servers:list.ownership") },
          ]}
          columnClassName={{
            details: "w-full whitespace-normal",
            // Also on the server's own page: only shown where there is room.
            created_at: "hidden xl:table-cell",
          }}
        />
        <div className="flex items-center justify-end space-x-2 py-4">
          <div className="text-sm text-muted-foreground">
            {t("mcp-servers:list.totalServers", {
              count: table.getFilteredRowModel().rows.length,
            })}
          </div>
        </div>
      </div>
    </>
  );
}
