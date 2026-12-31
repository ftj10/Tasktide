// INPUT: a React subtree and a route key
// OUTPUT: the subtree, or an offline fallback when a chunk fails to load
// EFFECT: Catches ChunkLoadErrors caused by offline chunk fetches and resets on route change
import { Component } from "react";
import type { ReactNode } from "react";
import { Avatar, Stack, Typography } from "@mui/material";
import { Translation } from "react-i18next";
import TaskAltRoundedIcon from "@mui/icons-material/TaskAltRounded";

export class ChunkErrorBoundary extends Component<
  { children: ReactNode; resetKey: string },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) {
      this.setState({ failed: false });
    }
  }

  render() {
    if (this.state.failed) {
      return (
        <Translation>
          {(t) => (
            <Stack alignItems="center" justifyContent="center" spacing={2} sx={{ minHeight: 320, p: 2, textAlign: "center" }}>
              <Avatar
                sx={{
                  width: 44,
                  height: 44,
                  bgcolor: "primary.main", color: "primary.contrastText",
                  boxShadow: 1,
                }}
              >
                <TaskAltRoundedIcon fontSize="small" />
              </Avatar>
              <Typography variant="body1" color="text.secondary">
                {t("app.offlinePageUnavailable")}
              </Typography>
            </Stack>
          )}
        </Translation>
      );
    }
    return this.props.children;
  }
}
