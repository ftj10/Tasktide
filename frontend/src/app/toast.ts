export type ToastOptions = {
  actionLabel: string;
  onAction: () => void | Promise<void>;
  durationMs?: number;
  copyFallbackText?: string;
};
export type ToastSeverity = "success" | "error" | "info" | "warning";
export type ShowToast = (message: string, severity?: ToastSeverity, options?: ToastOptions) => void;

export function reportStorageFull(message: string, showToast?: ShowToast): never {
  showToast?.(message, "error");
  throw new DOMException(message, "QuotaExceededError");
}
