// INPUT: login or registration form fields
// OUTPUT: authentication page for sign-in and sign-up
// EFFECT: Starts or creates a planner account and stores the resulting authenticated session
import { useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
} from "@mui/material";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import { AuthFrame } from "../components/AuthFrame";
import { useTranslation } from "react-i18next";
import { addSavedAccount, getAuthGeneration, setAuth, stampRemaining, waitForOtherLogout } from "../app/storage";

const API_URL = import.meta.env.VITE_API_URL || "/api";

// INPUT: login success callback
// OUTPUT: authentication form UI
// EFFECT: Switches between sign-in and registration flows for the planner shell
export function LoginPage({ onLoginSuccess }: { onLoginSuccess: () => void }) {
  const { t } = useTranslation();
  const [isRegistering, setIsRegistering] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [feedback, setFeedback] = useState<{
    severity: "success" | "error";
    message: string;
  } | null>(null);
  const waitingForLogout = useRef(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotMessage, setForgotMessage] = useState("");


  function translateAuthMessage(message: string) {
    const authMessages: Record<string, string> = {
      "Username taken": t("login.errors.usernameTaken"),
      "Invalid credentials": t("login.errors.invalidCredentials"),
      "Username and password are required": t("login.errors.requiredFields"),
      "Username must be at least 3 characters": t("login.errors.usernameTooShort"),
      "Password must be at least 8 characters": t("login.errors.passwordTooShort"),
      "Failed to register": t("login.errors.failedToRegister"),
      "Failed to log in": t("login.errors.failedToLogin"),
      "Something went wrong": t("login.errors.generic"),
    };

    return authMessages[message] ?? message;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (waitingForLogout.current) return;
    setFeedback(null);
    setIsLoading(true);

    const generation = getAuthGeneration();
    const endpoint = isRegistering ? "/register" : "/login";
    const normalizedUsername = username.trim();

    try {
      if (!isRegistering && stampRemaining()) {
        waitingForLogout.current = true;
        while (stampRemaining()) await waitForOtherLogout();
        waitingForLogout.current = false;
      }
      const response = await fetch(`${API_URL}${endpoint}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: normalizedUsername, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Something went wrong");
      }

      if (isRegistering) {
        setIsRegistering(false);
        setFeedback({
          severity: "success",
          message: t("login.status.registrationSuccess"),
        });
        setUsername("");
        setPassword("");
      } else {
        if (generation !== getAuthGeneration()) return;
        setAuth(data.username, data.role);
        addSavedAccount(data.username, data.switchToken ?? "");
        onLoginSuccess();
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Something went wrong";
      setFeedback({
        severity: "error",
        message: translateAuthMessage(message),
      });
      setPassword("");
    } finally {
      setIsLoading(false);
    }
  };

  async function handleForgotPassword(event: React.FormEvent) {
    event.preventDefault();
    setForgotMessage("");

    const response = await fetch(`${API_URL}/auth/forgot-password`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: forgotEmail }),
    });
    const data = await response.json().catch(() => ({}));
    setForgotMessage(
      response.status === 503
        ? t("login.forgot.emailNotConfigured")
        : data.message || data.error || t("login.forgot.sent")
    );
  }

  function switchMode() {
    if (forgotOpen) {
      setForgotOpen(false);
      return;
    }
    if (waitingForLogout.current) return;
    setIsRegistering(!isRegistering);
    setFeedback(null);
    setUsername("");
    setPassword("");
    setShowPassword(false);
  }

  return (
    <AuthFrame
      title={forgotOpen ? t("login.forgot.link") : isRegistering ? t("login.title.register") : t("login.title.login")}
      footer={
        <Button fullWidth onClick={switchMode}>
          {isRegistering || forgotOpen ? t("login.actions.switchToLogin") : t("login.actions.switchToRegister")}
        </Button>
      }
    >
      {forgotOpen ? (
        <Box component="form" onSubmit={handleForgotPassword}>
          <Stack spacing={1.5}>
            <TextField
              label={t("login.forgot.email")}
              type="email"
              value={forgotEmail}
              onChange={(event) => setForgotEmail(event.target.value)}
              required
              autoFocus
            />
            <Button type="submit" variant="outlined">
              {t("login.forgot.send")}
            </Button>
            {forgotMessage && <Alert severity="info">{forgotMessage}</Alert>}
          </Stack>
        </Box>
      ) : (
        <Stack spacing={1.5}>
          {feedback && (
            <Alert severity={feedback.severity}>
              {feedback.message}
            </Alert>
          )}

          <Box component="form" onSubmit={handleSubmit}>
            <Stack spacing={2}>
              <TextField
                fullWidth
                label={t("login.fields.username")}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                sx={{ "& .MuiInputBase-root": { minHeight: 48 } }}
              />
              <TextField
                fullWidth
                label={t("login.fields.password")}
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                sx={{ "& .MuiInputBase-root": { minHeight: 48 } }}
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton aria-label={t(showPassword ? "login.hidePassword" : "login.showPassword")} onClick={() => setShowPassword(!showPassword)} edge="end">
                        {showPassword ? <VisibilityOff /> : <Visibility />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
              />
              <Button
                type="submit"
                fullWidth
                variant="contained"
                size="large"
                sx={{
                  py: 1.3,
                  minHeight: 48,
                  fontSize: "1rem",
                  bgcolor: "primary.main", color: "primary.contrastText",
                  boxShadow: "none",
                  "&:hover": {
                    bgcolor: "primary.dark",
                    boxShadow: 1,
                  },
                }}
                disabled={isLoading}
              >
                {isLoading
                  ? t("login.actions.waiting")
                  : isRegistering
                  ? t("login.actions.register")
                  : t("login.actions.login")}
              </Button>
            </Stack>
          </Box>

          {!isRegistering && (
            <Button onClick={() => setForgotOpen(true)}>{t("login.forgot.link")}</Button>
          )}
        </Stack>
      )}
    </AuthFrame>
  );
}
