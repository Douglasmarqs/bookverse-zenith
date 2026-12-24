export type PdfPaper = "original" | "sepia" | "noite";

export interface PdfDisplaySettings {
  /** Tint of the page: as printed, warm paper, or light text on dark. */
  paper: PdfPaper;
  zoom: number;
  pagePadding: number;
  brightness: number;
  contrast: number;
}

const DEFAULT_PDF_DISPLAY_SETTINGS: PdfDisplaySettings = {
  paper: "original",
  zoom: 1,
  pagePadding: 12,
  brightness: 1,
  contrast: 1,
};

export function loadPdfDisplaySettings(): PdfDisplaySettings {
  if (typeof window === "undefined") return DEFAULT_PDF_DISPLAY_SETTINGS;
  try {
    return {
      ...DEFAULT_PDF_DISPLAY_SETTINGS,
      ...(JSON.parse(
        localStorage.getItem("bookverse:pdf-display-settings:v1") ?? "{}",
      ) as Partial<PdfDisplaySettings>),
    };
  } catch {
    return DEFAULT_PDF_DISPLAY_SETTINGS;
  }
}

export function savePdfDisplaySettings(settings: PdfDisplaySettings) {
  localStorage.setItem("bookverse:pdf-display-settings:v1", JSON.stringify(settings));
}

/** CSS filter for the page image (the highlights stay outside it). */
export function pdfPageFilter(settings: PdfDisplaySettings): string {
  const base = `brightness(${settings.brightness}) contrast(${settings.contrast})`;
  if (settings.paper === "sepia") return `${base} sepia(0.2)`;
  if (settings.paper === "noite") return `invert(0.9) hue-rotate(180deg) ${base}`;
  return base;
}
