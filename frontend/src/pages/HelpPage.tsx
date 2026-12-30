// INPUT: authenticated help-question access plus translated help content
// OUTPUT: searchable walkthroughs and FAQ, guide, and role-scoped questions
// EFFECT: Delivers onboarding content and the help board for signed-in users and admins
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Paper,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import HelpOutlineIcon from "@mui/icons-material/HelpOutline";
import MenuBookRoundedIcon from "@mui/icons-material/MenuBookRounded";
import QuestionAnswerRoundedIcon from "@mui/icons-material/QuestionAnswerRounded";
import ForumRoundedIcon from "@mui/icons-material/ForumRounded";
import NotificationsActiveOutlinedIcon from "@mui/icons-material/NotificationsActiveOutlined";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";

import type { HelpQuestion } from "../types";
import { ConfirmDeleteDialog } from "../components/ConfirmDeleteDialog";
import { HelpWalkthroughModal } from "../components/HelpWalkthroughModal";
import { getHelpCenterData } from "../app/helpCenter";
import { createHelpQuestion, deleteHelpQuestion, isAdminUser, loadHelpQuestions } from "../app/storage";

function normalizeSearch(text: string) {
  return text.toLowerCase().replace(/[‘’]/g, "'");
}

export function HelpPage() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const [search, setSearch] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const [questions, setQuestions] = useState<HelpQuestion[]>([]);
  const [draftQuestion, setDraftQuestion] = useState("");
  const questionField = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (searchParams.get("ask") !== "restore") return;
    setDraftQuestion(current => current || t("restore.question"));
    questionField.current?.scrollIntoView?.({ block: "center" });
    questionField.current?.focus();
    const next = new URLSearchParams(searchParams);
    next.delete("ask");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, t]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState("");
  const [submitSeverity, setSubmitSeverity] = useState<"success" | "error">("success");
  const [boardMessage, setBoardMessage] = useState("");
  const [boardSeverity, setBoardSeverity] = useState<"success" | "error">("success");
  const [deleteTarget, setDeleteTarget] = useState<HelpQuestion | undefined>();
  const currentLanguage = i18n.resolvedLanguage?.startsWith("zh") ? "zh" : "en";
  const isAdmin = isAdminUser();
  const { guides, walkthroughs, faq } = useMemo(() => getHelpCenterData(t, isMobile, i18n.language), [t, isMobile, i18n.language]);
  const selectedWalkthrough = walkthroughs.find(item => item.id === searchParams.get("topic")) ?? null;
  const words = normalizeSearch(search.trim()).split(/\s+/).filter(Boolean);
  function matches(text: string) {
    const normalized = normalizeSearch(text);
    return words.every(word => normalized.includes(word));
  }
  const results = walkthroughs.filter(item =>
    matches([item.title, ...item.sections.flatMap(({ heading, steps }) => [heading, ...steps])].join(" "))
  );
  const faqItems = faq.filter(item => matches(item.question + " " + item.answer));
  const noMatches = !results.length && !faqItems.length;

  function setTopic(id: string | null) {
    const next = new URLSearchParams(searchParams);
    if (id) next.set("topic", id);
    else next.delete("topic");
    setSearchParams(next);
  }

  useEffect(() => {
    async function fetchQuestions() {
      setIsLoading(true);
      const nextQuestions = await loadHelpQuestions();
      setQuestions(nextQuestions);
      setIsLoading(false);
    }
    void fetchQuestions();
  }, []);

  async function handleSubmitQuestion() {
    if (!draftQuestion.trim()) return;
    setIsSubmitting(true);
    setSubmitMessage("");
    try {
      const savedQuestion = await createHelpQuestion({
        question: draftQuestion.trim(),
      });
      setQuestions((current) => [savedQuestion, ...current]);
      setDraftQuestion("");
      setSubmitSeverity("success");
      setSubmitMessage(t("help.submitSuccess"));
    } catch {
      setSubmitSeverity("error");
      setSubmitMessage(t("help.submitError"));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDeleteQuestion() {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setBoardMessage("");
    try {
      await deleteHelpQuestion(deleteTarget.id);
      setQuestions((current) => current.filter((item) => item.id !== deleteTarget.id));
      setBoardSeverity("success");
      setBoardMessage(t("help.community.deleteSuccess"));
      setDeleteTarget(undefined);
    } catch {
      setBoardSeverity("error");
      setBoardMessage(t("help.community.deleteError"));
    } finally {
      setIsDeleting(false);
    }
  }

  function formatDate(value: string) {
    return new Intl.DateTimeFormat(currentLanguage, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(value));
  }

  const sectionHeader = (icon: React.ReactNode, label: string, tone: string) => (
    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 2 }}>
      <Avatar sx={{ width: 36, height: 36, bgcolor: alpha(tone, 0.12), color: tone }}>
        {icon}
      </Avatar>
      <Typography variant="h6" fontWeight={800}>
        {label}
      </Typography>
    </Stack>
  );

  return (
    <Box
      sx={{
        width: "100%",
        maxWidth: "lg",
        minHeight: "100dvh",
        mx: "auto",
        px: { xs: 0, sm: 2, md: 3 },
        pt: { xs: 1, sm: 2, md: 3 },
        pb: { xs: "calc(64px + env(safe-area-inset-bottom))", md: 3 },
        overflowX: "hidden",
      }}
    >
      <Paper
        elevation={0}
        sx={{
          mb: 3,
          p: { xs: 2, sm: 3 },
          borderRadius: { xs: 0, sm: 2 },
          border: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
          overflow: "hidden",
          position: "relative",
        }}
      >
        <Stack direction="row" spacing={2} alignItems="center">
          <Avatar
            sx={{
              width: 56,
              height: 56,
              bgcolor: "primary.main", color: "primary.contrastText",
            }}
          >
            <HelpOutlineIcon sx={{ fontSize: 30 }} />
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography
              variant="h4"
              fontWeight={800}
              sx={{ mb: 0.5, fontSize: { xs: "1.4rem", sm: "2rem" }, letterSpacing: 0 }}
            >
              {t("help.title")}
            </Typography>
            <Typography
              variant="body1"
              color="text.secondary"
              sx={{ fontSize: { xs: "1rem", sm: "1rem" } }}
            >
              {t(isAdmin ? "help.subtitleAdmin" : "help.subtitleUser")}
            </Typography>
          </Box>
        </Stack>
      </Paper>

      <Stack spacing={{ xs: 2, sm: 2.5 }}>
        <Box sx={{ px: isMobile ? 2 : 0 }}>
          <TextField
            fullWidth
            type="search"
            label={t("help.search.field")}
            value={search}
            onChange={event => setSearch(event.target.value)}
            slotProps={{ input: { sx: { bgcolor: "field" } } }}
          />
          <Typography role="status" sx={{ mt: noMatches ? 2 : 0 }}>
            {noMatches && t("help.search.none")}
          </Typography>
          {noMatches && (
            <Button sx={{ px: 0 }} onClick={() => {
              flushSync(() => {
                setDraftQuestion(current => current || search.trim());
                setSearch("");
              });
              questionField.current?.scrollIntoView?.({ block: "center" });
              questionField.current?.focus();
            }}>
              {t("help.search.ask")}
            </Button>
          )}
        </Box>

        {!words.length && (
          <Card>
            <CardContent>
              {sectionHeader(<MenuBookRoundedIcon />, t("help.guides.title"), theme.palette.primary.main)}
              <Stack spacing={1.25}>
                {guides.map((step, index) => (
                  <Stack key={step.id} direction="row" spacing={1.5} alignItems="flex-start">
                    <Box
                      sx={{
                        flexShrink: 0,
                        width: 26,
                        height: 26,
                        borderRadius: "50%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        bgcolor: "primary.main", color: "primary.contrastText",
                        fontSize: "0.8rem",
                        fontWeight: 800,
                      }}
                    >
                      {index + 1}
                    </Box>
                    <Typography variant="body1" sx={{ pt: 0.25, fontSize: { xs: "1rem", sm: "1rem" } }}>
                      <Box component="strong" sx={{ display: "block" }}>{step.title}</Box>
                      {step.text}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            </CardContent>
          </Card>
        )}

        {results.length > 0 && (
          <Card>
            <CardContent>
              {sectionHeader(<QuestionAnswerRoundedIcon />, t("help.walkthroughs.title"), theme.palette.info.main)}
              <Stack spacing={1}>
                {results.map((item) => (
                  <Button
                    key={item.id}
                    variant="outlined"
                    onClick={() => setTopic(item.id)}
                    sx={{
                      justifyContent: "space-between",
                      borderRadius: 2.5,
                      px: 2,
                      py: 1.5,
                      textTransform: "none",
                      gap: 1,
                    }}
                  >
                    <Typography fontWeight={700} textAlign="left">
                      {item.title}
                    </Typography>
                    <Typography variant="caption" color="primary.main" fontWeight={800}>
                      {t("help.walkthroughs.open")}
                    </Typography>
                  </Button>
                ))}
              </Stack>
            </CardContent>
          </Card>
        )}

        {!words.length && (
          <Card>
            <CardContent>
              {sectionHeader(<NotificationsActiveOutlinedIcon />, t("help.taskNotifications.title"), theme.palette.secondary.main)}
              <Stack spacing={2}>
                <Typography color="text.secondary">
                  {t("help.taskNotifications.body")}
                </Typography>
                <Button component={Link} to="/settings#notifications" data-onboarding="notification-toggle-button"
                  variant="contained" sx={{ borderRadius: 2.5, minHeight: 44 }}>
                  {t("help.taskNotifications.open")}
                </Button>
              </Stack>
            </CardContent>
          </Card>
        )}

        {faqItems.length > 0 && (
          <Card>
            <CardContent>
              {sectionHeader(<QuestionAnswerRoundedIcon />, t("help.faq.title"), theme.palette.info.main)}
              <Stack spacing={0.75}>
                {faqItems.map((item) => (
                  <Accordion
                    key={item.id}
                    disableGutters
                    elevation={0}
                    sx={{
                      border: "1px solid",
                      borderColor: "divider",
                      borderRadius: "12px !important",
                      "&:before": { display: "none" },
                      overflow: "hidden",
                    }}
                  >
                    <AccordionSummary
                      expandIcon={<ExpandMoreIcon />}
                      sx={{
                        "&:hover": { bgcolor: alpha(theme.palette.primary.main, 0.04) },
                      }}
                    >
                      <Typography fontWeight={700}>{item.question}</Typography>
                    </AccordionSummary>
                    <AccordionDetails sx={{ bgcolor: alpha(theme.palette.text.primary, 0.02) }}>
                      <Typography color="text.secondary" sx={{ whiteSpace: "pre-line" }}>
                        {item.answer}
                      </Typography>
                    </AccordionDetails>
                  </Accordion>
                ))}
              </Stack>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent>
            {sectionHeader(<ForumRoundedIcon />, t("help.ask.title"), theme.palette.success.main)}
            <Stack spacing={2}>
              {submitMessage ? (
                <Alert severity={submitSeverity} sx={{ borderRadius: 2 }}>
                  {submitMessage}
                </Alert>
              ) : null}
              <TextField
                inputRef={questionField}
                label={t("help.ask.field")}
                multiline
                minRows={3}
                value={draftQuestion}
                onChange={(e) => setDraftQuestion(e.target.value)}
              />
              <Box>
                <Button
                  variant="contained"
                  disabled={!draftQuestion.trim() || isSubmitting}
                  onClick={() => void handleSubmitQuestion()}
                  sx={{ borderRadius: 2.5 }}
                >
                  {t("help.ask.submit")}
                </Button>
              </Box>
            </Stack>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            {sectionHeader(
              <ForumRoundedIcon />,
              t(isAdmin ? "help.community.titleAdmin" : "help.community.titleUser"),
              theme.palette.warning.main
            )}
            <Alert severity={isAdmin ? "info" : "success"} sx={{ mb: 2, borderRadius: 2 }}>
              {t(isAdmin ? "help.community.scopeAdmin" : "help.community.scopeUser")}
            </Alert>
            {boardMessage ? (
              <Alert severity={boardSeverity} sx={{ mb: 2, borderRadius: 2 }}>
                {boardMessage}
              </Alert>
            ) : null}
            {isLoading ? (
              <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
                <CircularProgress size={28} />
              </Box>
            ) : questions.length === 0 ? (
              <Typography color="text.secondary">{t("help.community.empty")}</Typography>
            ) : (
              <Stack spacing={1.5}>
                {questions.map((item) => (
                  <Paper
                    key={item.id}
                    variant="outlined"
                    sx={{
                      p: 2,
                      borderRadius: 2.5,
                      bgcolor: alpha(theme.palette.text.primary, 0.015),
                      "&:hover": { bgcolor: alpha(theme.palette.primary.main, 0.04) },
                    }}
                  >
                    <Stack direction="row" spacing={2} justifyContent="space-between" alignItems="flex-start">
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="body1" sx={{ mb: 0.75, fontWeight: 500 }}>
                          {item.question}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {t("help.community.meta", {
                            username: item.username,
                            createdAt: formatDate(item.createdAt),
                          })}
                        </Typography>
                      </Box>
                      {isAdmin ? (
                        <Button
                          color="error"
                          size="small"
                          variant="outlined"
                          disabled={isDeleting}
                          onClick={() => setDeleteTarget(item)}
                          sx={{ flexShrink: 0, borderRadius: 2 }}
                        >
                          {t("common.delete")}
                        </Button>
                      ) : null}
                    </Stack>
                  </Paper>
                ))}
              </Stack>
            )}
          </CardContent>
        </Card>
      </Stack>
      <ConfirmDeleteDialog
        open={!!deleteTarget}
        title={deleteTarget?.question ?? ""}
        onCancel={() => {
          if (!isDeleting) setDeleteTarget(undefined);
        }}
        onConfirm={() => void handleDeleteQuestion()}
      />
      <HelpWalkthroughModal
        item={selectedWalkthrough}
        open={!!selectedWalkthrough}
        onClose={() => setTopic(null)}
      />
    </Box>
  );
}
