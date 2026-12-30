import { useEffect, useState } from "react";
import { loadAiKey, type StoredKey } from "./aiKey";
import { canSend, getAuthGeneration, getUsername } from "./storage";

export function useAiKey(owner: string, generation: number, open = true) {
  const [stored, setStored] = useState<StoredKey | null>();
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!open) return;
    let lookup = 0;
    function refreshKey() {
      const request = ++lookup;
      setStored(undefined);
      if (!navigator.onLine || !canSend() || getUsername() !== owner || generation !== getAuthGeneration()) return;
      void loadAiKey(owner).then(value => { if (request === lookup && navigator.onLine) setStored(value); });
    }
    function invalidate() {
      if (getUsername() === owner && generation === getAuthGeneration() && navigator.onLine) return;
      lookup++;
      setStored(undefined);
    }
    refreshKey();
    window.addEventListener("online", refreshKey);
    window.addEventListener("offline", invalidate);
    window.addEventListener("storage", invalidate);
    window.addEventListener("tasktide-profile-cleared", invalidate);
    return () => {
      lookup++;
      window.removeEventListener("online", refreshKey);
      window.removeEventListener("offline", invalidate);
      window.removeEventListener("storage", invalidate);
      window.removeEventListener("tasktide-profile-cleared", invalidate);
    };
  }, [owner, generation, reload, open]);
  function refresh() {
    setStored(undefined);
    setReload(value => value + 1);
  }
  return { stored, refresh };
}
