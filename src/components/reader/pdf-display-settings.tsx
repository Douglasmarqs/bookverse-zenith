import { BookOpen, Contrast, Download, Settings2, SunMedium, Type, X } from "lucide-react";
import type { ReactNode } from "react";

import type { PdfDisplaySettings, PdfPaper } from "@/lib/pdf-display-settings";
import { backdropClose } from "@/lib/backdrop";

export function PdfDisplaySettingsPanel({
  open,
  onClose,
  settings,
  onChange,
  pageTurnEnabled,
  onTogglePageTurn,
  hasText,
  downloadUrl,
  downloadName,
}: {
  open: boolean;
  onClose: () => void;
  settings: PdfDisplaySettings;
  onChange: (patch: Partial<PdfDisplaySettings>) => void;
  pageTurnEnabled: boolean;
  onTogglePageTurn: () => void;
  /** The PDF has selectable text (Modo leitura is available). */
  hasText: boolean;
  downloadUrl: string | null;
  downloadName: string;
}) {
  return (
    <>
      <button
        type="button"
        aria-label="Fechar ajustes"
        {...backdropClose(onClose)}
        className={`fixed inset-0 z-40 bg-black/40 backdrop-blur-sm transition-opacity ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
      />
      <aside
        aria-hidden={!open}
        className={`fixed right-0 top-0 z-50 flex h-full w-full max-w-sm flex-col border-l border-border bg-card text-foreground shadow-2xl transition-transform duration-300 ${open ? "translate-x-0" : "translate-x-full"}`}
      >
        <header className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="font-display text-xl font-semibold">Ajustes do PDF</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Páginas originais</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="grid h-10 w-10 place-items-center rounded-full hover:bg-surface-2"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 space-y-7 overflow-y-auto px-5 py-6">
          <section>
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.24em] text-muted-foreground">
              Papel
            </p>
            <div role="radiogroup" aria-label="Papel" className="grid grid-cols-3 gap-2">
              {PAPERS.map((p) => {
                const on = settings.paper === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => onChange({ paper: p.value })}
                    className={`flex flex-col items-center gap-2 rounded-2xl border p-3 text-xs font-semibold transition ${on ? "border-gold ring-2 ring-gold/30" : "border-border"}`}
                  >
                    <span
                      aria-hidden
                      className="grid h-10 w-8 place-items-center rounded-md font-display text-[13px] shadow-sm ring-1 ring-black/10"
                      style={{ background: p.bg, color: p.fg }}
                    >
                      Aa
                    </span>
                    {p.label}
                  </button>
                );
              })}
            </div>
          </section>

          <section>
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.24em] text-muted-foreground">
              Virada de página
            </p>
            <button
              type="button"
              role="switch"
              aria-checked={pageTurnEnabled}
              onClick={onTogglePageTurn}
              className="flex w-full items-center justify-between rounded-2xl border border-border p-4 text-left"
            >
              <span className="flex gap-3">
                <BookOpen className="mt-0.5 h-5 w-5 text-gold" />
                <span>
                  <span className="block text-sm font-semibold">Efeito de folha</span>
                  <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                    Anima a página no celular e no navegador.
                  </span>
                </span>
              </span>
              <span
                className={`relative h-7 w-12 shrink-0 rounded-full transition ${pageTurnEnabled ? "bg-gold" : "bg-surface-2"}`}
              >
                <span
                  className={`absolute top-1 h-5 w-5 rounded-full bg-card shadow transition-transform ${pageTurnEnabled ? "translate-x-6" : "translate-x-1"}`}
                />
              </span>
            </button>
          </section>

          <PdfSlider
            icon={<Type className="h-4 w-4" />}
            label="Tamanho da página e letras"
            value={settings.zoom}
            min={0.75}
            max={2}
            step={0.05}
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={(zoom) => onChange({ zoom })}
          />
          <PdfSlider
            icon={<Settings2 className="h-4 w-4" />}
            label="Margem ao redor da página"
            value={settings.pagePadding}
            min={4}
            max={48}
            step={4}
            format={(value) => `${value}px`}
            onChange={(pagePadding) => onChange({ pagePadding })}
          />
          <PdfSlider
            icon={<SunMedium className="h-4 w-4" />}
            label="Brilho do papel"
            value={settings.brightness}
            min={0.75}
            max={1.25}
            step={0.05}
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={(brightness) => onChange({ brightness })}
          />
          <PdfSlider
            icon={<Contrast className="h-4 w-4" />}
            label="Contraste do texto"
            value={settings.contrast}
            min={0.75}
            max={1.5}
            step={0.05}
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={(contrast) => onChange({ contrast })}
          />

          <a
            href={downloadUrl ?? undefined}
            download={downloadName}
            className="flex items-center gap-3 rounded-2xl border border-border p-4 text-sm font-semibold"
          >
            <Download className="h-5 w-5 text-gold" />
            <span>
              Baixar o PDF
              <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                O arquivo original, como você importou
              </span>
            </span>
          </a>

          <p className="rounded-2xl bg-accent-soft p-4 text-xs leading-relaxed text-muted-foreground">
            {hasText
              ? "Aqui você vê a página como foi feita. Para mudar fonte, tamanho das letras e espaçamento, abra o Modo leitura: seus destaques aparecem nos dois."
              : "Este PDF é feito de imagens (digitalizado), então a página é ampliada inteira, sem mudar a diagramação. Para marcar, use o marcador e arraste sobre o trecho."}
          </p>
        </div>
      </aside>
    </>
  );
}

const PAPERS: { value: PdfPaper; label: string; bg: string; fg: string }[] = [
  { value: "original", label: "Original", bg: "#ffffff", fg: "#131313" },
  { value: "sepia", label: "Sépia", bg: "#f1e4c8", fg: "#4a3a22" },
  { value: "noite", label: "Noite", bg: "#1c1c1f", fg: "#e9e7e1" },
];

function PdfSlider({
  icon,
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  icon: ReactNode;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="mb-3 flex items-center justify-between gap-3 text-sm">
        <span className="flex items-center gap-2 font-medium">
          {icon}
          {label}
        </span>
        <span className="tabular-nums text-gold">{format(value)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-gold"
      />
    </label>
  );
}
