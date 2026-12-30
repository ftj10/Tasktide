import { Box, Checkbox } from "@mui/material";
import CheckIcon from "@mui/icons-material/Check";

const circle = { width: 26, height: 26, borderRadius: "50%", display: "grid", placeItems: "center" };

export function TaskCheckbox({ id, title, checked, onTick, burst, description, inset, inputRef }: {
  id: string; title: string; checked: boolean; onTick: (byPointer: boolean) => void;
  burst?: string; description?: string; inset?: boolean; inputRef?: (input: HTMLInputElement | null) => void;
}) {
  return <Checkbox icon={<Box component="span" sx={{ ...circle, border: "2.5px solid", borderColor: inset ? "currentColor" : "ring" }}/>}
    checkedIcon={<Box component="span" sx={{ ...circle, bgcolor: "done", color: "primary.contrastText",
      "@keyframes tickGrow": { "50%": { transform: "scale(1.15)" } },
      ...(burst && { "@media (prefers-reduced-motion: no-preference)": { animation: "tickGrow .2s ease-out" } }) }}><CheckIcon fontSize="small"/></Box>}
    checked={checked} onKeyDown={event => { if (event.repeat && event.key === " ") event.preventDefault(); }}
    onChange={event => { if ((event.nativeEvent as UIEvent).detail <= 1) onTick((event.nativeEvent as UIEvent).detail === 1); }}
    inputRef={inputRef} inputProps={{ "aria-label": title, id, "aria-describedby": description }}
    sx={{ width: 44, height: 44, ml: inset ? 0 : -1, color: inset ? "inherit" : undefined,
      "&.Mui-focusVisible": { outline: "2px solid", outlineColor: inset ? "currentColor" : "primary.main", outlineOffset: -2 } }}/>;
}
