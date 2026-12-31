import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTranslations } from "@/hooks/useTranslations";

/**
 * Takes back the address a loopback redirect ended on, for the upstreams that
 * accept no other. One button reads the clipboard and submits: on a phone,
 * pasting in a field takes several gestures.
 */
export function LoopbackAddressForm({
  onSubmit,
  disabled,
}: {
  onSubmit: (address: string) => Promise<boolean>;
  disabled: boolean;
}) {
  const { t } = useTranslations();
  const [address, setAddress] = useState("");

  const submit = async (value: string) => {
    if (await onSubmit(value)) setAddress("");
  };

  const pasteAndSubmit = async () => {
    let copied = "";
    try {
      copied = (await navigator.clipboard.readText()).trim();
    } catch {
      // Refused by the person or the browser: the field remains.
    }
    if (!copied) {
      toast.error(t("mcp-servers:upstreamOauth.pasteFailed"));
      return;
    }
    setAddress(copied);
    await submit(copied);
  };

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {t("mcp-servers:upstreamOauth.loopbackHelp")}
      </p>
      <Button size="sm" onClick={pasteAndSubmit} disabled={disabled}>
        {t("mcp-servers:upstreamOauth.paste")}
      </Button>
      <div className="flex gap-2">
        <Input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="http://127.0.0.1:33418/fe-oauth/callback?code=…&state=…"
        />
        <Button
          size="sm"
          variant="outline"
          onClick={() => submit(address)}
          disabled={!address.trim() || disabled}
        >
          {t("mcp-servers:upstreamOauth.submit")}
        </Button>
      </div>
    </div>
  );
}
