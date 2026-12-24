import { useEffect, useState } from "react";
import { Globe, X } from "lucide-react";

import { SITE_URL } from "@/lib/site";
import { shouldInviteToNewAddress } from "@/lib/site-address";

const CLOSED_KEY = "bookverse:new-address-closed";

/** One line on Início, only at the old address. Closed once, gone for good. */
export function NewAddressNotice({ hasLocalOnlyBooks }: { hasLocalOnlyBooks: boolean }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let closed = false;
    try {
      closed = localStorage.getItem(CLOSED_KEY) === "1";
    } catch {
      // storage unavailable: show it, closing lasts for this visit
    }
    setOpen(!closed && shouldInviteToNewAddress(window.location.hostname, hasLocalOnlyBooks));
  }, [hasLocalOnlyBooks]);

  if (!open) return null;

  function close() {
    setOpen(false);
    try {
      localStorage.setItem(CLOSED_KEY, "1");
    } catch {
      // ignore
    }
  }

  return (
    <section
      aria-label="Novo endereço do BookVerse"
      className="surface-card mt-4 flex items-center gap-2 py-2 pl-4 pr-1.5"
    >
      <Globe className="hidden h-5 w-5 shrink-0 text-gold min-[400px]:block" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold">
          {new URL(SITE_URL).hostname.replace(/^www\./, "")}
        </p>
        <p className="text-[12.5px] text-muted-foreground">Novo endereço, mesma conta</p>
      </div>
      <a
        href={SITE_URL}
        aria-label="Abrir o BookVerse no novo endereço"
        className="press inline-flex h-11 items-center rounded-full bg-gold px-4 text-sm font-bold text-primary-foreground"
      >
        Abrir
      </a>
      <button
        type="button"
        onClick={close}
        aria-label="Fechar e não mostrar mais"
        className="press grid h-11 w-11 place-items-center rounded-full text-muted-foreground"
      >
        <X className="h-4 w-4" />
      </button>
    </section>
  );
}
