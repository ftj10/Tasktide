import { Box, useTheme } from "@mui/material";

const drop = { width: 7, height: 11, borderRadius: "50% 50% 50% 50% / 65% 65% 35% 35%" };
const ray = { width: 3, height: 13, borderRadius: 2 };
const dot = { width: 6, height: 6, borderRadius: "50%" };

export function TickBurst() {
  const { palette } = useTheme();
  const night = palette.mode === "dark";
  const colors = night ? [palette.add.main, palette.seaText] : [palette.sea[1], palette.add.main, palette.sea[0]];
  const shapes = night ? [ray, dot] : [drop];
  return <Box aria-hidden data-burst sx={{ position: "absolute", left: 14, top: "50%", zIndex: 1, pointerEvents: "none",
    "@keyframes tickBurst": { from: { opacity: 1, transform: "translateY(-10px)" }, "60%": { opacity: 1 }, to: { opacity: 0, transform: "translateY(-32px)" } },
    "@media (prefers-reduced-motion: no-preference)": { "& > span > span": { animation: "tickBurst .7s ease-out" } },
  }}>
    {Array.from({ length: 8 }, (_, i) => {
      const shape = shapes[i % shapes.length];
      return <Box key={i} component="span" style={{ transform: `rotate(${i * 45 + 10}deg)` }} sx={{ position: "absolute" }}>
        <Box component="span" sx={{ ...shape, position: "absolute", left: -shape.width / 2, top: -shape.height / 2, opacity: 0, bgcolor: colors[i % colors.length] }}/>
      </Box>;
    })}
  </Box>;
}
