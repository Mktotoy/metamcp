"use client";

import { FileCode } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { authIsComplete, OpenApiAuthFields } from "./openapi-auth-fields";
import {
  MAX_TOOLS,
  OpenApiOperationsPicker,
} from "./openapi-operations-picker";
import { useOpenApiBuilder } from "./use-openapi-builder";

/** « Depuis un Swagger » : crée un serveur MCP à partir d'un document OpenAPI. */
export function OpenApiServerDialog() {
  const {
    previewPending,
    createPending,
    open,
    setOpen,
    specUrl,
    setSpecUrl,
    specText,
    setSpecText,
    operations,
    selected,
    setSelected,
    name,
    setName,
    baseUrl,
    setBaseUrl,
    auth,
    setAuth,
    privateToMe,
    setPrivateToMe,
    source,
    analyse,
    submit,
  } = useOpenApiBuilder();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <FileCode className="h-4 w-4" />
          Depuis un Swagger
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[640px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Créer un serveur MCP depuis une API</DialogTitle>
          <DialogDescription>
            Document OpenAPI 3 ou Swagger 2, en JSON ou YAML. Chaque route
            cochée devient un outil.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input
            placeholder="URL du document (https://…/openapi.json)"
            value={specUrl}
            onChange={(e) => setSpecUrl(e.target.value)}
          />
          <Textarea
            placeholder="…ou colle le document ici"
            rows={4}
            value={specText}
            onChange={(e) => setSpecText(e.target.value)}
          />
          <Button
            type="button"
            variant="secondary"
            disabled={previewPending || (!source.specUrl && !source.specText)}
            onClick={analyse}
          >
            {previewPending ? "Analyse…" : "Analyser"}
          </Button>
          {operations && (
            <>
              <Input
                placeholder="Nom du serveur"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Input
                placeholder="URL de base de l'API"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
              />
              <OpenApiOperationsPicker
                operations={operations}
                selected={selected}
                onChange={setSelected}
              />
              <OpenApiAuthFields auth={auth} onChange={setAuth} />
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={privateToMe}
                  onCheckedChange={(v) => setPrivateToMe(v === true)}
                />
                Serveur privé (visible par moi seul)
              </label>
              <Button
                type="button"
                className="w-full"
                disabled={
                  createPending ||
                  selected.size === 0 ||
                  selected.size > MAX_TOOLS ||
                  !name ||
                  !baseUrl ||
                  !authIsComplete(auth)
                }
                onClick={submit}
              >
                {createPending
                  ? "Création…"
                  : `Créer le serveur (${selected.size} outils)`}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
