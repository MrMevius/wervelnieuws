import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RichTextEditor } from "../../design-system/RichTextEditor";
import { ParticipationPage } from "../features/participation/ParticipationPage";
import { BoardMcpKeys } from "../features/settings/BoardMcpKeys";
import { toPreviewHtml } from "../../lib/richText";
import { DragEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  AdminTheme,
  AdminUser,
  ActivityFeedItem,
  AboutContent,
  ChangelogEntry,
  BoardRightsOverview,
  ContentChannelVariant,
  ContentVersion,
  CurrentUser,
  type LoginChallenge,
  DatabaseDocument,
  GenAIConfig,
  GenAIModelOptions,
  NotificationFeedItem,
  UiSettings,
  Project,
  WorkHourPost,
  SourceDocument,
  SourceTraceHit,
  SchedulerOverview,
  Topic,
  changeAdminUserPassword,
  changeCurrentUserPassword,
  createAdminUser,
  createAdminTheme,
  createAdminProject,
  createWorkPost,
  archiveBoardProject,
  bulkCopyDatabaseDocuments,
  bulkDeleteDatabaseDocuments,
  bulkMoveDatabaseDocuments,
  approveTopic,
  approveVariantPart,
  createTopic,
  deleteAdminUser,
  getCurrentUserAvatarBlob,
  getAdminUiSettings,
  getCurrentUser,
  importTopicsCsv,
  listAdminUsers,
  listAdminActivity,
  listAdminThemes,
  getCurrentSchedule,
  getGeneratedImageBlob,
  getUiSettings,
  getAdminGenAIConfig,
  getAdminGenAIModelOptions,
  listActivityFeed,
  listNotificationFeed,
  listBoardProjects,
  listBoardRights,
  listCurrentVariants,
  listAdminProjects,
  listWorkHoursAdminMasterdata,
  listDatabaseDocuments,
  listDatabaseProjects,
  listTopicScheduleTemplates,
  listTopicThemes,
  listTopicDocuments,
  listVersions,
  login,
  logout as logoutRequest,
  resetAdminUserTwoFactor,
  triggerGeneration,
  regenerateContent,
  getSchedulerOverview,
  rejectVariantPart,
  scheduleTopic,
  updateTopic,
  updateVariant,
  updateAdminUserActive,
  updateAdminGenAIConfig,
  updateAdminUiSettings,
  updateAdminProject,
  updateWorkPost,
  archiveWorkPost,
  restoreWorkPost,
  updateAdminTheme,
  updateAdminUser,
  updateAdminUserProfile,
  updateBoardRights,
  retryTopicDocumentTranscription,
  uploadAdminUserAvatar,
  uploadDatabaseDocumentWithProgress,
  uploadTopicDocument,
  uploadCurrentUserAvatar,
  updateCurrentUser
} from "../../lib/api/client";

import { WERVEL_PATHS, WINDWILLY_PATHS } from "../routes/paths";
import { MobileNavigation } from "./MobileNavigation";
import { ResponsiveTable, ResponsiveRow } from "../../design-system/ResponsiveTable";
import { useMainDashboardData } from "../features/main/hooks/useMainDashboardData";
import { usePlanningData } from "../features/planning/hooks/usePlanningData";
import { VergaderbordenPage } from "../features/admin/VergaderbordenPage";
import { UrenverantwoordingPage } from "../features/urenverantwoording/UrenverantwoordingPage";
import { WorkHoursAuditAdminTab, WorkHoursHistoryAdminTab } from "../features/urenverantwoording/WorkHoursAdminTabs";
import { AdminActivityLog } from "./AdminActivityLog";
import { WindWillyLandingPage } from "./WindWillyLandingPage";
import { LoginPage, loginErrorMessage, type LoginInput } from "./LoginPage";
import {
  resolveVergaderbordenProjectId,
  VERGADERBORDEN_LAST_PROJECT_STORAGE_KEY
} from "../features/admin/vergaderbordenProjectSelection";

export function LegacyWorkHoursRedirect() {
  const location = useLocation();
  return <Navigate to={`${WERVEL_PATHS.urenverantwoording}${location.search}${location.hash}`} replace />;
}

const ADMIN_AVATAR_ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
const ADMIN_AVATAR_MAX_BYTES = 5 * 1024 * 1024;

function userInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : name.trim().slice(0, 2);
  return letters.toUpperCase();
}

function validateAdminAvatarFile(file: File | null): string | null {
  if (!file) {
    return null;
  }
  if (!ADMIN_AVATAR_ALLOWED_TYPES.has(file.type)) {
    return "Gebruik een PNG-, JPEG-, GIF- of WebP-bestand als avatar.";
  }
  if (file.size === 0) {
    return "Gebruik geen leeg bestand als avatar.";
  }
  if (file.size > ADMIN_AVATAR_MAX_BYTES) {
    return "Avatarbestand is te groot. Gebruik een bestand van maximaal 5 MB.";
  }
  return null;
}

function isAudioSourceFile(file: File) {
  const contentType = file.type.toLowerCase();
  return /\.webm$/i.test(file.name) && (contentType === "audio/webm" || contentType === "audio/webm;codecs=opus");
}

function readAudioDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement("audio");
    const objectUrl = URL.createObjectURL(file);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      URL.revokeObjectURL(objectUrl);
      if (!Number.isFinite(audio.duration) || audio.duration <= 0) {
        reject(new Error("Kon de opnameduur niet bepalen."));
        return;
      }
      resolve(Math.round(audio.duration));
    };
    audio.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Kon de opnameduur niet bepalen."));
    };
    audio.src = objectUrl;
  });
}

function sourceDocumentStatusLabel(document: SourceDocument): string {
  if (document.doc_type === "audio") {
    if (document.transcription_status === "queued") {
      return "Transcriptie in wachtrij";
    }
    if (document.transcription_status === "transcribing") {
      return "Transcriptie bezig";
    }
    if (document.transcription_status === "completed") {
      return "Transcriptie klaar";
    }
    if (document.transcription_status === "failed") {
      return "Transcriptie mislukt";
    }
    return "Audio";
  }
  if (document.status === "indexed") {
    return "Geïndexeerd";
  }
  if (document.status === "failed") {
    return "Mislukt";
  }
  return "Bron";
}

function formatDurationLabel(seconds: number | null): string {
  if (seconds === null || seconds <= 0) {
    return "onbekend";
  }
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  if (minutes === 0) {
    return `${seconds} sec`;
  }
  return remainder === 0 ? `${minutes} min` : `${minutes} min ${remainder} sec`;
}

type ThemePreference = "light" | "dark" | "system";
type VariantDraft = Pick<ContentChannelVariant, "title" | "article_body" | "summary">;
type SourceTraceDisplayHit = SourceTraceHit & { display_score: number };
const EDITABLE_TITLE_MAX_LENGTH = 80;
type BoardRightsStatusFilter = "all" | "active" | "idle" | "empty";
type BoardRightsAccessFilter = "all" | "shared" | "private";

function displayNameForBoardRightsUser(user: Pick<AdminUser, "full_name" | "username">) {
  return user.full_name?.trim() || user.username;
}

function boardRightsAccessLabel(project: BoardRightsOverview["projects"][number]) {
  const sharedCount = project.invited_user_ids.length;
  if (!sharedCount) {
    return "Alleen admins";
  }
  return sharedCount === 1 ? "1 gebruiker" : `${sharedCount} gebruikers`;
}

function boardRightsActivityAgeHours(project: BoardRightsOverview["projects"][number]) {
  if (!project.last_activity_at) {
    return Number.POSITIVE_INFINITY;
  }
  const timestamp = new Date(project.last_activity_at).getTime();
  if (Number.isNaN(timestamp)) {
    return Number.POSITIVE_INFINITY;
  }
  return (Date.now() - timestamp) / (1000 * 60 * 60);
}

function boardRightsLastActivityLabel(project: BoardRightsOverview["projects"][number]) {
  if (!project.last_activity_at) {
    return "Nog geen activiteit";
  }
  if (Number.isNaN(new Date(project.last_activity_at).getTime())) {
    return "Onbekend";
  }
  const ageHours = boardRightsActivityAgeHours(project);
  if (Number.isFinite(ageHours) && ageHours < 24) {
    return formatRelativeAge(project.last_activity_at);
  }
  return formatAmsterdamDateTime(project.last_activity_at);
}

function boardRightsStatusLabel(project: BoardRightsOverview["projects"][number]) {
  const activity = boardRightsLastActivityLabel(project);

  if (project.card_count === 0) {
    return { label: "Leeg", activity, tone: "empty" as const };
  }

  const ageHours = boardRightsActivityAgeHours(project);
  if (Number.isFinite(ageHours) && ageHours < 24) {
    return { label: "Actief", activity, tone: "active" as const };
  }

  return { label: "Stil", activity, tone: "idle" as const };
}

function boardRightsStatusFilterValue(project: BoardRightsOverview["projects"][number]): Exclude<BoardRightsStatusFilter, "all"> {
  if (project.card_count === 0) {
    return "empty";
  }
  if (!project.last_activity_at) {
    return "idle";
  }
  const ageHours = boardRightsActivityAgeHours(project);
  return Number.isFinite(ageHours) && ageHours < 24 ? "active" : "idle";
}

function sameBoardRightsAssignments(left: string[], right: string[]) {
  if (left.length !== right.length) {
    return false;
  }
  const normalizedLeft = [...left].sort();
  const normalizedRight = [...right].sort();
  return normalizedLeft.every((value, index) => value === normalizedRight[index]);
}

function boardRightsChangedCellCount(left: string[], right: string[]) {
  const leftSet = new Set(left);
  const rightSet = new Set(right);
  let changes = 0;
  for (const value of leftSet) {
    if (!rightSet.has(value)) {
      changes += 1;
    }
  }
  for (const value of rightSet) {
    if (!leftSet.has(value)) {
      changes += 1;
    }
  }
  return changes;
}

function boardRightsCellLabel(
  user: BoardRightsOverview["users"][number],
  project: BoardRightsOverview["projects"][number],
  checked: boolean
) {
  const userName = displayNameForBoardRightsUser(user);
  return user.is_admin
    ? `Beheerder ${userName} heeft automatisch toegang tot ${project.name}`
    : !user.is_active
      ? `Inactieve gebruiker ${userName} heeft ${checked ? "bestaande" : "geen"} toegang tot ${project.name} en is niet bewerkbaar`
      : `Geef ${userName} toegang tot ${project.name}`;
}

function boardRightsMatchesFilters(
  project: BoardRightsOverview["projects"][number],
  searchTerm: string,
  statusFilter: BoardRightsStatusFilter,
  accessFilter: BoardRightsAccessFilter
) {
  const normalizedSearch = searchTerm.trim().toLowerCase();
  const matchesSearch =
    !normalizedSearch ||
    project.name.toLowerCase().includes(normalizedSearch) ||
    project.description.toLowerCase().includes(normalizedSearch);

  const matchesStatus = statusFilter === "all" || boardRightsStatusFilterValue(project) === statusFilter;
  const matchesAccess =
    accessFilter === "all" ||
    (accessFilter === "shared" ? project.invited_user_ids.length > 0 : project.invited_user_ids.length === 0);

  return matchesSearch && matchesStatus && matchesAccess;
}

const SESSION_HINT_STORAGE_KEY = "windwilly-session-hint";

// Remembers that this browser had a session, so a returning user sees a short
// loading state instead of a flash of the login page while /auth/me resolves.
function readSessionHint() {
  try {
    return window.localStorage.getItem(SESSION_HINT_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeSessionHint(active: boolean) {
  try {
    if (active) {
      window.localStorage.setItem(SESSION_HINT_STORAGE_KEY, "1");
    } else {
      window.localStorage.removeItem(SESSION_HINT_STORAGE_KEY);
    }
  } catch {
    // Storage can be unavailable (private mode); the hint is only cosmetic.
  }
}

export function App() {
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [authenticated, setAuthenticated] = useState(false);
  const [sessionChecked, setSessionChecked] = useState(() => !readSessionHint());
  const [sessionExpired, setSessionExpired] = useState(false);
  const authenticatedRef = useRef(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginChallenge, setLoginChallenge] = useState<LoginChallenge | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [themePreference, setThemePreference] = useState<ThemePreference>("system");
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("light");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarVersion, setAvatarVersion] = useState(0);
  const [topbarHidden, setTopbarHidden] = useState(false);
  const [wervelDropdownOpen, setWervelDropdownOpen] = useState(false);
  const [vergaderDropdownOpen, setVergaderDropdownOpen] = useState(false);
  const lastScrollYRef = useRef(0);
  const wervelDropdownCloseTimeoutRef = useRef<number | null>(null);
  const vergaderDropdownCloseTimeoutRef = useRef<number | null>(null);
  const showWervelDropdown = wervelDropdownOpen;
  const showVergaderDropdown = vergaderDropdownOpen;
  const activeBoardProjectId = new URLSearchParams(location.search).get("project");

  useEffect(() => {
    const scrollingElement = document.scrollingElement ?? document.documentElement;
    scrollingElement.scrollTop = 0;
    scrollingElement.scrollLeft = 0;
    lastScrollYRef.current = 0;
    setTopbarHidden(false);
    setMenuOpen(false);
  }, [location.pathname, location.search]);

  function openWervelDropdown() {
    if (wervelDropdownCloseTimeoutRef.current !== null) {
      window.clearTimeout(wervelDropdownCloseTimeoutRef.current);
      wervelDropdownCloseTimeoutRef.current = null;
    }
    setWervelDropdownOpen(true);
  }

  function scheduleWervelDropdownClose() {
    if (wervelDropdownCloseTimeoutRef.current !== null) {
      window.clearTimeout(wervelDropdownCloseTimeoutRef.current);
    }
    wervelDropdownCloseTimeoutRef.current = window.setTimeout(() => {
      setWervelDropdownOpen(false);
      wervelDropdownCloseTimeoutRef.current = null;
    }, 120);
  }

  function openVergaderDropdown() {
    if (vergaderDropdownCloseTimeoutRef.current !== null) {
      window.clearTimeout(vergaderDropdownCloseTimeoutRef.current);
      vergaderDropdownCloseTimeoutRef.current = null;
    }
    setVergaderDropdownOpen(true);
  }

  function scheduleVergaderDropdownClose() {
    if (vergaderDropdownCloseTimeoutRef.current !== null) {
      window.clearTimeout(vergaderDropdownCloseTimeoutRef.current);
    }
    vergaderDropdownCloseTimeoutRef.current = window.setTimeout(() => {
      setVergaderDropdownOpen(false);
      vergaderDropdownCloseTimeoutRef.current = null;
    }, 120);
  }

  useEffect(() => {
    return () => {
      if (wervelDropdownCloseTimeoutRef.current !== null) {
        window.clearTimeout(wervelDropdownCloseTimeoutRef.current);
      }
      if (vergaderDropdownCloseTimeoutRef.current !== null) {
        window.clearTimeout(vergaderDropdownCloseTimeoutRef.current);
      }
    };
  }, []);

  function finishLogin() {
    setLoginChallenge(null);
    setRecoveryCodes(null);
    setLoginError(null);
    void queryClient.invalidateQueries({ queryKey: ["current-user"] });
    authenticatedRef.current = true;
    writeSessionHint(true);
    setAuthenticated(true);
    setSessionExpired(false);
  }

  const loginMutation = useMutation({
    mutationFn: ({ username, password, rememberMe, verification }: LoginInput) =>
      verification ? login(username, password, rememberMe, verification) : login(username, password, rememberMe),
    gcTime: 0,
    onMutate: () => setLoginError(null),
    onSuccess: (result) => {
      if (result && "mfa_required" in result) {
        setLoginChallenge(result);
      } else if (result?.recovery_codes) {
        setLoginChallenge(null);
        setRecoveryCodes(result.recovery_codes);
      } else {
        finishLogin();
      }
    },
    onError: (error) => setLoginError(loginErrorMessage(error))
  });

  const currentUserQuery = useQuery({
    queryKey: ["current-user"],
    queryFn: getCurrentUser,
    retry: false
  });

  useEffect(() => {
    if (currentUserQuery.isSuccess) {
      authenticatedRef.current = true;
      writeSessionHint(true);
      setAuthenticated(true);
      setSessionChecked(true);
      return;
    }
    if (currentUserQuery.isError) {
      if (authenticatedRef.current) {
        setSessionExpired(true);
      }
      authenticatedRef.current = false;
      writeSessionHint(false);
      setAuthenticated(false);
      setSessionChecked(true);
    }
  }, [currentUserQuery.isError, currentUserQuery.isSuccess]);

  // Any 401 while signed in means the session expired: return to the login
  // page (keeping the current URL) and explain why.
  useEffect(() => {
    function handleUnauthorized(error: unknown) {
      if (!authenticatedRef.current || (error as { status?: unknown } | null)?.status !== 401) {
        return;
      }
      authenticatedRef.current = false;
      writeSessionHint(false);
      setSessionExpired(true);
      setAuthenticated(false);
      setMenuOpen(false);
    }
    const unsubscribeQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "error") {
        handleUnauthorized(event.action.error);
      }
    });
    const unsubscribeMutations = queryClient.getMutationCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "error") {
        handleUnauthorized(event.action.error);
      }
    });
    return () => {
      unsubscribeQueries();
      unsubscribeMutations();
    };
  }, [queryClient]);

  useEffect(() => {
    if (!currentUserQuery.data) {
      return;
    }
    setThemePreference(currentUserQuery.data.theme_preference);
  }, [currentUserQuery.data]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const resolveTheme = () => {
      const resolved = themePreference === "system" ? (media.matches ? "dark" : "light") : themePreference;
      document.documentElement.setAttribute("data-theme", resolved);
      setResolvedTheme(resolved);
    };

    resolveTheme();
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", resolveTheme);
      return () => media.removeEventListener("change", resolveTheme);
    }
    media.addListener(resolveTheme);
    return () => media.removeListener(resolveTheme);
  }, [themePreference]);

  useEffect(() => {
    if (!authenticated || !currentUserQuery.data?.has_avatar) {
      setAvatarUrl(null);
      return;
    }

    let objectUrl: string | null = null;
    let active = true;

    getCurrentUserAvatarBlob()
      .then((blob) => {
        if (!active) {
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setAvatarUrl(objectUrl);
      })
      .catch(() => {
        if (active) {
          setAvatarUrl(null);
        }
      });

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [authenticated, currentUserQuery.data?.has_avatar, avatarVersion]);

  const uiSettingsQuery = useQuery({
    queryKey: ["ui-settings"],
    queryFn: getUiSettings,
    enabled: authenticated
  });

  useEffect(() => {
    const enabled = uiSettingsQuery.data?.wind_theme_enabled ?? true;
    document.documentElement.setAttribute("data-wind-theme", enabled ? "on" : "off");
  }, [uiSettingsQuery.data?.wind_theme_enabled]);

  const topicsQuery = usePlanningData(authenticated);
  const { aboutQuery, mainActivityQuery, mainNotificationQuery } = useMainDashboardData(authenticated);
  const boardProjectsQuery = useQuery({
    queryKey: ["board-projects"],
    queryFn: listBoardProjects,
    enabled: authenticated
  });
  const vergaderbordenTarget = useMemo(() => {
    const projects = boardProjectsQuery.data ?? [];
    if (!projects.length) {
      return WINDWILLY_PATHS.vergaderborden;
    }
    const storedProjectId = window.localStorage.getItem(VERGADERBORDEN_LAST_PROJECT_STORAGE_KEY);
    const projectId = resolveVergaderbordenProjectId(projects, storedProjectId);
    if (!projectId) {
      return WINDWILLY_PATHS.vergaderborden;
    }
    return `${WINDWILLY_PATHS.vergaderborden}?project=${projectId}`;
  }, [boardProjectsQuery.data]);

  useEffect(() => {
    if (!authenticated) {
      setTopbarHidden(false);
      return undefined;
    }

    const onScroll = () => {
      const current = window.scrollY;
      const previous = lastScrollYRef.current;

      if (current <= 24) {
        setTopbarHidden(false);
      } else if (current > previous + 8) {
        setTopbarHidden(true);
      } else if (current < previous - 8) {
        setTopbarHidden(false);
      }

      lastScrollYRef.current = current;
    };

    lastScrollYRef.current = window.scrollY;
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [authenticated]);

  async function logout() {
    authenticatedRef.current = false;
    writeSessionHint(false);
    try {
      await logoutRequest();
    } catch {
      // noop: local auth state is still reset below
    }
    setAuthenticated(false);
    setSessionExpired(false);
    setMenuOpen(false);
    setLoginError(null);
    navigate(WINDWILLY_PATHS.landing, { replace: true });
    setThemePreference("system");
    setAvatarUrl(null);
    setAvatarVersion(0);
    document.documentElement.setAttribute("data-wind-theme", "on");
    queryClient.clear();
  }

  if (!authenticated || recoveryCodes) {
    if (!sessionChecked) {
      return (
        <main className="login-shell" aria-busy="true">
          <p className="sr-only" role="status">Bezig met laden...</p>
        </main>
      );
    }
    return (
      <LoginPage
        theme={resolvedTheme}
        isPending={loginMutation.isPending}
        error={loginError}
        challenge={loginChallenge}
        recoveryCodes={recoveryCodes}
        onCancelVerification={() => {
          loginMutation.reset();
          setLoginChallenge(null);
          setLoginError(null);
        }}
        onContinue={() => {
          loginMutation.reset();
          finishLogin();
        }}
        notice={sessionExpired ? "Je sessie is verlopen. Log opnieuw in om verder te gaan." : null}
        onSubmit={(input) => loginMutation.mutate(input)}
      />
    );
  }

  const displayName = currentUserQuery.data?.full_name ?? currentUserQuery.data?.username ?? "gebruiker";
  const avatarFallback = initialsForName(displayName);

  function onUserUpdated(updatedUser: CurrentUser) {
    queryClient.setQueryData(["current-user"], updatedUser);
    setThemePreference(updatedUser.theme_preference);
  }

  return (
    <div className="app-shell">
      <header className={`topbar ${topbarHidden ? "is-hidden" : ""}`}>
        <NavLink to={WINDWILLY_PATHS.landing} className="brand" aria-label="WindWilly landing">
          <img className="brand-logo" src={resolvedTheme === "dark" ? "/groene-noabers-logo-dark.png" : "/groene-noabers-logo.png"} alt="Groene Noabers" />
        </NavLink>
        <nav className="tabs suite-tabs" aria-label="Hoofdnavigatie">
          <div
            className={`suite-group ${showVergaderDropdown ? "is-open" : ""}`}
            aria-label="Vergaderborden projecten"
            onMouseEnter={openVergaderDropdown}
            onMouseLeave={scheduleVergaderDropdownClose}
            onFocus={openVergaderDropdown}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                scheduleVergaderDropdownClose();
              }
            }}
          >
            <NavLink to={vergaderbordenTarget}>Vergaderborden</NavLink>
            <nav
              className={`wervel-dropdown ${showVergaderDropdown ? "is-open" : ""}`}
              aria-label="Vergaderborden projectnavigatie"
              aria-hidden={!showVergaderDropdown}
            >
              {(boardProjectsQuery.data ?? []).map((project) => (
                <Link
                  key={project.id}
                  to={`${WINDWILLY_PATHS.vergaderborden}?project=${project.id}`}
                  className={activeBoardProjectId === project.id ? "active" : undefined}
                  aria-current={activeBoardProjectId === project.id ? "page" : undefined}
                >
                  {project.name}
                </Link>
              ))}
            </nav>
          </div>
          <NavLink to={WERVEL_PATHS.urenverantwoording}>Urenregistratie</NavLink>
          <NavLink to="/participatiemomenten">Participatiemomenten</NavLink>
          <div className="quiet-suite-navigation">
            <NavLink to={WINDWILLY_PATHS.module} className="quiet-suite-link">WindWilly</NavLink>
            <div
              className={`suite-group quiet-suite-group ${showWervelDropdown ? "is-open" : ""}`}
              aria-label="Wervelnieuws module"
              onMouseEnter={openWervelDropdown}
              onMouseLeave={scheduleWervelDropdownClose}
              onFocus={openWervelDropdown}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  scheduleWervelDropdownClose();
                }
              }}
            >
              <NavLink to={WERVEL_PATHS.base} className="quiet-suite-link">
                Wervelnieuws
              </NavLink>
              <nav
                className={`wervel-dropdown ${showWervelDropdown ? "is-open" : ""}`}
                aria-label="Wervelnieuws navigatie"
                aria-hidden={!showWervelDropdown}
              >
                <NavLink to={WERVEL_PATHS.main}>Main</NavLink>
                <NavLink to={WERVEL_PATHS.planning}>Planning</NavLink>
                <NavLink to={WERVEL_PATHS.database}>Bronbestanden</NavLink>
                <NavLink to={WERVEL_PATHS.log}>Log</NavLink>
                <NavLink to={WERVEL_PATHS.about}>About</NavLink>
              </nav>
            </div>
          </div>
        </nav>
        <div className="user-menu-wrap">
          <button className="user-trigger" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
            {avatarUrl ? (
              <img src={avatarUrl} alt="Profielfoto" className="avatar" />
            ) : (
              <span aria-hidden="true" className="avatar avatar-fallback">
                {avatarFallback}
              </span>
            )}
            <span className="user-display-name">{displayName}</span>
          </button>
          {menuOpen && (
            <div className="user-menu" role="menu">
              <NavLink to={WERVEL_PATHS.settings} role="menuitem" onClick={() => setMenuOpen(false)}>
                Settings
              </NavLink>
              {currentUserQuery.data?.is_admin && (
                <NavLink to={WERVEL_PATHS.admin} role="menuitem" onClick={() => setMenuOpen(false)}>
                  Admin
                </NavLink>
              )}
              <button type="button" role="menuitem" onClick={logout}>
                Uitloggen
              </button>
            </div>
          )}
        </div>
        <MobileNavigation projects={boardProjectsQuery.data ?? []} boardTarget={vergaderbordenTarget} />
      </header>

      <main className="page-content">
        <Routes>
          <Route path={WINDWILLY_PATHS.landing} element={<WindWillyLandingPage />} />
          <Route path={WINDWILLY_PATHS.module} element={<WindWillyModulePlaceholder />} />
          <Route path={WINDWILLY_PATHS.changelog} element={<ChangelogPage about={aboutQuery.data} isLoading={aboutQuery.isLoading} hasError={aboutQuery.isError} />} />
          <Route
            path={WERVEL_PATHS.main}
            element={
              <MainPage
                topics={topicsQuery.data ?? []}
                isLoading={topicsQuery.isLoading}
                hasError={topicsQuery.isError}
                recentActivity={mainActivityQuery.data ?? []}
                logIsLoading={mainActivityQuery.isLoading}
                logHasError={mainActivityQuery.isError}
                recentNotifications={mainNotificationQuery.data ?? []}
                notificationIsLoading={mainNotificationQuery.isLoading}
                notificationHasError={mainNotificationQuery.isError}
              />
            }
          />
          <Route path={WERVEL_PATHS.base} element={<Navigate to={WERVEL_PATHS.main} replace />} />
          <Route path={WERVEL_PATHS.planning} element={<PlanningPage topics={topicsQuery.data ?? []} />} />
          <Route
            path={`${WERVEL_PATHS.planning}/:topicId`}
            element={<PlanningRuleDetailPage topics={topicsQuery.data ?? []} />}
          />
          <Route path={WERVEL_PATHS.database} element={<DatabasePage currentUser={currentUserQuery.data} />} />
          <Route path={WERVEL_PATHS.log} element={<LogPage />} />
          <Route
            path={WERVEL_PATHS.settings}
            element={
              <SettingsPage
                user={currentUserQuery.data}
                avatarUrl={avatarUrl}
                displayName={displayName}
                isLoading={currentUserQuery.isLoading}
                hasError={currentUserQuery.isError}
                onUserUpdated={onUserUpdated}
                onAvatarUpdated={() => setAvatarVersion((value) => value + 1)}
              />
            }
          />
          <Route
            path={WERVEL_PATHS.admin}
            element={<AdminPage currentUser={currentUserQuery.data} />}
          />
          <Route
            path={WERVEL_PATHS.adminScheduler}
            element={<AdminSchedulerPage currentUser={currentUserQuery.data} />}
          />
          <Route
            path={WERVEL_PATHS.adminVergaderborden}
            element={currentUserQuery.data?.is_admin ? <VergaderbordenPage canManageProjects /> : <Navigate to={WINDWILLY_PATHS.vergaderborden} replace />}
          />
          <Route path={WERVEL_PATHS.about} element={<AboutPage about={aboutQuery.data} isLoading={aboutQuery.isLoading} hasError={aboutQuery.isError} />} />

          <Route path={WERVEL_PATHS.urenverantwoording} element={<UrenverantwoordingPage />} />
          <Route path="/urenverantwoording" element={<LegacyWorkHoursRedirect />} />
          <Route path={WINDWILLY_PATHS.vergaderborden} element={<VergaderbordenPage />} />
          <Route path="/participatiemomenten" element={<ParticipationPage />} />

          <Route path="/main" element={<Navigate to={WERVEL_PATHS.main} replace />} />
          <Route path="/planning" element={<Navigate to={WERVEL_PATHS.planning} replace />} />
          <Route path="/planning/:topicId" element={<LegacyPlanningDetailRedirect />} />
          <Route path="/database" element={<Navigate to={WERVEL_PATHS.database} replace />} />
          <Route path="/log" element={<Navigate to={WERVEL_PATHS.log} replace />} />
          <Route path="/settings" element={<Navigate to={WERVEL_PATHS.settings} replace />} />
          <Route path="/admin" element={<Navigate to={WERVEL_PATHS.admin} replace />} />
          <Route path="/admin/scheduler" element={<Navigate to={WERVEL_PATHS.adminScheduler} replace />} />
          <Route path="/admin/vergaderborden" element={<Navigate to={WERVEL_PATHS.adminVergaderborden} replace />} />
          <Route path="/about" element={<Navigate to={WERVEL_PATHS.about} replace />} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="app-footer">
        <div className="app-footer-inner">
          <nav className="app-footer-links" aria-label="Voettekst">
            {aboutQuery.data?.version && <small>Versie {aboutQuery.data.version}</small>}
            <NavLink to={WINDWILLY_PATHS.changelog} className="main-inline-link">Wijzigingen</NavLink>
          </nav>
          <div className="app-footer-copy">
            <small>© 2026 WindWilly · Ontwikkeld door BJ &amp; MM</small>
          </div>
        </div>
      </footer>
    </div>
  );
}

function WindWillyModulePlaceholder() {
  return (
    <section className="panel windwilly-chat-page">
      <header className="windwilly-chat-header">
        <p className="eyebrow">Placeholder · nog niet live</p>
        <h1>WindWilly Assistent</h1>
        <p className="muted">
          Dit is uitsluitend een placeholder/preview van de toekomstige assistent en nog geen
          werkende assistent. De voorbeeldchat hieronder is statisch en kan nog geen vragen beantwoorden.
        </p>
      </header>

      <div className="windwilly-chat-layout">
        <aside className="windwilly-chat-sidebar" aria-label="Voorbeeldvragen">
          <h2>Voorbeeldvragen</h2>
          <ul>
            <li>Wat is de huidige status van Windpark de Boldijk?</li>
            <li>Welke participatiemomenten staan deze maand gepland?</li>
            <li>Vat de belangrijkste omgevingsmaatregelen samen.</li>
            <li>Welke bronnen ondersteunen deze projectupdate?</li>
          </ul>
        </aside>

        <section className="windwilly-chat-window" aria-label="Chatvenster placeholder">
          <article className="chat-bubble chat-bubble-user">
            <p>Kun je een korte update geven voor bewoners over de planning van volgende week?</p>
          </article>

          <article className="chat-bubble chat-bubble-assistant">
            <p>
              Zeker. Voor volgende week staat vooral voorbereidende afstemming gepland. Er zijn
              geen werkzaamheden met directe hinder voorzien. Ik kan dit ook herschrijven als
              nieuwsbrieftekst, websitebericht of Facebookupdate.
            </p>
          </article>

          <article className="chat-bubble chat-bubble-user">
            <p>Welke punten moet ik extra duidelijk maken richting omwonenden?</p>
          </article>

          <article className="chat-bubble chat-bubble-assistant">
            <p>
              Leg vooral planning, verwachte impact en contactmogelijkheid helder uit. Verwijs naar
              bronbestanden en noteer expliciet wat al bevestigd is en wat nog onder voorbehoud
              staat.
            </p>
          </article>
        </section>
      </div>

      <div className="windwilly-chat-input" aria-label="Prompt placeholder">
        <input
          type="text"
          placeholder="Stel een vraag over windinformatie (placeholder)"
          aria-label="Vraag invoeren"
          disabled
        />
        <button type="button" disabled>
          Versturen
        </button>
      </div>
    </section>
  );
}

function SuitePlaceholderPage({ title, description }: { title: string; description: string }) {
  return (
    <section className="panel">
      <h1>{title}</h1>
      <p className="muted">{description}</p>
    </section>
  );
}

function LegacyPlanningDetailRedirect() {
  const params = useParams<{ topicId: string }>();
  if (!params.topicId) {
    return <Navigate to={WERVEL_PATHS.planning} replace />;
  }
  return <Navigate to={`${WERVEL_PATHS.planning}/${params.topicId}`} replace />;
}

function MainPage({
  topics,
  isLoading,
  hasError,
  recentActivity,
  logIsLoading,
  logHasError,
  recentNotifications,
  notificationIsLoading,
  notificationHasError
}: {
  topics: Topic[];
  isLoading: boolean;
  hasError: boolean;
  recentActivity: ActivityFeedItem[];
  logIsLoading: boolean;
  logHasError: boolean;
  recentNotifications: NotificationFeedItem[];
  notificationIsLoading: boolean;
  notificationHasError: boolean;
}) {
  const totalTopics = topics.length;
  const plannedTopics = topics.filter((topic) => Boolean(topic.planning_at)).length;
  const readyTopics = topics.filter(
    (topic) => topic.workflow_state === "approved" || topic.workflow_state === "scheduled"
  ).length;
  const publishedTopics = topics.filter((topic) => topic.workflow_state === "published").length;
  const reviewTopics = topics.filter((topic) => topic.workflow_state === "review").length;

  const nextPlannedTopic =
    [...topics]
      .filter((topic) => Boolean(topic.planning_at))
      .sort((left, right) => {
        const leftTime = left.planning_at ? new Date(left.planning_at).getTime() : Number.MAX_SAFE_INTEGER;
        const rightTime = right.planning_at ? new Date(right.planning_at).getTime() : Number.MAX_SAFE_INTEGER;
        return leftTime - rightTime;
      })[0] ?? null;

  const topThemes = Object.entries(
    topics.reduce<Record<string, number>>((acc, topic) => {
      const key = topic.theme.trim() || "Onbekend thema";
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {})
  )
    .sort((left, right) => right[1] - left[1])
    .slice(0, 3);

  return (
    <section className="main-dashboard">
      <article className="panel status-notice" role="status">
        <p className="eyebrow">Work in progress</p>
        <h1>Wervelnieuws is nog in ontwikkeling</h1>
        <p>
          Deze module wordt stap voor stap opgebouwd. Gebruik de beschikbare functies met extra controle en
          verwacht dat onderdelen nog wijzigen voordat de volledige workflow stabiel is.
        </p>
      </article>

      {isLoading && (
        <article className="panel">
          <h2>Dashboard laden</h2>
          <p className="muted">De actuele statistieken worden opgehaald.</p>
        </article>
      )}

      {hasError && !isLoading && (
        <article className="panel">
          <h2>Statistieken niet beschikbaar</h2>
          <p className="error">De planning kon niet worden geladen. Vernieuw de pagina of probeer het later opnieuw.</p>
        </article>
      )}

      {!isLoading && !hasError && (
        <>
          <section className="main-stats-grid" aria-label="Main statistieken">
            <article className="panel main-stat-card">
              <p className="eyebrow">Totaal onderwerpen</p>
              <strong>{totalTopics}</strong>
              <span className="muted">Alle onderwerpen in het systeem.</span>
            </article>
            <article className="panel main-stat-card">
              <p className="eyebrow">Met planningdatum</p>
              <strong>{plannedTopics}</strong>
              <span className="muted">Onderwerpen met een ingeplande genereerdatum.</span>
            </article>
            <article className="panel main-stat-card">
              <p className="eyebrow">Klaar voor publicatie</p>
              <strong>{readyTopics}</strong>
              <span className="muted">Onderwerpen in akkoord of publicatieplanning.</span>
            </article>
            <article className="panel main-stat-card">
              <p className="eyebrow">Gepubliceerd</p>
              <strong>{publishedTopics}</strong>
              <span className="muted">Onderwerpen die al live staan.</span>
            </article>
          </section>

          <section className="main-content-grid">
            <article className="panel">
              <h2>Workflow overzicht</h2>
              {topics.length === 0 ? (
                <p className="muted">
                  Voeg je eerste planningsregel toe in Planning. Upload daarna bronbestanden in Database voor
                  betere AI-onderbouwing.
                </p>
              ) : (
                <ul className="next-list">
                  <li>
                    <span>In review</span>
                    <strong>{reviewTopics}</strong>
                  </li>
                  <li>
                    <span>Klaar voor publicatie</span>
                    <strong>{readyTopics}</strong>
                  </li>
                  <li>
                    <span>Nog op te starten</span>
                    <strong>{Math.max(totalTopics - plannedTopics, 0)}</strong>
                  </li>
                </ul>
              )}
            </article>

            <article className="panel">
              <h2>Komende planning</h2>
              {nextPlannedTopic ? (
                <>
                  <p>
                    <strong>{nextPlannedTopic.subject}</strong>
                  </p>
                  <p className="muted">
                    {nextPlannedTopic.project_name} - {nextPlannedTopic.planning_at ? formatAmsterdamDateTime(nextPlannedTopic.planning_at) : "-"}
                  </p>
                </>
              ) : (
                <p className="muted">Er staat nog geen planningdatum ingevuld.</p>
              )}

              <h3>Topthema's</h3>
              <ul className="stats-list">
                {topThemes.length === 0 && <li>Geen themagegevens beschikbaar.</li>}
                {topThemes.map(([theme, count]) => (
                  <li key={theme}>
                    <span>{theme}</span>
                    <strong>{count}</strong>
                  </li>
                ))}
              </ul>
            </article>

              <article className="panel">
                <h2>Recente meldingen</h2>
                <p className="muted">Succes- en foutmeldingen richting n8n (afgelopen 7 dagen).</p>
                {notificationIsLoading && <p className="muted">Meldingen laden...</p>}
                {notificationHasError && !notificationIsLoading && (
                  <p className="error">Meldingen konden niet worden geladen.</p>
                )}
                {!notificationIsLoading && !notificationHasError && recentNotifications.length === 0 && (
                  <p className="muted">Nog geen meldingen beschikbaar.</p>
                )}
                {!notificationIsLoading && !notificationHasError && recentNotifications.length > 0 && (
                  <ul className="main-log-list">
                    {recentNotifications.map((item) => (
                      <li key={item.id}>
                        <div>
                          <strong>{notificationEventLabel(item.event_type)}</strong>
                          <span className="muted">{item.topic_subject?.trim() || "Zonder onderwerp"}</span>
                        </div>
                        <span className={`notification-pill notification-${item.status}`}>
                          {item.status === "success" ? "Succes" : "Fout"}
                        </span>
                        <span className="muted">
                          {formatAmsterdamDateTime(item.created_at)} - {item.message}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {!notificationIsLoading && !notificationHasError && recentNotifications.length === 0 && !logHasError && !logIsLoading && recentActivity.length > 0 && (
                  <p className="muted">Er zijn wel activiteiten, maar nog geen notificatiemeldingen.</p>
                )}
                <NavLink to={WERVEL_PATHS.log} className="main-inline-link">
                  Bekijk volledig logboek
                </NavLink>
              </article>

            <article className="panel feature-suggestion-panel">
              <h2>Feature suggestie #1</h2>
              <p>
                Voeg op de Log-pagina een exportknop toe om gefilterde logregels als CSV te downloaden voor
                intern overleg en maandrapportages.
              </p>
            </article>
          </section>
        </>
      )}
    </section>
  );
}

function PlanningPage({ topics }: { topics: Topic[] }) {
  type PlanningSortKey =
    | "subject"
    | "theme"
    | "project"
    | "status"
    | "planning_at"
    | "published_at"
    | "website"
    | "facebook"
    | "newsletter";

  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [newSubject, setNewSubject] = useState("");
  const [newTheme, setNewTheme] = useState("");
  const [newEditorialNotes, setNewEditorialNotes] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const projectsQuery = useQuery({
    queryKey: ["database-projects"],
    queryFn: listDatabaseProjects
  });
  const topicThemesQuery = useQuery({
    queryKey: ["topic-themes"],
    queryFn: listTopicThemes
  });
  const topicTemplatesQuery = useQuery({
    queryKey: ["topic-schedule-templates"],
    queryFn: listTopicScheduleTemplates
  });
  const [newProjectId, setNewProjectId] = useState("");
  const [projectFilterId, setProjectFilterId] = useState("all");
  const [newPlanningAt, setNewPlanningAt] = useState("");
  const [newChannels, setNewChannels] = useState<string[]>([
    "website",
    "facebook",
    "newsletter"
  ]);
  const planningThemeOptions = useMemo(() => {
    const fromApi = (topicThemesQuery.data ?? []).map((item) => item.name.trim()).filter(Boolean);
    if (fromApi.length > 0) {
      return fromApi.sort((left, right) => left.localeCompare(right, "nl-NL"));
    }
    const fallback = ["Algemeen", "Planning", "Techniek", "Omgeving", "Veiligheid", "Participatie"];
    return fallback.sort((left, right) => left.localeCompare(right, "nl-NL"));
  }, [topicThemesQuery.data]);
  const [sortKey, setSortKey] = useState<PlanningSortKey>("planning_at");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  useEffect(() => {
    if (newProjectId) {
      return;
    }
    const firstProject = projectsQuery.data?.[0];
    if (firstProject) {
      setNewProjectId(firstProject.id);
    }
  }, [projectsQuery.data, newProjectId]);

  const createTopicMutation = useMutation({
    mutationFn: createTopic,
    onSuccess: () => {
      setFeedback("Planningsregel toegevoegd.");
      setNewSubject("");
      setNewTheme("");
      setNewEditorialNotes("");
      setSelectedTemplateId("");
      setNewProjectId(projectsQuery.data?.[0]?.id ?? "");
      setNewPlanningAt("");
      setNewChannels(["website", "facebook", "newsletter"]);
      queryClient.invalidateQueries({ queryKey: ["topics"] });
    },
    onError: () => setFeedback("Toevoegen van planningsregel is mislukt.")
  });

  const updateTopicMutation = useMutation({
    mutationFn: ({
      topicId,
      payload
    }: {
      topicId: string;
      payload: Partial<{
        workflow_state: string;
        target_channels: string[];
      }>;
    }) => updateTopic(topicId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["topics"] });
    },
    onError: () => {
      setFeedback("Bijwerken van planningsregel is mislukt.");
    }
  });

  const importCsvMutation = useMutation({
    mutationFn: importTopicsCsv,
    onSuccess: (result) => {
      if (result.failed > 0) {
        const first = result.errors[0]?.error ?? "Onbekende fout";
        setFeedback(
          `Import klaar: ${result.created} toegevoegd, ${result.failed} mislukt (eerste fout: ${first}).`
        );
      } else {
        setFeedback(`Import klaar: ${result.created} toegevoegd.`);
      }
      queryClient.invalidateQueries({ queryKey: ["topics"] });
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("CSV columns must be exactly")) {
        setFeedback(
          "CSV-kolommen zijn ongeldig. Gebruik: onderwerp,thema,project,geplande_datum,opmerkingen,website,facebook,nieuwsbrief"
        );
        return;
      }
      setFeedback("CSV-import mislukt.");
    }
  });

  const filteredTopics = topics.filter((topic) =>
    projectFilterId === "all" ? true : topic.project_id === projectFilterId
  );

  const sortedTopics = [...filteredTopics].sort((left, right) => {
    const leftStatus = displayStatus(left.workflow_state);
    const rightStatus = displayStatus(right.workflow_state);
    const leftProject = left.project_name;
    const rightProject = right.project_name;
    const leftPlan = left.planning_at ? new Date(left.planning_at).getTime() : 0;
    const rightPlan = right.planning_at ? new Date(right.planning_at).getTime() : 0;
    const leftWeb = left.target_channels.includes("website") ? 1 : 0;
    const rightWeb = right.target_channels.includes("website") ? 1 : 0;
    const leftFb = left.target_channels.includes("facebook") ? 1 : 0;
    const rightFb = right.target_channels.includes("facebook") ? 1 : 0;
    const leftNl = left.target_channels.includes("newsletter") ? 1 : 0;
    const rightNl = right.target_channels.includes("newsletter") ? 1 : 0;
    let compare = 0;
    if (sortKey === "subject") {
      compare = left.subject.localeCompare(right.subject);
    } else if (sortKey === "theme") {
      compare = left.theme.localeCompare(right.theme);
    } else if (sortKey === "project") {
      compare = leftProject.localeCompare(rightProject);
    } else if (sortKey === "status") {
      compare = leftStatus.localeCompare(rightStatus);
    } else if (sortKey === "planning_at") {
      compare = leftPlan - rightPlan;
    } else if (sortKey === "published_at") {
      compare = 0;
    } else if (sortKey === "website") {
      compare = leftWeb - rightWeb;
    } else if (sortKey === "facebook") {
      compare = leftFb - rightFb;
    } else if (sortKey === "newsletter") {
      compare = leftNl - rightNl;
    }
    return sortDirection === "asc" ? compare : -compare;
  });

  function toggleChannel(channel: string, checked: boolean) {
    setNewChannels((current) => {
      if (checked) {
        return Array.from(new Set([...current, channel]));
      }
      return current.filter((item) => item !== channel);
    });
  }

  function submitPlanningRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    const normalizedSubject = newSubject.trim();
    if (normalizedSubject.length > EDITABLE_TITLE_MAX_LENGTH) {
      setFeedback(`Onderwerp mag maximaal ${EDITABLE_TITLE_MAX_LENGTH} tekens bevatten.`);
      return;
    }
    if (newChannels.length === 0) {
      setFeedback("Selecteer minimaal een doelmedium.");
      return;
    }
    if (!newPlanningAt) {
      setFeedback("Vul een geplande datum en tijd in.");
      return;
    }
    if (!newTheme) {
      setFeedback("Kies een thema.");
      return;
    }
    if (!newProjectId) {
      setFeedback("Kies een project.");
      return;
    }
    createTopicMutation.mutate({
      title: normalizedSubject,
      subject: normalizedSubject,
      theme: newTheme.trim(),
      project_id: newProjectId,
      editorial_notes: newEditorialNotes.trim(),
      planning_at: new Date(newPlanningAt).toISOString(),
      target_channels: newChannels
    });
  }

  function applyPlanningTemplate(templateId: string) {
    setSelectedTemplateId(templateId);
    const template = (topicTemplatesQuery.data ?? []).find((item) => item.id === templateId);
    if (!template) {
      return;
    }
    const projectName =
      (projectsQuery.data ?? []).find((project) => project.id === newProjectId)?.name ?? "project";
    const subject = template.subject_template.replaceAll("{project}", projectName);
    setNewSubject(subject);
    setNewTheme(template.theme);
    setNewEditorialNotes(template.editorial_notes);
    const base = new Date();
    base.setDate(base.getDate() + 1);
    const [hours, minutes] = template.planning_time.split(":").map((value) => Number(value));
    base.setHours(Number.isFinite(hours) ? hours : 9, Number.isFinite(minutes) ? minutes : 0, 0, 0);
    const localIso = new Date(base.getTime() - base.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setNewPlanningAt(localIso);
    setFeedback(`Sjabloon toegepast: ${template.label}.`);
  }

  async function onCsvPicked(file: File | null) {
    if (!file) {
      return;
    }
    setFeedback("CSV wordt geimporteerd...");
    await importCsvMutation.mutateAsync(file);
  }

  function toggleSort(nextKey: PlanningSortKey) {
    if (sortKey === nextKey) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(nextKey);
    setSortDirection(nextKey === "planning_at" ? "desc" : "asc");
  }

  function sortClass(key: PlanningSortKey): string {
    if (sortKey !== key) {
      return "";
    }
    return sortDirection === "asc" ? "is-sorted-asc" : "is-sorted-desc";
  }

  function ariaSortFor(key: PlanningSortKey): "none" | "ascending" | "descending" {
    if (sortKey !== key) {
      return "none";
    }
    return sortDirection === "asc" ? "ascending" : "descending";
  }

  function updateTopicChannel(topic: Topic, channel: string, checked: boolean) {
    const next = checked
      ? Array.from(new Set([...topic.target_channels, channel]))
      : topic.target_channels.filter((item) => item !== channel);
    if (next.length === 0) {
      setFeedback("Minimaal een doelmedium moet aan staan.");
      return;
    }
    setFeedback(null);
    updateTopicMutation.mutate({
      topicId: topic.id,
      payload: { target_channels: next }
    });
  }

  return (
    <section className="panel">
      <h1>Planning</h1>
      <p className="muted">Elke planningsregel is een apart bericht met eigen doelmedia.</p>

      <div className="planning-actions">
        <label className="planning-import-label">
          CSV importeren
          <input
            type="file"
            accept=".csv,text/csv"
            aria-label="CSV planning import"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              void onCsvPicked(file);
              event.currentTarget.value = "";
            }}
            disabled={importCsvMutation.isPending}
          />
          <span className="muted small-text">
            Vaste kolommen: onderwerp,thema,project,geplande_datum,opmerkingen,website,facebook,nieuwsbrief
          </span>
        </label>

        <label>
          Projectfilter
          <select
            aria-label="Projectfilter"
            value={projectFilterId}
            onChange={(event) => setProjectFilterId(event.target.value)}
          >
            <option value="all">Alle projecten</option>
            {(projectsQuery.data ?? []).map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>

        <form className="planning-form" onSubmit={submitPlanningRule}>
          <select
            aria-label="Planningssjabloon"
            value={selectedTemplateId}
            onChange={(event) => applyPlanningTemplate(event.target.value)}
          >
            <option value="">Kies sjabloon (optioneel)</option>
            {(topicTemplatesQuery.data ?? []).map((template) => (
              <option key={template.id} value={template.id}>
                {template.label}
              </option>
            ))}
          </select>
          <input
            aria-label="Onderwerp"
            placeholder="Onderwerp"
            value={newSubject}
            onChange={(event) => setNewSubject(event.target.value)}
            minLength={3}
            maxLength={EDITABLE_TITLE_MAX_LENGTH}
            required
          />
          <select
            aria-label="Thema"
            value={newTheme}
            onChange={(event) => setNewTheme(event.target.value)}
            required
          >
            <option value="" disabled>
              Kies thema
            </option>
            {planningThemeOptions.map((themeOption) => (
              <option key={themeOption} value={themeOption}>
                {themeOption}
              </option>
            ))}
          </select>
          <select
            aria-label="Project"
            value={newProjectId}
            onChange={(event) => setNewProjectId(event.target.value)}
            required
          >
            <option value="" disabled>
              Kies project
            </option>
            {(projectsQuery.data ?? []).map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
          <input
            type="datetime-local"
            aria-label="Geplande datum en tijd"
            value={newPlanningAt}
            onChange={(event) => setNewPlanningAt(event.target.value)}
            required
          />
          <textarea
            aria-label="Opmerkingen"
            placeholder="Opmerkingen voor redactie/AI"
            value={newEditorialNotes}
            onChange={(event) => setNewEditorialNotes(event.target.value)}
            rows={2}
          />
          <div className="planning-media-options" role="group" aria-label="Doelmedia">
            <label>
              <input
                type="checkbox"
                checked={newChannels.includes("website")}
                onChange={(event) => toggleChannel("website", event.target.checked)}
              />
              Website
            </label>
            <label>
              <input
                type="checkbox"
                checked={newChannels.includes("facebook")}
                onChange={(event) => toggleChannel("facebook", event.target.checked)}
              />
              Facebook
            </label>
            <label>
              <input
                type="checkbox"
                checked={newChannels.includes("newsletter")}
                onChange={(event) => toggleChannel("newsletter", event.target.checked)}
              />
              Nieuwsbrief
            </label>
          </div>
          <button type="submit" disabled={createTopicMutation.isPending}>
            Regel toevoegen
          </button>
        </form>
      </div>

      {feedback && (
        <p
          role="status"
          className={feedback.includes("mislukt") || feedback.includes("ongeldig") ? "error" : "success"}
        >
          {feedback}
        </p>
      )}

      <div className="table-wrap">
        <ResponsiveTable className="planning-table">
          <thead>
            <ResponsiveRow>
              <th aria-sort={ariaSortFor("subject")}>
                <button type="button" className={`table-sort ${sortClass("subject")}`} onClick={() => toggleSort("subject")}>Onderwerp</button>
              </th>
              <th aria-sort={ariaSortFor("theme")}>
                <button type="button" className={`table-sort ${sortClass("theme")}`} onClick={() => toggleSort("theme")}>Thema</button>
              </th>
              <th aria-sort={ariaSortFor("project")}>
                <button type="button" className={`table-sort ${sortClass("project")}`} onClick={() => toggleSort("project")}>Project</button>
              </th>
              <th aria-sort={ariaSortFor("status")}>
                <button type="button" className={`table-sort ${sortClass("status")}`} onClick={() => toggleSort("status")}>Status</button>
              </th>
              <th aria-sort={ariaSortFor("planning_at")}>
                <button type="button" className={`table-sort ${sortClass("planning_at")}`} onClick={() => toggleSort("planning_at")}>Geplande datum</button>
              </th>
              <th aria-sort={ariaSortFor("published_at")}>
                <button type="button" className={`table-sort ${sortClass("published_at")}`} onClick={() => toggleSort("published_at")}>Plaatsingdatum</button>
              </th>
              <th aria-sort={ariaSortFor("website")}>
                <button type="button" className={`table-sort ${sortClass("website")}`} onClick={() => toggleSort("website")}>Website</button>
              </th>
              <th aria-sort={ariaSortFor("facebook")}>
                <button type="button" className={`table-sort ${sortClass("facebook")}`} onClick={() => toggleSort("facebook")}>Facebook</button>
              </th>
              <th aria-sort={ariaSortFor("newsletter")}>
                <button type="button" className={`table-sort ${sortClass("newsletter")}`} onClick={() => toggleSort("newsletter")}>Nieuwsbrief</button>
              </th>
              <th>Acties</th>
            </ResponsiveRow>
          </thead>
          <tbody>
            {sortedTopics.length === 0 && (
              <ResponsiveRow>
                <td colSpan={10}>Nog geen records beschikbaar.</td>
              </ResponsiveRow>
            )}
            {sortedTopics.map((topic) => (
              <ResponsiveRow key={topic.id}>
                <td>{topic.subject}</td>
                <td>{topic.theme}</td>
                <td>{topic.project_name}</td>
                <td>
                  <span title={statusHelp(topic.workflow_state)}>{displayStatus(topic.workflow_state)}</span>
                </td>
                <td>{topic.planning_at ? formatAmsterdamDateTime(topic.planning_at) : "-"}</td>
                <td>-</td>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Website ${topic.subject}`}
                    checked={topic.target_channels.includes("website")}
                    onChange={(event) => updateTopicChannel(topic, "website", event.target.checked)}
                    disabled={updateTopicMutation.isPending}
                  />
                </td>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Facebook ${topic.subject}`}
                    checked={topic.target_channels.includes("facebook")}
                    onChange={(event) => updateTopicChannel(topic, "facebook", event.target.checked)}
                    disabled={updateTopicMutation.isPending}
                  />
                </td>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Nieuwsbrief ${topic.subject}`}
                    checked={topic.target_channels.includes("newsletter")}
                    onChange={(event) => updateTopicChannel(topic, "newsletter", event.target.checked)}
                    disabled={updateTopicMutation.isPending}
                  />
                </td>
                <td>
                  <button
                    type="button"
                    onClick={() => navigate(`${WERVEL_PATHS.planning}/${topic.id}`)}
                    aria-label={`Open planningsregel ${topic.subject}`}
                  >
                    Open
                  </button>
                </td>
              </ResponsiveRow>
            ))}
          </tbody>
        </ResponsiveTable>
      </div>
    </section>
  );
}

function PlanningRuleDetailPage({ topics }: { topics: Topic[] }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const params = useParams<{ topicId: string }>();
  const topicId = params.topicId ?? "";
  const topic = topics.find((item) => item.id === topicId) ?? null;
  const [feedback, setFeedback] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [textFeedbackDraft, setTextFeedbackDraft] = useState("");
  const [imageFeedbackDraft, setImageFeedbackDraft] = useState("");
  const [generationAtDraft, setGenerationAtDraft] = useState("");
  const [publicationAtDraft, setPublicationAtDraft] = useState("");
  const [variantDrafts, setVariantDrafts] = useState<Record<string, VariantDraft>>({});
  const [activeChannel, setActiveChannel] = useState<ContentChannelVariant["channel"] | null>(null);
  const [sourceFeedback, setSourceFeedback] = useState<string | null>(null);
  const [sourceUploadInProgress, setSourceUploadInProgress] = useState(false);

  const versionsQuery = useQuery({
    queryKey: ["topic-versions", topicId],
    queryFn: () => listVersions(topicId),
    enabled: Boolean(topicId)
  });

  const documentsQuery = useQuery({
    queryKey: ["topic-documents", topicId],
    queryFn: () => listTopicDocuments(topicId),
    enabled: Boolean(topicId)
  });

  const variantsQuery = useQuery({
    queryKey: ["topic-variants", topicId],
    queryFn: () => listCurrentVariants(topicId),
    enabled: Boolean(topicId)
  });

  const scheduleQuery = useQuery({
    queryKey: ["topic-current-schedule", topicId],
    queryFn: () => getCurrentSchedule(topicId),
    enabled: Boolean(topicId),
    retry: false
  });

  const updateNotesMutation = useMutation({
    mutationFn: (editorialNotes: string) => updateTopic(topicId, { editorial_notes: editorialNotes }),
    onSuccess: () => {
      setFeedback("Opmerkingen opgeslagen.");
      queryClient.invalidateQueries({ queryKey: ["topics"] });
    },
    onError: () => setFeedback("Opslaan van opmerkingen is mislukt.")
  });

  const updatePartFeedbackMutation = useMutation({
    mutationFn: ({ textFeedback, imageFeedback }: { textFeedback: string; imageFeedback: string }) =>
      updateTopic(topicId, { text_feedback: textFeedback, image_feedback: imageFeedback }),
    onSuccess: () => {
      setFeedback("Opmerkingen voor tekst en afbeelding opgeslagen.");
      queryClient.invalidateQueries({ queryKey: ["topics"] });
    },
    onError: () => setFeedback("Opslaan van tekst/afbeelding opmerkingen is mislukt.")
  });

  const updateGenerationDateMutation = useMutation({
    mutationFn: (planningAt: string) => updateTopic(topicId, { planning_at: planningAt }),
    onSuccess: () => {
      setFeedback("Generatiedatum opgeslagen.");
      queryClient.invalidateQueries({ queryKey: ["topics"] });
    },
    onError: () => setFeedback("Opslaan van generatiedatum is mislukt.")
  });

  const updatePublicationDateMutation = useMutation({
    mutationFn: async (publishAt: string) => {
      try {
        return await scheduleTopic(topicId, publishAt);
      } catch {
        await regenerateContent(topicId);
        return scheduleTopic(topicId, publishAt);
      }
    },
    onSuccess: () => {
      setFeedback("Publicatiedatum opgeslagen.");
      queryClient.invalidateQueries({ queryKey: ["topic-versions", topicId] });
      queryClient.invalidateQueries({ queryKey: ["topic-variants", topicId] });
      queryClient.invalidateQueries({ queryKey: ["topic-current-schedule", topicId] });
      queryClient.invalidateQueries({ queryKey: ["topics"] });
    },
    onError: (error) => {
      const message = extractApiErrorMessage(error);
      if (message) {
        setFeedback(`Opslaan van publicatiedatum is mislukt: ${message}`);
        return;
      }
      setFeedback("Opslaan van publicatiedatum is mislukt.");
    }
  });

  const regenerateMutation = useMutation({
    mutationFn: () => regenerateContent(topicId),
    onSuccess: () => {
      setFeedback("Artikelen opnieuw gegenereerd.");
      queryClient.invalidateQueries({ queryKey: ["topic-versions", topicId] });
      queryClient.invalidateQueries({ queryKey: ["topic-variants", topicId] });
      queryClient.invalidateQueries({ queryKey: ["topics"] });
    },
    onError: (error) => {
      const message = extractApiErrorMessage(error);
      if (message) {
        setFeedback(`Opnieuw genereren is mislukt: ${message}`);
        return;
      }
      setFeedback("Opnieuw genereren is mislukt.");
    }
  });

  const generateMutation = useMutation({
    mutationFn: () => triggerGeneration(topicId),
    onSuccess: () => {
      setFeedback("Content gegenereerd.");
      queryClient.invalidateQueries({ queryKey: ["topic-versions", topicId] });
      queryClient.invalidateQueries({ queryKey: ["topic-variants", topicId] });
      queryClient.invalidateQueries({ queryKey: ["topics"] });
    },
    onError: (error) => {
      const message = extractApiErrorMessage(error);
      if (message) {
        setFeedback(`Genereren is mislukt: ${message}`);
        return;
      }
      setFeedback("Genereren is mislukt.");
    }
  });

  const saveVariantMutation = useMutation({
    mutationFn: ({
      channel,
      payload
    }: {
      channel: ContentChannelVariant["channel"];
      payload: Pick<ContentChannelVariant, "title" | "article_body" | "summary">;
    }) => updateVariant(topicId, channel, payload),
    onSuccess: () => {
      setFeedback("Wijzigingen opgeslagen.");
      queryClient.invalidateQueries({ queryKey: ["topic-variants", topicId] });
    },
    onError: () => setFeedback("Opslaan van variant is mislukt.")
  });

  const approveVariantPartMutation = useMutation({
    mutationFn: ({ channel, part }: { channel: ContentChannelVariant["channel"]; part: "text" | "image" }) =>
      approveVariantPart(topicId, channel, part),
    onSuccess: () => {
      setFeedback("Onderdeel goedgekeurd.");
      queryClient.invalidateQueries({ queryKey: ["topic-variants", topicId] });
    },
    onError: () => setFeedback("Onderdeel goedkeuren is mislukt.")
  });

  const rejectVariantPartMutation = useMutation({
    mutationFn: ({
      channel,
      part,
      note
    }: {
      channel: ContentChannelVariant["channel"];
      part: "text" | "image";
      note: string;
    }) => rejectVariantPart(topicId, channel, part, note),
    onSuccess: () => {
      setFeedback("Onderdeel afgewezen.");
      queryClient.invalidateQueries({ queryKey: ["topic-variants", topicId] });
    },
    onError: () => setFeedback("Onderdeel afwijzen is mislukt.")
  });

  const approveTopicMutation = useMutation({
    mutationFn: () => approveTopic(topicId),
    onSuccess: () => {
      setFeedback("Planningsregel is akkoord gezet.");
      queryClient.invalidateQueries({ queryKey: ["topics"] });
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("Not all channels approved")) {
        setFeedback("Nog niet alle actieve doelmedia zijn goedgekeurd.");
        return;
      }
      setFeedback("Akkoord zetten is mislukt.");
    }
  });

  const uploadSourceMutation = useMutation({
    mutationFn: async ({ file, durationSeconds }: { file: File; durationSeconds?: number }) =>
      uploadTopicDocument(topicId, file, durationSeconds),
    onSuccess: (document) => {
      setSourceUploadInProgress(false);
      setSourceFeedback(
        document.doc_type === "audio"
          ? "Audio-opname geüpload. Transcriptie start automatisch op de achtergrond."
          : "Bronbestand geüpload en geïndexeerd."
      );
      queryClient.invalidateQueries({ queryKey: ["topic-documents", topicId] });
      queryClient.invalidateQueries({ queryKey: ["topic-versions", topicId] });
      queryClient.invalidateQueries({ queryKey: ["topic-variants", topicId] });
    },
    onError: (error) => {
      setSourceUploadInProgress(false);
      const message = extractApiErrorMessage(error);
      if (message.includes("180 minutes")) {
        setSourceFeedback("De opname is te lang. Gebruik maximaal 180 minuten.");
        return;
      }
      if (message.includes("250 MB")) {
        setSourceFeedback("De opname is te groot. Gebruik maximaal 250 MB.");
        return;
      }
      if (message.includes("duration")) {
        setSourceFeedback("De opnameduur kon niet worden bepaald. Probeer opnieuw.");
        return;
      }
      setSourceFeedback(message || "Uploaden van de bron is mislukt.");
    }
  });

  const retrySourceMutation = useMutation({
    mutationFn: (documentId: string) => retryTopicDocumentTranscription(topicId, documentId),
    onSuccess: () => {
      setSourceFeedback("Transcriptie opnieuw ingepland.");
      queryClient.invalidateQueries({ queryKey: ["topic-documents", topicId] });
    },
    onError: () => setSourceFeedback("Opnieuw proberen van transcriptie is mislukt.")
  });

  const selectedVersion =
    (versionsQuery.data ?? []).find((version) => version.is_current) ??
    (versionsQuery.data ?? [])[0] ??
    null;
  const variants = variantsQuery.data ?? [];
  const variantsErrorMessage = extractApiErrorMessage(variantsQuery.error);

  useEffect(() => {
    setNotesDraft(topic?.editorial_notes ?? "");
  }, [topic?.id, topic?.editorial_notes]);

  useEffect(() => {
    setTextFeedbackDraft(topic?.text_feedback ?? "");
    setImageFeedbackDraft(topic?.image_feedback ?? "");
  }, [topic?.id, topic?.text_feedback, topic?.image_feedback]);

  useEffect(() => {
    setGenerationAtDraft(toDatetimeLocalInputValue(topic?.planning_at ?? null));
  }, [topic?.id, topic?.planning_at]);

  useEffect(() => {
    const scheduled = scheduleQuery.data?.scheduled_for ?? null;
    setPublicationAtDraft(toDatetimeLocalInputValue(scheduled));
  }, [scheduleQuery.data?.scheduled_for, topic?.id]);

  useEffect(() => {
    if (variants.length === 0) {
      return;
    }
    setVariantDrafts((current) => {
      const next = { ...current };
      for (const variant of variants) {
        if (!next[variant.channel]) {
          next[variant.channel] = {
            title: variant.title,
            article_body: variant.article_body,
            summary: variant.summary
          };
        }
      }
      return next;
    });
  }, [variants]);

  useEffect(() => {
    const firstChannel = topic?.target_channels[0] as ContentChannelVariant["channel"] | undefined;
    if (!firstChannel) {
      setActiveChannel(null);
      return;
    }
    setActiveChannel((current) => {
      if (current && topic?.target_channels.includes(current)) {
        return current;
      }
      return firstChannel;
    });
  }, [topic?.id, topic?.target_channels]);

  const allSourceDocuments = documentsQuery.data ?? [];
  const rootSourceDocuments = allSourceDocuments.filter((document) => !document.parent_source_document_id);
  const transcriptByParentId = new Map(
    allSourceDocuments
      .filter((document) => Boolean(document.parent_source_document_id))
      .map((document) => [document.parent_source_document_id as string, document])
  );

  async function handleSourceUpload(file: File | null) {
    if (!file) {
      return;
    }
    setSourceFeedback(null);
    setSourceUploadInProgress(true);
    try {
      const durationSeconds = isAudioSourceFile(file) ? await readAudioDuration(file) : undefined;
      uploadSourceMutation.mutate({ file, durationSeconds });
    } catch (error) {
      setSourceUploadInProgress(false);
      setSourceFeedback(error instanceof Error ? error.message : "Kon de bron niet uploaden.");
    }
  }

  const sourceTrace = extractSourceTrace(selectedVersion);
  const sourceTraceDisplay = useMemo(() => rankSourceTraceByScore(sourceTrace), [sourceTrace]);
  if (!topic) {
    return (
      <section className="panel">
        <h1>Planningsregel niet gevonden</h1>
        <p className="muted">Deze planningsregel bestaat niet meer of is nog niet geladen.</p>
        <div className="detail-actions">
          <button type="button" onClick={() => navigate(WERVEL_PATHS.planning)}>Terug naar planning</button>
        </div>
      </section>
    );
  }

  const generationPlannedAt = topic.planning_at
    ? formatAmsterdamDateTime(topic.planning_at)
    : "nog niet gepland";
  const topicSubject = topic.subject;
  const publicationPlannedAt = scheduleQuery.data?.scheduled_for
    ? formatAmsterdamDateTime(scheduleQuery.data.scheduled_for)
    : "nog niet gepland";

  const planningSteps = getPlanningSteps({
    workflowState: topic.workflow_state,
    generationPlannedAt,
    publicationPlannedAt,
    hasGenerationPlan: Boolean(topic.planning_at),
    hasPublicationPlan: Boolean(scheduleQuery.data?.scheduled_for)
  });
  const currentStep = planningSteps.find((step) => step.isCurrent) ?? planningSteps[0];
  const requiredChannels = topic.target_channels;
  const allApproved = requiredChannels.every((channel) => {
    const item = variants.find((variant) => variant.channel === channel);
    return item?.text_approval_state === "approved" && item?.image_approval_state === "approved";
  });

  const availableChannels = topic.target_channels as ContentChannelVariant["channel"][];
  const previewChannels: ContentChannelVariant["channel"][] = ["facebook", "newsletter", "website"];
  const selectedChannel =
    (activeChannel && availableChannels.includes(activeChannel) ? activeChannel : availableChannels[0]) ??
    "website";
  const selectedVariant = variants.find((item) => item.channel === selectedChannel) ?? null;
  const selectedFallbackDraft: VariantDraft = {
    title: selectedVariant?.title ?? selectedVersion?.title ?? topicSubject,
    article_body: selectedVariant?.article_body ?? selectedVersion?.article_body ?? "",
    summary: selectedVariant?.summary ?? selectedVersion?.summary ?? ""
  };
  const selectedDraft = normalizeVariantDraft(variantDrafts[selectedChannel] ?? selectedFallbackDraft, {
    fallbackTitle: topicSubject
  });
  const selectedTitleTooLong = selectedDraft.title.trim().length > EDITABLE_TITLE_MAX_LENGTH;
  const selectedApprovalState = selectedVariant?.approval_state ?? "pending";
  const selectedApprovalLabel = approvalStateLabel(selectedApprovalState);

  function getNormalizedDraftForChannel(channel: ContentChannelVariant["channel"]): VariantDraft {
    const variant = variants.find((item) => item.channel === channel) ?? null;
    const fallbackDraft: VariantDraft = {
      title: variant?.title ?? selectedVersion?.title ?? topicSubject,
      article_body: variant?.article_body ?? selectedVersion?.article_body ?? "",
      summary: variant?.summary ?? selectedVersion?.summary ?? ""
    };
    return normalizeVariantDraft(variantDrafts[channel] ?? fallbackDraft, {
      fallbackTitle: topicSubject
    });
  }

  return (
    <section className="panel planning-detail-page planning-detail-grid-12">
      <header className="planning-detail-intro">
        <h1>Planningsregel detail</h1>
        <p className="muted">
          Werk per doelmedium aan artikel, samenvatting en goedkeuring. Pas daarna kun je de regel akkoord zetten.
        </p>
      </header>

      <div className="planning-detail-top-grid">
        <section className="panel planning-notes-panel" aria-label="Opmerkingen">
          <h2>Opmerkingen</h2>
          <p className="muted">Bewaar apart opmerkingen voor generatie, tekstreview en afbeeldingsreview.</p>
          <textarea
            value={notesDraft}
            onChange={(event) => setNotesDraft(event.target.value)}
            rows={4}
            aria-label="Opmerkingen generatie"
            placeholder="Bijvoorbeeld gewenste toon, lokale context of aandachtspunten"
          />
          <div className="notes-feedback-grid">
            <label className="notes-feedback-field">
              Opmerkingen tekst
              <textarea
                value={textFeedbackDraft}
                onChange={(event) => setTextFeedbackDraft(event.target.value)}
                rows={3}
                aria-label="Opmerkingen tekst"
                placeholder="Optioneel: feedback voor tekstafwijzingen"
              />
            </label>
            <label className="notes-feedback-field">
              Opmerkingen afbeelding
              <textarea
                value={imageFeedbackDraft}
                onChange={(event) => setImageFeedbackDraft(event.target.value)}
                rows={3}
                aria-label="Opmerkingen afbeelding"
                placeholder="Optioneel: feedback voor afbeeldingafwijzingen"
              />
            </label>
          </div>
          <div className="detail-dates-grid">
            <div className="detail-date-row">
              <label>
                Generatiedatum
                <input
                  type="datetime-local"
                  value={generationAtDraft}
                  onChange={(event) => setGenerationAtDraft(event.target.value)}
                  aria-label="Generatiedatum"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  if (!generationAtDraft) {
                    setFeedback("Kies eerst een generatiedatum.");
                    return;
                  }
                  setFeedback(null);
                  updateGenerationDateMutation.mutate(new Date(generationAtDraft).toISOString());
                }}
                disabled={updateGenerationDateMutation.isPending}
              >
                Generatiedatum opslaan
              </button>
            </div>
            <div className="detail-date-row">
              <label>
                Publicatiedatum
                <input
                  type="datetime-local"
                  value={publicationAtDraft}
                  onChange={(event) => setPublicationAtDraft(event.target.value)}
                  aria-label="Publicatiedatum"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  if (!publicationAtDraft) {
                    setFeedback("Kies eerst een publicatiedatum.");
                    return;
                  }
                  setFeedback(null);
                  updatePublicationDateMutation.mutate(new Date(publicationAtDraft).toISOString());
                }}
                disabled={updatePublicationDateMutation.isPending}
              >
                Publicatiedatum opslaan
              </button>
            </div>
          </div>
          <div className="detail-actions section-actions">
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                updateNotesMutation.mutate(notesDraft);
              }}
              disabled={updateNotesMutation.isPending}
            >
              Generatie-opmerkingen opslaan
            </button>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                updatePartFeedbackMutation.mutate({
                  textFeedback: textFeedbackDraft,
                  imageFeedback: imageFeedbackDraft
                });
              }}
              disabled={updatePartFeedbackMutation.isPending}
            >
              Tekst/afbeelding opmerkingen opslaan
            </button>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                generateMutation.mutate();
              }}
              disabled={generateMutation.isPending || regenerateMutation.isPending}
            >
              Genereer content
            </button>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                regenerateMutation.mutate();
              }}
              disabled={generateMutation.isPending || regenerateMutation.isPending}
            >
              Artikelen opnieuw genereren
            </button>
          </div>
        </section>

        <section className="panel planning-progress-panel" aria-label="Planningvoortgang">
          <h2>Planningvoortgang</h2>
          <p className="muted">
            Huidige stap: <strong>{currentStep.label}</strong>
          </p>
          <ul className="planning-step-list">
            {planningSteps.map((step) => (
              <li key={step.key} className={step.isDone ? "step-done" : "step-pending"}>
                <span className="step-indicator" aria-hidden="true">
                  {step.isDone ? "x" : "-"}
                </span>
                <span className="step-label">{step.label}</span>
                <span className="step-meta">{step.metaLabel}</span>
                {step.detail && <span className="step-detail">{step.detail}</span>}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="panel planning-channel-workspace" aria-label="Kanaalredactie">
        <div className="planning-channel-header">
          <h2>Kanaalredactie</h2>
          <p className="muted">Werk per kanaal in de editor; alle drie media-previews staan altijd naast elkaar.</p>
        </div>

        <div className="planning-channel-tabs" role="tablist" aria-label="Doelmedia">
          {availableChannels.map((channel) => {
            const variant = variants.find((item) => item.channel === channel) ?? null;
            const isActive = selectedChannel === channel;
            return (
              <button
                type="button"
                key={channel}
                className={isActive ? "channel-tab active" : "channel-tab"}
                aria-selected={isActive}
                role="tab"
                onClick={() => setActiveChannel(channel)}
              >
                <span>{channelLabel(channel)}</span>
                <span className={`status-pill status-${variant?.approval_state ?? "pending"}`}>
                  {approvalStateLabel(variant?.approval_state ?? "pending")}
                </span>
              </button>
            );
          })}
        </div>

        <div className="channel-workspace-grid">
          <article className="channel-editor" aria-label={`Redactie ${channelLabel(selectedChannel)}`}>
            <h3>{channelLabel(selectedChannel)}</h3>
            <p className="muted channel-status-line">
              Status: <span className={`status-pill status-${selectedApprovalState}`}>{selectedApprovalLabel}</span>
            </p>
            {variantsQuery.isLoading && <p>Laden...</p>}
            {variantsQuery.isError && (
              <p className="error">
                Kanaalvariant kon niet worden geladen
                {variantsErrorMessage ? `: ${variantsErrorMessage}` : "."}
              </p>
            )}
            {!variantsQuery.isLoading && !variantsQuery.isError && (
              <>
                <label>
                  Titel
                  <input
                    value={selectedDraft.title}
                    onChange={(event) =>
                      setVariantDrafts((current) => ({
                        ...current,
                        [selectedChannel]: { ...selectedDraft, title: event.target.value }
                      }))
                    }
                    aria-label={`Titel ${channelLabel(selectedChannel)}`}
                    maxLength={EDITABLE_TITLE_MAX_LENGTH}
                  />
                </label>
                {selectedTitleTooLong && (
                  <p className="error">Titel mag maximaal {EDITABLE_TITLE_MAX_LENGTH} tekens bevatten.</p>
                )}
                <RichTextEditor
                  label={`Artikel ${channelLabel(selectedChannel)}`}
                  value={selectedDraft.article_body}
                  onChange={(value) =>
                    setVariantDrafts((current) => ({
                      ...current,
                      [selectedChannel]: { ...selectedDraft, article_body: value }
                    }))
                  }
                />
                <RichTextEditor
                  label={`Samenvatting ${channelLabel(selectedChannel)}`}
                  value={selectedDraft.summary}
                  onChange={(value) =>
                    setVariantDrafts((current) => ({
                      ...current,
                      [selectedChannel]: { ...selectedDraft, summary: value }
                    }))
                  }
                  compact
                />
                <div className="detail-actions section-actions">
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedTitleTooLong) {
                        setFeedback(`Titel mag maximaal ${EDITABLE_TITLE_MAX_LENGTH} tekens bevatten.`);
                        return;
                      }
                      setFeedback(null);
                      saveVariantMutation.mutate({
                        channel: selectedChannel,
                        payload: {
                          title: selectedDraft.title,
                          article_body: selectedDraft.article_body,
                          summary: selectedDraft.summary
                        }
                      });
                    }}
                    disabled={
                      saveVariantMutation.isPending ||
                      selectedDraft.title.trim().length < 3 ||
                      selectedTitleTooLong
                    }
                  >
                    Opslaan
                  </button>
                </div>
              </>
            )}
          </article>
        </div>

        <div className="all-previews-grid" aria-label="Alle kanaalpreviews">
          {previewChannels.map((channel) => {
            const channelEnabled = availableChannels.includes(channel);
            const variant = variants.find((item) => item.channel === channel) ?? null;
            const approvalState = variant?.approval_state ?? "pending";
            return (
              <ChannelPreview
                key={`all-preview-${channel}`}
                channel={channel}
                draft={getNormalizedDraftForChannel(channel)}
                imageId={variant?.generated_image_id ?? null}
                imagePath={variant?.generated_image_path ?? null}
                approvalState={approvalState}
                textApprovalState={variant?.text_approval_state ?? "pending"}
                imageApprovalState={variant?.image_approval_state ?? "pending"}
                onApprovePart={(part) => {
                  setFeedback(null);
                  approveVariantPartMutation.mutate({ channel, part });
                }}
                onRejectPart={(part) => {
                  setFeedback(null);
                  rejectVariantPartMutation.mutate({
                    channel,
                    part,
                    note: part === "text" ? textFeedbackDraft : imageFeedbackDraft
                  });
                }}
                actionsDisabled={
                  !channelEnabled || approveVariantPartMutation.isPending || rejectVariantPartMutation.isPending
                }
              />
            );
          })}
        </div>
      </section>

      {feedback && (
        <p
          role="status"
          className={
            feedback.includes("mislukt") ||
            feedback.includes("niet") ||
            feedback.includes("fout") ||
            feedback.includes("afgekeurd") ||
            feedback.includes("afgewezen")
              ? "error"
              : "success"
          }
        >
          {feedback}
        </p>
      )}

      <section className="review-panel" aria-label="Bronbestanden">
        <h2>Bronbestanden</h2>
        <p className="muted">
          Upload tekstbronnen of een audio-opname. Audio wordt automatisch op de achtergrond getranscribeerd.
        </p>
        <label className="source-upload-field">
          <input
            type="file"
            aria-label="Bronbestand uploaden"
            accept=".pdf,.docx,.xlsx,.txt,.md,.markdown,audio/webm,.webm"
            onChange={(event) => void handleSourceUpload(event.target.files?.[0] ?? null)}
            disabled={sourceUploadInProgress || uploadSourceMutation.isPending}
          />
          <span>Ondersteund: documenten en WebM/Opus-audio.</span>
        </label>
        {sourceFeedback && (
          <p
            role="status"
            className={
              sourceFeedback.toLowerCase().includes("mislukt") ||
              sourceFeedback.toLowerCase().includes("te groot") ||
              sourceFeedback.toLowerCase().includes("te lang") ||
              sourceFeedback.toLowerCase().includes("kon")
                ? "error"
                : "success"
            }
          >
            {sourceFeedback}
          </p>
        )}
        {documentsQuery.isLoading && <p>Bronbestanden worden geladen...</p>}
        {documentsQuery.isError && <p className="error">Bronbestanden konden niet worden geladen.</p>}
        {!documentsQuery.isLoading && !documentsQuery.isError && rootSourceDocuments.length === 0 && (
          <p>Nog geen bronbestanden gekoppeld.</p>
        )}
        {!documentsQuery.isLoading && !documentsQuery.isError && rootSourceDocuments.length > 0 && (
          <div className="source-document-list" role="list" aria-label="Bronbestanden overzicht">
            {rootSourceDocuments.map((document) => {
              const transcript = transcriptByParentId.get(document.id) ?? null;
              const isAudio = document.doc_type === "audio";
              const documentStatus = isAudio ? document.transcription_status : document.status;
              return (
                <article className="source-document-card" key={document.id} role="listitem">
                  <div className="source-document-header">
                    <div>
                      <strong>{document.filename}</strong>
                      <p className="muted source-document-meta">
                        {isAudio ? `Audio-opname · ${formatDurationLabel(document.duration_seconds)}` : document.doc_type}
                      </p>
                    </div>
                    <span className={`status-pill status-${documentStatus}`}>{sourceDocumentStatusLabel(document)}</span>
                  </div>
                  {isAudio && document.transcription_status === "failed" && (
                    <p className="error">
                      {document.transcription_error || "Transcriptie mislukt. Je kunt het opnieuw proberen."}
                    </p>
                  )}
                  {transcript && (
                    <details className="source-transcript-card" open>
                      <summary>Transcriptie uit audio (read-only)</summary>
                      <p className="muted">Deze tekstbron wordt automatisch gebruikt in zoekresultaten en generatie.</p>
                      <p className="source-transcript-text">{transcript.transcription_text || "Geen transcripttekst beschikbaar."}</p>
                    </details>
                  )}
                  {isAudio && document.transcription_status === "failed" && (
                    <div className="detail-actions section-actions">
                      <button
                        type="button"
                        onClick={() => retrySourceMutation.mutate(document.id)}
                        disabled={retrySourceMutation.isPending}
                      >
                        Transcriptie opnieuw proberen
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="review-panel" aria-label="Bronreview detail">
        <h2>Bronpassages</h2>
        {versionsQuery.isLoading && <p>Bronpassages worden geladen...</p>}
        {versionsQuery.isError && <p className="error">Bronpassages konden niet worden geladen.</p>}
        {!versionsQuery.isLoading && !versionsQuery.isError && sourceTrace.length === 0 && (
          <p>Geen bronpassages gekoppeld.</p>
        )}
        {sourceTraceDisplay.length > 0 && (
          <div className="source-trace-list" role="list" aria-label="Bronpassage accordion">
            {sourceTraceDisplay.map((hit) => (
              <details className="source-trace-item" key={`${hit.source_type}-${hit.chunk_id}`}>
                <summary className="source-trace-summary">
                  <span className="source-label">
                    {`Bron: ${hit.source_type === "database" ? "Database" : "Topic"} - ${
                      hit.document_name || "Onbekend document"
                    } - chunk ${hit.chunk_index || "?"}`}
                  </span>
                  <span className="source-score-badge">Score {hit.display_score}</span>
                </summary>
                <div className="source-trace-content">
                  <p>{hit.text}</p>
                </div>
              </details>
            ))}
          </div>
        )}
      </section>

      <div className="detail-actions section-actions detail-final-actions">
        <button
          type="button"
          onClick={() => {
            setFeedback(null);
            approveTopicMutation.mutate();
          }}
          disabled={!allApproved || approveTopicMutation.isPending}
        >
          Zet planningsregel op akkoord
        </button>
        <button type="button" onClick={() => navigate(WERVEL_PATHS.planning)}>Terug naar planning</button>
      </div>
    </section>
  );
}

function channelLabel(channel: string): string {
  if (channel === "website") {
    return "Website";
  }
  if (channel === "facebook") {
    return "Facebook";
  }
  if (channel === "newsletter") {
    return "Nieuwsbrief";
  }
  return channel;
}

function approvalStateLabel(state: ContentChannelVariant["approval_state"]): string {
  if (state === "approved") {
    return "Akkoord";
  }
  if (state === "rejected") {
    return "Afgewezen";
  }
  return "Concept";
}

function schedulerStatusTone(status: string): "approved" | "pending" | "rejected" {
  if (status === "published" || status === "updated" || status === "resolved") {
    return "approved";
  }
  if (status === "error" || status === "failed") {
    return "rejected";
  }
  return "pending";
}

function ChannelPreview({
  channel,
  draft,
  imageId,
  imagePath,
  approvalState,
  textApprovalState,
  imageApprovalState,
  onApprovePart,
  onRejectPart,
  actionsDisabled
}: {
  channel: ContentChannelVariant["channel"];
  draft: VariantDraft;
  imageId: string | null;
  imagePath: string | null;
  approvalState: ContentChannelVariant["approval_state"];
  textApprovalState: ContentChannelVariant["approval_state"];
  imageApprovalState: ContentChannelVariant["approval_state"];
  onApprovePart: (part: "text" | "image") => void;
  onRejectPart: (part: "text" | "image") => void;
  actionsDisabled: boolean;
}) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!imageId) {
      setImageUrl(null);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    getGeneratedImageBlob(imageId)
      .then((blob) => {
        if (cancelled) {
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setImageUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setImageUrl(null);
        }
      });
    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [imageId]);

  const approvalLabel = approvalStateLabel(approvalState);
  const textApprovalLabel = approvalStateLabel(textApprovalState);
  const imageApprovalLabel = approvalStateLabel(imageApprovalState);
  return (
    <aside className={`channel-preview preview-${channel}`} aria-label={`Preview ${channelLabel(channel)}`}>
      <h3>Preview {channelLabel(channel)}</h3>
      <p className="muted channel-status-line">
        Status: <span className={`status-pill status-${approvalState}`}>{approvalLabel}</span>
      </p>
      <article className="media-preview-card">
        <p className="media-preview-eyebrow">
          {channel === "facebook" ? "Facebook bericht" : channel === "newsletter" ? "Nieuwsbrief" : "Website artikel"}
        </p>
        <h4>{draft.title.trim() || "Zonder titel"}</h4>
        <section className="media-preview-section">
          <div className="media-preview-label-row">
            <p className="media-preview-label">Tekst</p>
            <span className={`status-pill status-${textApprovalState}`}>{textApprovalLabel}</span>
          </div>
          <div className="media-preview-html" dangerouslySetInnerHTML={{ __html: toPreviewHtml(draft.article_body) }} />
          <div className="detail-actions preview-part-actions">
            <button type="button" onClick={() => onApprovePart("text")} disabled={actionsDisabled}>
              Tekst akkoord
            </button>
            <button type="button" onClick={() => onRejectPart("text")} disabled={actionsDisabled}>
              Tekst afwijzen
            </button>
          </div>
        </section>
        <section className="media-preview-section">
          <p className="media-preview-label">Samenvatting</p>
          <div className="media-preview-html" dangerouslySetInnerHTML={{ __html: toPreviewHtml(draft.summary) }} />
        </section>
        <section className="media-preview-section">
          <div className="media-preview-label-row">
            <p className="media-preview-label">Afbeelding</p>
            <span className={`status-pill status-${imageApprovalState}`}>{imageApprovalLabel}</span>
          </div>
          {imageUrl ? (
            <img className="media-preview-image-render" src={imageUrl} alt={`Illustratie ${channelLabel(channel)}`} />
          ) : (
            <p className="media-preview-image">Geen afbeelding beschikbaar.</p>
          )}
          <div className="detail-actions preview-part-actions">
            <button type="button" onClick={() => onApprovePart("image")} disabled={actionsDisabled}>
              Afbeelding akkoord
            </button>
            <button type="button" onClick={() => onRejectPart("image")} disabled={actionsDisabled}>
              Afbeelding afwijzen
            </button>
          </div>
          {imagePath && <p className="media-preview-image">Bronpad: <code>{imagePath}</code></p>}
        </section>
      </article>
    </aside>
  );
}

function normalizeVariantDraft(draft: VariantDraft, options: { fallbackTitle: string }): VariantDraft {
  let normalizedTitle = draft.title.trim() || options.fallbackTitle;
  let normalizedArticleBody = draft.article_body;
  let normalizedSummary = draft.summary;

  const candidates = [draft.title, draft.article_body, draft.summary]
    .map((value) => extractStructuredContentFromRaw(value))
    .filter((value): value is Partial<VariantDraft> => value !== null);

  for (const candidate of candidates) {
    if (candidate.title && candidate.title.trim().length > 0) {
      normalizedTitle = candidate.title.trim();
    }
    if (candidate.article_body && candidate.article_body.trim().length > 0) {
      normalizedArticleBody = candidate.article_body;
    }
    if (candidate.summary && candidate.summary.trim().length > 0) {
      normalizedSummary = candidate.summary;
    }
  }

  return {
    title: normalizedTitle,
    article_body: normalizedArticleBody,
    summary: normalizedSummary
  };
}

function extractStructuredContentFromRaw(raw: string): Partial<VariantDraft> | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  let candidate = trimmed;
  const codeFence = candidate.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (codeFence?.[1]) {
    candidate = codeFence[1].trim();
  }
  if (candidate.toLowerCase().startsWith("json")) {
    candidate = candidate.slice(4).trim();
  }
  if (!(candidate.startsWith("{") && candidate.endsWith("}"))) {
    return null;
  }

  try {
    const parsed = JSON.parse(candidate) as {
      title?: unknown;
      article_body?: unknown;
      summary?: unknown;
    };
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    const next: Partial<VariantDraft> = {};
    if (typeof parsed.title === "string") {
      next.title = parsed.title;
    }
    if (typeof parsed.article_body === "string") {
      next.article_body = parsed.article_body;
    }
    if (typeof parsed.summary === "string") {
      next.summary = parsed.summary;
    }
    return Object.keys(next).length > 0 ? next : null;
  } catch {
    return null;
  }
}

function displayStatus(workflowState: string): "Nieuw" | "Gepland" | "Gereed" | "Akkoord" | "Gepubliceerd" {
  if (workflowState === "published") {
    return "Gepubliceerd";
  }
  if (workflowState === "approved") {
    return "Akkoord";
  }
  if (workflowState === "review") {
    return "Gereed";
  }
  if (workflowState === "planned" || workflowState === "scheduled") {
    return "Gepland";
  }
  return "Nieuw";
}

function statusHelp(workflowState: string): string {
  const status = displayStatus(workflowState);
  if (status === "Nieuw") {
    return "nog niet ingepland";
  }
  if (status === "Gepland") {
    return "onderwerp gekozen voor generatie op Geplande datum";
  }
  if (status === "Gereed") {
    return "artikel, samenvatting en illustratie zijn afgerond";
  }
  if (status === "Akkoord") {
    return "klaar voor publicatie";
  }
  return "bericht en samenvatting live gezet";
}

function getPlanningSteps(input: {
  workflowState: string;
  generationPlannedAt: string;
  publicationPlannedAt: string;
  hasGenerationPlan: boolean;
  hasPublicationPlan: boolean;
}): Array<{
  key: string;
  label: string;
  isDone: boolean;
  isCurrent: boolean;
  metaLabel: string;
  detail?: string;
}> {
  let currentIndex = 0;
  if (input.workflowState === "planned" || input.workflowState === "generating") {
    currentIndex = 1;
  } else if (input.workflowState === "review") {
    currentIndex = 2;
  } else if (input.workflowState === "approved") {
    currentIndex = 3;
  } else if (input.workflowState === "scheduled" || input.workflowState === "publishing") {
    currentIndex = 4;
  } else if (input.workflowState === "published") {
    currentIndex = 5;
  }

  const ordered = [
    { key: "nieuw", label: "Nieuw" },
    {
      key: "gepland",
      label: "Gepland",
      detail: `AI generatie gepland: ${input.generationPlannedAt}`
    },
    { key: "gereed", label: "Gereed" },
    { key: "akkoord", label: "Akkoord" },
    {
      key: "publicatie-gepland",
      label: "Publicatie gepland",
      detail: `Publicatie gepland: ${input.publicationPlannedAt}`
    },
    {
      key: "gepubliceerd",
      label: "Gepubliceerd",
      detail: `Geplande publicatiedatum: ${input.publicationPlannedAt}`
    }
  ];

  return ordered.map((step, index) => {
    const isDone = index <= currentIndex;
    let metaLabel = isDone ? "afgerond" : "moet nog gebeuren";
    if (!isDone && step.key === "gepland" && input.hasGenerationPlan) {
      metaLabel = "gepland";
    }
    if (!isDone && step.key === "publicatie-gepland" && input.hasPublicationPlan) {
      metaLabel = "gepland";
    }
    return {
      key: step.key,
      label: step.label,
      detail: step.detail,
      isDone,
      isCurrent: index === currentIndex,
      metaLabel
    };
  });
}

function extractSourceTrace(version: ContentVersion | null): SourceTraceHit[] {
  if (!version) {
    return [];
  }
  if (Array.isArray(version.source_trace) && version.source_trace.length > 0) {
    return version.source_trace;
  }
  try {
    const parsed = JSON.parse(version.source_trace_json) as Array<
      Partial<SourceTraceHit> & { score?: unknown; relevance_score?: unknown }
    >;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.map((item) => ({
      source: item.source ?? item.source_type ?? "topic",
      source_type: item.source_type ?? item.source ?? "topic",
      chunk_id: item.chunk_id ?? "",
      chunk_index: item.chunk_index ?? "",
      text: item.text ?? "",
      document_id: item.document_id ?? "",
      document_name: item.document_name ?? "",
      topic_id: item.topic_id ?? "",
      project_id: item.project_id ?? "",
      project_name: item.project_name ?? "",
      relevance_score: parseSourceTraceScoreValue(item.relevance_score ?? item.score ?? null)
    }));
  } catch {
    return [];
  }
}

function rankSourceTraceByScore(hits: SourceTraceHit[]): SourceTraceDisplayHit[] {
  const total = hits.length;
  return hits
    .map((hit, index) => ({
      ...hit,
      display_score: resolveSourceTraceScore(hit, index, total)
    }))
    .sort((left, right) => right.display_score - left.display_score);
}

function resolveSourceTraceScore(hit: SourceTraceHit, index: number, total: number): number {
  const parsed = parseSourceTraceScoreValue(hit.relevance_score ?? null);
  if (parsed !== null) {
    return parsed;
  }
  if (total <= 1) {
    return 100;
  }
  const fallback = 100 - Math.round((index / Math.max(1, total - 1)) * 40);
  return Math.max(0, Math.min(100, fallback));
}

function parseSourceTraceScoreValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value <= 1) {
      return Math.max(0, Math.min(100, Math.round(value * 100)));
    }
    return Math.max(0, Math.min(100, Math.round(value)));
  }
  if (typeof value === "string") {
    const normalized = value.trim().replace(",", ".");
    if (!normalized) {
      return null;
    }
    const numeric = Number(normalized);
    if (Number.isFinite(numeric)) {
      if (numeric <= 1) {
        return Math.max(0, Math.min(100, Math.round(numeric * 100)));
      }
      return Math.max(0, Math.min(100, Math.round(numeric)));
    }
  }
  return null;
}

function DatabasePage({ currentUser }: { currentUser: CurrentUser | undefined }) {
  const queryClient = useQueryClient();
  const [filterProjectId, setFilterProjectId] = useState("all");
  const [uploadProjectId, setUploadProjectId] = useState("");
  const [uploadFeedback, setUploadFeedback] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState<"delete" | "copy" | "move">("move");
  const [bulkTargetProjectId, setBulkTargetProjectId] = useState("");
  const [sortKey, setSortKey] = useState<"filename" | "project" | "uploader" | "created_at" | "size_bytes" | "status">("created_at");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  const projectsQuery = useQuery({
    queryKey: ["database-projects"],
    queryFn: listDatabaseProjects
  });

  useEffect(() => {
    if (uploadProjectId) {
      return;
    }
    const first = projectsQuery.data?.[0];
    if (first) {
      setUploadProjectId(first.id);
    }
  }, [projectsQuery.data, uploadProjectId]);

  useEffect(() => {
    if (bulkTargetProjectId) {
      return;
    }
    const first = projectsQuery.data?.[0];
    if (first) {
      setBulkTargetProjectId(first.id);
    }
  }, [projectsQuery.data, bulkTargetProjectId]);

  const documentsQuery = useQuery({
    queryKey: ["database-documents", filterProjectId],
    queryFn: () =>
      listDatabaseDocuments(
        filterProjectId && filterProjectId !== "all" ? filterProjectId : undefined
      )
  });

  const uploadMutation = useMutation({
    mutationFn: ({
      file,
      onProgress
    }: {
      file: File;
      onProgress: (progress: number) => void;
    }) => {
      if (!uploadProjectId) {
        throw new Error("Kies eerst een project");
      }
      return uploadDatabaseDocumentWithProgress(uploadProjectId, file, onProgress);
    }
  });

  const bulkActionMutation = useMutation({
    mutationFn: async () => {
      if (selectedDocumentIds.length === 0) {
        throw new Error("Selecteer eerst bestanden");
      }
      if (bulkAction === "delete") {
        if (currentUser?.is_admin !== true) {
          throw new Error("Alleen admins kunnen bulk verwijderen");
        }
        return bulkDeleteDatabaseDocuments(selectedDocumentIds);
      }
      if (!bulkTargetProjectId) {
        throw new Error("Kies een doelproject");
      }
      if (bulkAction === "move") {
        return bulkMoveDatabaseDocuments(selectedDocumentIds, bulkTargetProjectId);
      }
      return bulkCopyDatabaseDocuments(selectedDocumentIds, bulkTargetProjectId);
    },
    onSuccess: (result) => {
      setUploadFeedback(`Bulkactie uitgevoerd op ${result.affected} bestand(en).`);
      setSelectedDocumentIds([]);
      queryClient.invalidateQueries({ queryKey: ["database-documents"] });
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("Admin")) {
        setUploadFeedback("Alleen admins kunnen bestanden verwijderen.");
        return;
      }
      if (message.includes("doelproject") || message.includes("target_project_id")) {
        setUploadFeedback("Kies een doelproject voor deze bulkactie.");
        return;
      }
      setUploadFeedback("Bulkactie mislukt.");
    }
  });

  const allDocuments = documentsQuery.data ?? [];
  const sortedDocuments = [...allDocuments].sort((left, right) => {
    let comparison = 0;
    if (sortKey === "filename") {
      comparison = left.filename.localeCompare(right.filename);
    } else if (sortKey === "project") {
      comparison = left.project_name.localeCompare(right.project_name);
    } else if (sortKey === "uploader") {
      comparison = left.uploaded_by_username.localeCompare(right.uploaded_by_username);
    } else if (sortKey === "size_bytes") {
      comparison = left.size_bytes - right.size_bytes;
    } else if (sortKey === "status") {
      comparison = left.status.localeCompare(right.status);
    } else {
      comparison = new Date(left.created_at).getTime() - new Date(right.created_at).getTime();
    }
    return sortDirection === "asc" ? comparison : -comparison;
  });

  const allSelected =
    sortedDocuments.length > 0 && selectedDocumentIds.length === sortedDocuments.length;

  function toggleSort(nextKey: typeof sortKey) {
    if (sortKey === nextKey) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(nextKey);
    setSortDirection(nextKey === "created_at" ? "desc" : "asc");
  }

  function toggleDocumentSelection(documentId: string, checked: boolean) {
    setSelectedDocumentIds((current) => {
      if (checked) {
        return Array.from(new Set([...current, documentId]));
      }
      return current.filter((id) => id !== documentId);
    });
  }

  function toggleSelectAll(checked: boolean) {
    if (checked) {
      setSelectedDocumentIds(sortedDocuments.map((document) => document.id));
      return;
    }
    setSelectedDocumentIds([]);
  }

  function mapUploadError(error: unknown): string {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("File too large")) {
      return "Een of meer bestanden zijn te groot (maximaal 100 MB per bestand).";
    }
    if (message.includes("Unsupported")) {
      return "Een of meer bestandstypen worden niet ondersteund.";
    }
    if (message.includes("Project")) {
      return "Kies een geldig project voor upload.";
    }
    return "Uploaden mislukt. Probeer opnieuw.";
  }

  async function onFilesSelected(files: File[]) {
    if (files.length === 0) {
      return;
    }
    setUploadFeedback(`Uploaden van ${files.length} bestand(en)...`);
    setUploadProgress(0);

    let successCount = 0;
    let processedCount = 0;
    let firstError: string | null = null;

    for (const file of files) {
      try {
        await uploadMutation.mutateAsync({
          file,
          onProgress: (fileProgress) => {
            const overall = Math.round(((processedCount + fileProgress / 100) / files.length) * 100);
            setUploadProgress(overall);
          }
        });
        successCount += 1;
      } catch (error) {
        if (!firstError) {
          firstError = mapUploadError(error);
        }
      } finally {
        processedCount += 1;
        if (processedCount < files.length) {
          setUploadFeedback(
            `Uploaden van ${files.length} bestand(en)... (${processedCount}/${files.length})`
          );
        }
      }
    }

    if (successCount > 0) {
      queryClient.invalidateQueries({ queryKey: ["database-documents"] });
      setUploadProgress(100);
      if (firstError) {
        setUploadFeedback(`${successCount} bestand(en) geupload. ${firstError}`);
        setTimeout(() => setUploadProgress(null), 600);
        return;
      }
      setUploadFeedback(`${successCount} bestand(en) geupload naar de database.`);
      setTimeout(() => setUploadProgress(null), 600);
      return;
    }

    setUploadFeedback(firstError ?? "Uploaden mislukt. Probeer opnieuw.");
    setUploadProgress(null);
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setIsDragActive(false);
    const files = Array.from(event.dataTransfer.files ?? []);
    void onFilesSelected(files);
  }

  return (
    <section className="panel database-page">
      <h1>Database</h1>
      <div className="database-upload-controls">
        <label>
          Filter project
          <select
            aria-label="Filter project"
            value={filterProjectId}
            onChange={(event) => setFilterProjectId(event.target.value)}
          >
            <option value="all">Alle projecten</option>
            {(projectsQuery.data ?? []).map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Upload project
          <select
            aria-label="Upload project"
            value={uploadProjectId}
            onChange={(event) => setUploadProjectId(event.target.value)}
          >
            {(projectsQuery.data ?? []).map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label
        className={`database-dropzone ${isDragActive ? "drag-active" : ""}`}
        onDragEnter={(event) => {
          event.preventDefault();
          setIsDragActive(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragActive(true);
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          setIsDragActive(false);
        }}
        onDrop={onDrop}
      >
        <input
          type="file"
          aria-label="Database bestand uploaden"
          multiple
          onChange={(event) => void onFilesSelected(Array.from(event.target.files ?? []))}
          disabled={uploadMutation.isPending || !uploadProjectId}
        />
        <strong>Sleep bestanden hierheen of klik om te kiezen</strong>
        <span>Ondersteund: PDF, DOCX, XLSX, TXT, Markdown - max 100 MB per bestand</span>
      </label>

      {uploadProgress !== null && (
        <div className="upload-progress-wrap" aria-live="polite">
          <progress value={uploadProgress} max={100} aria-label="Upload voortgang" />
          <span>{uploadProgress}%</span>
        </div>
      )}

      {uploadFeedback && (
        <p
          role="status"
          className={uploadFeedback.includes("mislukt") || uploadFeedback.includes("niet") ? "error" : "success"}
        >
          {uploadFeedback}
        </p>
      )}

      {selectedDocumentIds.length > 0 && (
        <div className="database-bulk-controls">
          <select
            aria-label="Bulkactie"
            value={bulkAction}
            onChange={(event) => setBulkAction(event.target.value as "delete" | "copy" | "move")}
          >
            <option value="move">Verplaats</option>
            <option value="copy">Kopieer</option>
            <option value="delete">Verwijder</option>
          </select>
          {(bulkAction === "move" || bulkAction === "copy") && (
            <select
              aria-label="Doelproject"
              value={bulkTargetProjectId}
              onChange={(event) => setBulkTargetProjectId(event.target.value)}
            >
              {(projectsQuery.data ?? []).map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => {
              if (selectedDocumentIds.length === 0) {
                setUploadFeedback("Selecteer eerst een of meer bestanden.");
                return;
              }
              if (
                bulkAction === "delete" &&
                !window.confirm(
                  `Weet u het zeker? ${selectedDocumentIds.length} geselecteerde bestand(en) worden verwijderd.`
                )
              ) {
                return;
              }
              setUploadFeedback(null);
              bulkActionMutation.mutate();
            }}
            disabled={bulkActionMutation.isPending || selectedDocumentIds.length === 0}
          >
            Voer bulkactie uit
          </button>
        </div>
      )}

      <div className="table-wrap">
        <ResponsiveTable>
          <thead>
            <ResponsiveRow>
              <th>
                <input
                  type="checkbox"
                  aria-label="Selecteer alle bestanden"
                  checked={allSelected}
                  onChange={(event) => toggleSelectAll(event.target.checked)}
                />
              </th>
              <th aria-label="Type" />
              <th>
                <button type="button" className="table-sort" onClick={() => toggleSort("filename")}>Bestand</button>
              </th>
              <th>
                <button type="button" className="table-sort" onClick={() => toggleSort("project")}>Project</button>
              </th>
              <th>
                <button type="button" className="table-sort" onClick={() => toggleSort("uploader")}>Geupload door</button>
              </th>
              <th>
                <button type="button" className="table-sort" onClick={() => toggleSort("created_at")}>Geupload op</button>
              </th>
              <th>
                <button type="button" className="table-sort" onClick={() => toggleSort("size_bytes")}>Grootte</button>
              </th>
              <th>
                <button type="button" className="table-sort" onClick={() => toggleSort("status")}>Status</button>
              </th>
              <th>Acties</th>
            </ResponsiveRow>
          </thead>
          <tbody>
            {documentsQuery.isLoading && (
              <ResponsiveRow>
                <td colSpan={9}>Laden...</td>
              </ResponsiveRow>
            )}
            {documentsQuery.isError && (
              <ResponsiveRow>
                <td colSpan={9}>Bestandslijst kon niet geladen worden.</td>
              </ResponsiveRow>
            )}
            {!documentsQuery.isLoading && !documentsQuery.isError && sortedDocuments.length === 0 && (
              <ResponsiveRow>
                <td colSpan={9}>
                  {filterProjectId === "all"
                    ? "Nog geen bestanden gevonden."
                    : "Nog geen bestanden voor dit project."}
                </td>
              </ResponsiveRow>
            )}
            {sortedDocuments.map((document) => (
              <DatabaseDocumentRow
                key={document.id}
                document={document}
                isSelected={selectedDocumentIds.includes(document.id)}
                onSelect={(checked) => toggleDocumentSelection(document.id, checked)}
              />
            ))}
          </tbody>
        </ResponsiveTable>
      </div>

    </section>
  );
}

function DatabaseDocumentRow({
  document,
  isSelected,
  onSelect
}: {
  document: DatabaseDocument;
  isSelected: boolean;
  onSelect: (checked: boolean) => void;
}) {
  return (
    <ResponsiveRow>
      <td>
        <input
          type="checkbox"
          aria-label={`Selecteer bestand ${document.filename}`}
          checked={isSelected}
          onChange={(event) => onSelect(event.target.checked)}
        />
      </td>
      <td>
        <span
          className={`filetype-pill filetype-${document.doc_type.toLowerCase()}`}
          aria-label={`Bestandstype ${document.doc_type}`}
        >
          {fileTypeBadge(document.doc_type)}
        </span>
      </td>
      <td>{document.filename}</td>
      <td>{document.project_name}</td>
      <td>{document.uploaded_by_username}</td>
      <td>{formatAmsterdamDateTime(document.created_at)}</td>
      <td>{formatSize(document.size_bytes)}</td>
      <td>{document.status}</td>
      <td>-</td>
    </ResponsiveRow>
  );
}

function fileTypeBadge(docType: string): string {
  const normalized = docType.toLowerCase();
  if (normalized === "pdf") {
    return "PDF";
  }
  if (normalized === "docx") {
    return "DOCX";
  }
  if (normalized === "xlsx") {
    return "XLSX";
  }
  if (normalized === "markdown") {
    return "MD";
  }
  if (normalized === "txt") {
    return "TXT";
  }
  return normalized.toUpperCase();
}

function formatAmsterdamDateTime(value: string): string {
  const date = new Date(value);
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Amsterdam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
  const parts = formatter.formatToParts(date);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}`;
}

function formatRelativeAge(value: string, nowMs: number = Date.now()): string {
  const timestampMs = new Date(value).getTime();
  if (Number.isNaN(timestampMs)) {
    return "onbekend";
  }
  const ageSeconds = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (ageSeconds < 60) {
    return `${ageSeconds} sec geleden`;
  }
  const ageMinutes = Math.floor(ageSeconds / 60);
  if (ageMinutes < 60) {
    return `${ageMinutes} min geleden`;
  }
  const ageHours = Math.floor(ageMinutes / 60);
  return `${ageHours} uur geleden`;
}

function toDatetimeLocalInputValue(value: string | null): string {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const formatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Amsterdam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
  return formatter.format(date).replace(" ", "T");
}

function extractApiErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) {
    return "";
  }
  const raw = error.message?.trim();
  if (!raw) {
    return "";
  }
  try {
    const parsed = JSON.parse(raw) as { detail?: unknown };
    if (typeof parsed.detail === "string" && parsed.detail.trim().length > 0) {
      return parsed.detail.trim();
    }
  } catch {
    return raw;
  }
  return raw;
}

function formatSize(sizeBytes: number): string {
  if (sizeBytes < 1024) {
    return `${sizeBytes} B`;
  }
  const kb = sizeBytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`;
  }
  const mb = kb / 1024;
  if (mb < 1024) {
    return `${mb.toFixed(1)} MB`;
  }
  const gb = mb / 1024;
  return `${gb.toFixed(1)} GB`;
}

function AboutPage({
  about,
  isLoading,
  hasError
}: {
  about: AboutContent | undefined;
  isLoading: boolean;
  hasError: boolean;
}) {
  if (isLoading) {
    return (
      <section className="panel">
        <h1>About</h1>
        <p>Laden...</p>
      </section>
    );
  }

  if (hasError || !about) {
    return (
      <section className="panel">
        <h1>About</h1>
        <p>De About-informatie kon niet worden geladen. Ververs de pagina of probeer het later opnieuw.</p>
      </section>
    );
  }

  return (
    <section className="panel panel-grid about-grid">
      <article>
        <h1>About</h1>
        <p>{about.description}</p>
        <p className="muted">{about.disclaimer}</p>
        <p>
          <strong>Ontwikkeld door:</strong> {about.developed_by}
        </p>
      </article>
    </section>
  );
}

function ChangelogPage({
  about,
  isLoading,
  hasError
}: {
  about: AboutContent | undefined;
  isLoading: boolean;
  hasError: boolean;
}) {
  if (isLoading) {
    return (
      <section className="panel">
        <h1>Wijzigingen</h1>
        <p>Laden...</p>
      </section>
    );
  }

  if (hasError || !about) {
    return (
      <section className="panel">
        <h1>Wijzigingen</h1>
        <p>De wijzigingsgeschiedenis kon niet worden geladen. Ververs de pagina of probeer het later opnieuw.</p>
      </section>
    );
  }

  const sortedChangelog = sortChangelogNewestFirst(about.changelog);

  return (
    <section className="panel changelog-page">
      <header>
        <p className="eyebrow">WindWilly</p>
        <h1>Wijzigingen</h1>
        <p className="muted">Wat is er nieuw in WindWilly? De nieuwste versies staan bovenaan.</p>
      </header>

      <div className="changelog-list">
        {sortedChangelog.map((entry) => (
          <section className="changelog-item" key={`${entry.version}-${entry.date}`}>
            <h2>
              Versie {entry.version} - {entry.title}
            </h2>
            <p className="muted"><time dateTime={entry.date}>{formatChangelogDate(entry.date)}</time></p>
            <ul>
              {entry.highlights.map((highlight) => (
                <li key={highlight}>{highlight}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </section>
  );
}

function formatChangelogDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("nl-NL", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC"
  }).format(date);
}

function sortChangelogNewestFirst(entries: ChangelogEntry[]): ChangelogEntry[] {
  return [...entries].sort((left, right) => {
    const leftParts = left.version.split(".").map(Number);
    const rightParts = right.version.split(".").map(Number);
    for (let index = 0; index < 3; index += 1) {
      const difference = rightParts[index] - leftParts[index];
      if (difference) return difference;
    }
    const leftTime = new Date(left.date).getTime();
    const rightTime = new Date(right.date).getTime();
    const dateCompare = (Number.isNaN(rightTime) ? 0 : rightTime) - (Number.isNaN(leftTime) ? 0 : leftTime);
    if (dateCompare !== 0) {
      return dateCompare;
    }
    return 0;
  });
}

function AdminSchedulerPage({ currentUser }: { currentUser: CurrentUser | undefined }) {
  const schedulerQuery = useQuery({
    queryKey: ["scheduler-overview"],
    queryFn: getSchedulerOverview,
    enabled: currentUser?.is_admin === true,
    refetchInterval: 30000
  });

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  if (!currentUser?.is_admin) {
    return (
      <section className="panel">
        <h1>Scheduler</h1>
        <p>Je hebt geen toegang tot deze pagina.</p>
      </section>
    );
  }

  if (schedulerQuery.isLoading) {
    return (
      <section className="panel">
        <h1>Scheduler</h1>
        <p>Laden...</p>
      </section>
    );
  }

  if (schedulerQuery.isError || !schedulerQuery.data) {
    return (
      <section className="panel">
        <h1>Scheduler</h1>
        <p>Scheduler-overzicht kon niet worden geladen.</p>
      </section>
    );
  }

  const data: SchedulerOverview = schedulerQuery.data;
  const refreshAgeLabel = formatRelativeAge(data.generated_at, nowMs);

  return (
    <section className="panel scheduler-page">
      <h1>Scheduler</h1>
      <p className="muted">
        Laatste update: {formatAmsterdamDateTime(data.generated_at)} ({refreshAgeLabel})
      </p>
      <p className="muted">Ververs automatisch elke 30 sec.</p>

      <section className="scheduler-grid">
        <article className="panel">
          <h2>Recent gedraaid</h2>
          {data.recent_runs.length === 0 ? (
            <p className="muted">Nog geen scheduler-runs gevonden.</p>
          ) : (
            <div className="table-wrap">
              <ResponsiveTable>
                <thead>
                  <ResponsiveRow>
                    <th>Taak</th>
                    <th>Status</th>
                    <th>Gepland voor</th>
                    <th>Laatst bijgewerkt</th>
                  </ResponsiveRow>
                </thead>
                <tbody>
                  {data.recent_runs.map((run) => (
                    <ResponsiveRow key={run.schedule_id}>
                      <td>{run.topic_subject}</td>
                      <td>
                        <span className={`status-pill status-${schedulerStatusTone(run.status)}`}>
                          {run.status}
                        </span>
                      </td>
                      <td>{formatAmsterdamDateTime(run.scheduled_for)}</td>
                      <td>{formatAmsterdamDateTime(run.updated_at)}</td>
                    </ResponsiveRow>
                  ))}
                </tbody>
              </ResponsiveTable>
            </div>
          )}
        </article>

        <article className="panel">
          <h2>Komende planning</h2>
          {data.upcoming_runs.length === 0 ? (
            <p className="muted">Er staan geen taken gepland.</p>
          ) : (
            <div className="table-wrap">
              <ResponsiveTable>
                <thead>
                  <ResponsiveRow>
                    <th>Taak</th>
                    <th>Status</th>
                    <th>Volgende run</th>
                  </ResponsiveRow>
                </thead>
                <tbody>
                  {data.upcoming_runs.map((run) => (
                    <ResponsiveRow key={run.schedule_id}>
                      <td>{run.topic_subject}</td>
                      <td>
                        <span className={`status-pill status-${schedulerStatusTone(run.status)}`}>
                          {run.status}
                        </span>
                      </td>
                      <td>{formatAmsterdamDateTime(run.scheduled_for)}</td>
                    </ResponsiveRow>
                  ))}
                </tbody>
              </ResponsiveTable>
            </div>
          )}
        </article>
      </section>

      <article className="panel">
        <h2>Retry-queue</h2>
        {data.retry_jobs.length === 0 ? (
          <p className="muted">Geen retrytaken in de queue.</p>
        ) : (
          <div className="table-wrap">
            <ResponsiveTable>
              <thead>
                <ResponsiveRow>
                  <th>Taak</th>
                  <th>Flow</th>
                  <th>Status</th>
                  <th>Poging</th>
                  <th>Volgende run</th>
                  <th>Laatste fout</th>
                </ResponsiveRow>
              </thead>
              <tbody>
                {data.retry_jobs.map((job) => (
                  <ResponsiveRow key={job.id}>
                    <td>{job.topic_subject}</td>
                    <td>{job.flow_name}</td>
                    <td>
                      <span className={`status-pill status-${schedulerStatusTone(job.status)}`}>
                        {job.status}
                      </span>
                    </td>
                    <td>
                      {job.attempt}/{job.max_attempts}
                    </td>
                    <td>{formatAmsterdamDateTime(job.next_run_at)}</td>
                    <td>{job.error_message || "-"}</td>
                  </ResponsiveRow>
                ))}
              </tbody>
            </ResponsiveTable>
          </div>
        )}
      </article>
    </section>
  );
}

function LogPage() {
  const [eventTypeDraft, setEventTypeDraft] = useState("");
  const [statusDraft, setStatusDraft] = useState<"" | "success" | "error">("");
  const [topicDraft, setTopicDraft] = useState("");
  const [periodDraft, setPeriodDraft] = useState<"24h" | "7d" | "30d" | "all">("7d");
  const [filters, setFilters] = useState<{
    eventType: string;
    status: "" | "success" | "error";
    topic: string;
    period: "24h" | "7d" | "30d" | "all";
  }>({ eventType: "", status: "", topic: "", period: "7d" });

  const activityQuery = useQuery({
    queryKey: ["activity-feed", "log", filters.eventType, filters.topic, filters.period],
    queryFn: () =>
      listActivityFeed({
        event_type: filters.eventType || undefined,
        topic: filters.topic || undefined,
        period: filters.period,
        limit: 120
      }),
    refetchInterval: 30000
  });

  const notificationQuery = useQuery({
    queryKey: ["notification-feed", "log", filters.eventType, filters.status, filters.topic, filters.period],
    queryFn: () =>
      listNotificationFeed({
        event_type: filters.eventType || undefined,
        status: filters.status || undefined,
        topic: filters.topic || undefined,
        period: filters.period,
        limit: 120
      }),
    refetchInterval: 30000
  });

  const knownEventTypes = useMemo(() => {
    const seen = new Set(LOG_EVENT_TYPE_OPTIONS.map((option) => option.value));
    const dynamic = (activityQuery.data ?? [])
      .map((item) => item.event_type)
      .filter((value) => {
        if (seen.has(value)) {
          return false;
        }
        seen.add(value);
        return true;
      })
      .sort((left, right) => left.localeCompare(right));

    return [
      ...LOG_EVENT_TYPE_OPTIONS,
      ...dynamic.map((value) => ({ value, label: activityEventLabel(value) }))
    ];
  }, [activityQuery.data]);

  return (
    <section className="panel log-page">
      <h1>Log</h1>
      <p className="muted">
        Bekijk recente systeemacties en filter op onderwerp, actietype en periode.
      </p>

      <form
        className="log-filter-form"
        onSubmit={(event) => {
          event.preventDefault();
          setFilters({
            eventType: eventTypeDraft,
            status: statusDraft,
            topic: topicDraft.trim(),
            period: periodDraft
          });
        }}
      >
        <label>
          Actie
          <select value={eventTypeDraft} onChange={(event) => setEventTypeDraft(event.target.value)}>
            {knownEventTypes.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select
            value={statusDraft}
            onChange={(event) => setStatusDraft(event.target.value as "" | "success" | "error")}
          >
            <option value="">Alle statussen</option>
            <option value="success">Succes</option>
            <option value="error">Fout</option>
          </select>
        </label>
        <label>
          Onderwerp
          <input
            value={topicDraft}
            onChange={(event) => setTopicDraft(event.target.value)}
            placeholder="Zoek op onderwerp"
          />
        </label>
        <label>
          Periode
          <select
            value={periodDraft}
            onChange={(event) => setPeriodDraft(event.target.value as "24h" | "7d" | "30d" | "all")}
          >
            <option value="24h">Afgelopen 24 uur</option>
            <option value="7d">Afgelopen 7 dagen</option>
            <option value="30d">Afgelopen 30 dagen</option>
            <option value="all">Alles</option>
          </select>
        </label>
        <div className="log-filter-actions">
          <button type="submit">Filter toepassen</button>
          <button
            type="button"
            onClick={() => {
              setEventTypeDraft("");
              setStatusDraft("");
              setTopicDraft("");
              setPeriodDraft("7d");
              setFilters({ eventType: "", status: "", topic: "", period: "7d" });
            }}
          >
            Reset
          </button>
        </div>
      </form>

      {activityQuery.isLoading && <p className="muted">Logregels laden...</p>}
      {activityQuery.isError && <p className="error">Logregels konden niet worden geladen.</p>}

      <h2>Notificatiemeldingen</h2>
      <p className="muted">Meldingen die naar n8n worden gepusht (succes/fout).</p>
      {notificationQuery.isLoading && <p className="muted">Meldingen laden...</p>}
      {notificationQuery.isError && <p className="error">Meldingen konden niet worden geladen.</p>}

      {!notificationQuery.isLoading && !notificationQuery.isError && (notificationQuery.data ?? []).length === 0 && (
        <p className="muted">Geen meldingen gevonden voor deze filters.</p>
      )}

      {!notificationQuery.isLoading && !notificationQuery.isError && (notificationQuery.data ?? []).length > 0 && (
        <div className="table-wrap">
          <ResponsiveTable>
            <thead>
              <ResponsiveRow>
                <th>Tijd</th>
                <th>Status</th>
                <th>Event</th>
                <th>Onderwerp</th>
                <th>Melding</th>
                <th>Delivery</th>
              </ResponsiveRow>
            </thead>
            <tbody>
              {(notificationQuery.data ?? []).map((item) => (
                <ResponsiveRow key={item.id}>
                  <td>{formatAmsterdamDateTime(item.created_at)}</td>
                  <td>
                    <span className={`notification-pill notification-${item.status}`}>
                      {item.status === "success" ? "Succes" : "Fout"}
                    </span>
                  </td>
                  <td>{notificationEventLabel(item.event_type)}</td>
                  <td title={item.topic_subject ?? undefined}>{item.topic_subject || "-"}</td>
                  <td>{item.message}</td>
                  <td>{item.delivered_at ? "Afgeleverd" : `Nog niet (${item.delivery_attempts} pogingen)`}</td>
                </ResponsiveRow>
              ))}
            </tbody>
          </ResponsiveTable>
        </div>
      )}

      {!activityQuery.isLoading && !activityQuery.isError && (activityQuery.data ?? []).length === 0 && (
        <p className="muted">Geen logregels gevonden voor deze filters.</p>
      )}

      {!activityQuery.isLoading && !activityQuery.isError && (activityQuery.data ?? []).length > 0 && (
        <div className="table-wrap">
          <ResponsiveTable>
            <thead>
              <ResponsiveRow>
                <th>Tijd</th>
                <th>Gebruiker</th>
                <th>Actie</th>
                <th>Onderwerp</th>
                <th>Details</th>
              </ResponsiveRow>
            </thead>
            <tbody>
              {(activityQuery.data ?? []).map((item) => (
                <ResponsiveRow key={item.id}>
                  <td>{formatAmsterdamDateTime(item.created_at)}</td>
                  <td>{item.actor_username}</td>
                  <td>{activityEventLabel(item.event_type)}</td>
                  <td title={item.topic_subject ?? undefined}>{item.topic_subject || "-"}</td>
                  <td>{activityDetailsLabel(item.details_json)}</td>
                </ResponsiveRow>
              ))}
            </tbody>
          </ResponsiveTable>
        </div>
      )}
    </section>
  );
}

const LOG_EVENT_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "Alle acties" },
  { value: "topic.created", label: "Onderwerp aangemaakt" },
  { value: "topic.updated", label: "Onderwerp bijgewerkt" },
  { value: "content.generated", label: "Content gegenereerd" },
  { value: "content.regenerated", label: "Content opnieuw gegenereerd" },
  { value: "content.approved", label: "Onderwerp op akkoord" },
  { value: "content.scheduled", label: "Publicatie ingepland" },
  { value: "content.variant.updated", label: "Kanaalvariant bijgewerkt" },
  { value: "content.variant.approved", label: "Kanaalvariant goedgekeurd" },
  { value: "content.variant.rejected", label: "Kanaalvariant afgekeurd" },
  { value: "database.document.uploaded", label: "Databasebestand geupload" }
];

function notificationEventLabel(eventType: string): string {
  const mapping: Record<string, string> = {
    "content.publication": "Publicatie",
    "content.generation": "Generatie"
  };
  if (mapping[eventType]) {
    return mapping[eventType];
  }
  return eventType.replaceAll(".", " / ");
}

function activityEventLabel(eventType: string): string {
  const mapping: Record<string, string> = {
    "topic.created": "Onderwerp aangemaakt",
    "topic.updated": "Onderwerp bijgewerkt",
    "topic.deleted": "Onderwerp verwijderd",
    "topic.document.uploaded": "Topicbron geupload",
    "content.generated": "Content gegenereerd",
    "content.regenerated": "Content opnieuw gegenereerd",
    "content.manual_edited": "Content handmatig bijgewerkt",
    "content.approved": "Onderwerp op akkoord",
    "content.rejected": "Onderwerp afgekeurd",
    "content.scheduled": "Publicatie ingepland",
    "content.variant.updated": "Kanaalvariant bijgewerkt",
    "content.variant.approved": "Kanaalvariant goedgekeurd",
    "content.variant.rejected": "Kanaalvariant afgekeurd",
    "database.document.uploaded": "Databasebestand geupload",
    "database.document.deleted": "Databasebestand verwijderd",
    "database.document.bulk_deleted": "Databasebestanden bulk verwijderd",
    "database.document.bulk_moved": "Databasebestanden verplaatst",
    "database.document.bulk_copied": "Databasebestanden gekopieerd",
    "retry.requeued": "Retryjob opnieuw in wachtrij"
  };
  if (mapping[eventType]) {
    return mapping[eventType];
  }
  return eventType.replaceAll(".", " / ");
}

function activityDetailsLabel(detailsJson: string): string {
  const trimmed = detailsJson.trim();
  if (!trimmed || trimmed === "{}") {
    return "-";
  }
  try {
    const parsed = JSON.parse(trimmed) as { channels?: unknown; channel?: unknown };
    if (Array.isArray(parsed.channels) && parsed.channels.length > 0) {
      return `Kanalen: ${parsed.channels.join(", ")}`;
    }
    if (typeof parsed.channel === "string" && parsed.channel.trim()) {
      return `Kanaal: ${parsed.channel.trim()}`;
    }
  } catch {
    return trimmed;
  }
  return "-";
}

function BoardRightsAdminTab() {
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [archivingProjectId, setArchivingProjectId] = useState<string | null>(null);
  const rightsQuery = useQuery({ queryKey: ["board-rights"], queryFn: listBoardRights });
  const boardRightsData = rightsQuery.data;
  const users = boardRightsData?.users ?? [];
  const projects = boardRightsData?.projects ?? [];
  const editableUsers = useMemo(() => users.filter((user) => !user.is_admin && user.is_active), [users]);
  const inactiveUsers = useMemo(() => users.filter((user) => !user.is_admin && !user.is_active), [users]);
  const adminUsers = useMemo(() => users.filter((user) => user.is_admin), [users]);
  const editableUserIds = useMemo(() => new Set(editableUsers.map((user) => user.id)), [editableUsers]);

  useEffect(() => {
    if (!boardRightsData) return;
    setDrafts((current) => {
      const next: Record<string, string[]> = {};
      for (const project of boardRightsData.projects) {
        const baseDraft = current[project.id] ?? project.invited_user_ids;
        next[project.id] = baseDraft.filter((userId) => editableUserIds.has(userId));
      }
      return next;
    });
  }, [boardRightsData, editableUserIds]);

  const archiveMutation = useMutation({
    mutationFn: archiveBoardProject,
    onSuccess: async () => {
      setFeedback("Vergaderbord verwijderd.");
      setArchivingProjectId(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["board-rights"] }),
        queryClient.invalidateQueries({ queryKey: ["board-projects"] })
      ]);
    },
    onError: () => {
      setArchivingProjectId(null);
      setFeedback("Vergaderbord verwijderen is mislukt.");
    }
  });

  const dirtyProjects = useMemo(
    () =>
      projects.filter((project) => {
        const currentDraft = drafts[project.id] ?? [];
        const currentSaved = project.invited_user_ids.filter((userId) => editableUserIds.has(userId));
        return !sameBoardRightsAssignments(currentDraft, currentSaved);
      }),
    [drafts, editableUserIds, projects]
  );

  const dirtyChangeCount = useMemo(
    () =>
      dirtyProjects.reduce((count, project) => {
        const currentDraft = drafts[project.id] ?? [];
        const currentSaved = project.invited_user_ids.filter((userId) => editableUserIds.has(userId));
        return count + boardRightsChangedCellCount(currentDraft, currentSaved);
      }, 0),
    [dirtyProjects, drafts, editableUserIds]
  );

  const dirtySummary =
    dirtyProjects.length === 0
      ? "Geen onopgeslagen wijzigingen."
      : `${dirtyProjects.length} ${dirtyProjects.length === 1 ? "bord" : "borden"} gewijzigd · ${dirtyChangeCount} ${dirtyChangeCount === 1 ? "checkbox" : "checkboxen"} aangepast`;
  const matrixLocked = savingAll;

  const toggleUser = (projectId: string, userId: string) => {
    if (matrixLocked || !editableUserIds.has(userId)) {
      return;
    }
    setFeedback(null);
    setDrafts((current) => {
      const selected = new Set(current[projectId] ?? []);
      if (selected.has(userId)) selected.delete(userId);
      else selected.add(userId);
      return { ...current, [projectId]: Array.from(selected) };
    });
  };

  const saveRights = async () => {
    if (!dirtyProjects.length || savingAll) {
      return;
    }

    setFeedback(null);
    setSavingAll(true);
    const payloads = dirtyProjects.map((project) => ({
      projectId: project.id,
      invited_user_ids: (drafts[project.id] ?? []).filter((userId) => editableUserIds.has(userId))
    }));

    try {
      const results = await Promise.allSettled(
        payloads.map((payload) => updateBoardRights(payload.projectId, { invited_user_ids: payload.invited_user_ids }))
      );
      const succeededProjectIds = payloads.filter((_, index) => results[index].status === "fulfilled").map((payload) => payload.projectId);
      if (succeededProjectIds.length > 0) {
        setDrafts((current) => {
          const next = { ...current };
          for (const projectId of succeededProjectIds) {
            delete next[projectId];
          }
          return next;
        });
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["board-rights"] }),
        queryClient.invalidateQueries({ queryKey: ["board-projects"] })
      ]);
      setFeedback(results.every((result) => result.status === "fulfilled") ? "Bordrechten opgeslagen." : "Bordrechten opslaan is mislukt.");
    } finally {
      setSavingAll(false);
    }
  };

  const deleteProject = (projectId: string, name: string) => {
    if (!window.confirm(`Vergaderbord '${name}' verwijderen? Het bord wordt gearchiveerd en kan later handmatig hersteld worden.`)) {
      return;
    }
    setFeedback(null);
    setArchivingProjectId(projectId);
    archiveMutation.mutate(projectId);
  };

  if (rightsQuery.isLoading) return <p className="muted">Bordrechten laden…</p>;
  if (rightsQuery.isError) return <p className="error">Bordrechten konden niet worden geladen.</p>;

  return (
    <section className="admin-board-rights">
      <div className="admin-board-rights-header">
        <div>
          <h2>Bordrechten</h2>
          <p className="muted">
            Selecteer per actieve niet-admin gebruiker welke vergaderborden toegankelijk zijn. Admins en inactieve
            niet-admins staan read-only in de matrix.
          </p>
        </div>
        <div className="admin-board-rights-count muted">
          <p>{editableUsers.length} actieve niet-admin gebruikers</p>
          {inactiveUsers.length > 0 && <p>{inactiveUsers.length} inactieve gebruikers read-only</p>}
          <p>{projects.length} borden</p>
          <p>{adminUsers.length} admins read-only zichtbaar</p>
        </div>
      </div>

      <div className="admin-board-rights-summary">
        <button type="button" className="button-primary" onClick={saveRights} disabled={!dirtyProjects.length || matrixLocked}>
          {savingAll ? "Opslaan..." : "Rechten opslaan"}
        </button>
        <p className="admin-board-rights-dirty muted" role="status" aria-live="polite" aria-atomic="true">
          {dirtySummary}
        </p>
        {savingAll && (
          <p className="admin-board-rights-saving muted" role="status" aria-live="polite" aria-atomic="true">
            Wijzigingen worden opgeslagen; de matrix is tijdelijk vergrendeld.
          </p>
        )}
      </div>

      {feedback && (
        <p role="status" aria-live="polite" aria-atomic="true" className={feedback.includes("mislukt") ? "error" : "success"}>
          {feedback}
        </p>
      )}

      {!projects.length && (
        <div className="admin-board-rights-empty">
          <p>Er zijn nog geen vergaderborden.</p>
          <NavLink to={WERVEL_PATHS.adminVergaderborden}>Nieuw vergaderbord aanmaken</NavLink>
        </div>
      )}

      {projects.length > 0 && (
        <div className="admin-board-rights-matrix-shell" role="region" aria-label="Bordrechten matrix" aria-busy={matrixLocked}>
          <ResponsiveTable className="admin-board-rights-matrix">
            <thead>
              <ResponsiveRow>
                <th scope="col" className="admin-board-rights-sticky-col admin-board-rights-sticky-corner">
                  Gebruiker
                </th>
                {projects.map((project) => (
                  <th key={project.id} scope="col">
                    <span>{project.name}</span>
                    {project.description && <span className="admin-board-rights-column-description">{project.description}</span>}
                  </th>
                ))}
              </ResponsiveRow>
            </thead>
            <tbody>
              {users.length > 0 ? (
                users.map((user) => {
                  const userLabel = displayNameForBoardRightsUser(user);
                  const isEditableUser = !user.is_admin && user.is_active;
                  return (
                    <ResponsiveRow key={user.id} className={user.is_admin ? "admin-board-rights-admin-row" : undefined}>
                      <th scope="row" className="admin-board-rights-sticky-col">
                        <div className="admin-board-rights-user-row">
                          <span>{userLabel}</span>
                          <div className="admin-board-rights-user-meta">
                            {user.is_admin ? (
                              <span className="admin-board-rights-user-badge">Admin</span>
                            ) : (
                              !user.is_active && <span className="admin-board-rights-user-state muted">Inactief</span>
                            )}
                          </div>
                        </div>
                      </th>
                      {projects.map((project) => {
                        const currentDraft = drafts[project.id] ?? [];
                        const checked = user.is_admin
                          ? true
                          : isEditableUser
                            ? currentDraft.includes(user.id)
                            : project.invited_user_ids.includes(user.id);
                        const inputId = `board-rights-${project.id}-${user.id}`;
                        return (
                          <td key={`${project.id}-${user.id}`}>
                            <label className="admin-board-rights-cell" htmlFor={inputId}>
                              <input
                                id={inputId}
                                type="checkbox"
                                checked={checked}
                                disabled={matrixLocked || !isEditableUser}
                                aria-label={boardRightsCellLabel(user, project, checked)}
                                onChange={isEditableUser ? () => toggleUser(project.id, user.id) : undefined}
                              />
                              <span className="sr-only">{boardRightsCellLabel(user, project, checked)}</span>
                            </label>
                          </td>
                        );
                      })}
                    </ResponsiveRow>
                  );
                })
              ) : (
                <ResponsiveRow>
                  <td colSpan={projects.length + 1} className="admin-board-rights-empty-cell">
                    Er zijn nog geen gebruikers om toegang toe te wijzen.
                  </td>
                </ResponsiveRow>
              )}
            </tbody>
          </ResponsiveTable>
        </div>
      )}

      {projects.length > 0 && (
        <div className="admin-board-rights-boards">
          <div className="admin-board-rights-boards-header">
            <div>
              <h3>Vergaderborden beheren</h3>
              <p className="muted">Borden aanmaken en archiveren blijft hier beschikbaar.</p>
            </div>
            <NavLink to={WERVEL_PATHS.adminVergaderborden} className="main-inline-link">Nieuw vergaderbord aanmaken</NavLink>
          </div>
          <div className="admin-board-rights-boards-list">
            {projects.map((project) => {
              const isArchiving = archivingProjectId === project.id && archiveMutation.isPending;
              const status = boardRightsStatusLabel(project);
              const currentDraft = drafts[project.id] ?? [];
              const currentSaved = project.invited_user_ids.filter((userId) => editableUserIds.has(userId));
              const isDirty = !sameBoardRightsAssignments(currentDraft, currentSaved);
              return (
                <article className={`admin-board-rights-card tone-${status.tone}`} key={project.id} aria-busy={isArchiving}>
                  <div className="admin-board-rights-card-header">
                    <div className="admin-board-rights-card-title">
                      <h4>{project.name}</h4>
                      {project.description && <p className="muted">{project.description}</p>}
                    </div>
                    <span className={`admin-board-rights-status tone-${status.tone}`}>{status.label}</span>
                  </div>
                  <dl className="admin-board-rights-facts" aria-label={`Samenvatting van ${project.name}`}>
                    <div>
                      <dt>Laatste activiteit</dt>
                      <dd>{status.activity}</dd>
                    </div>
                    <div>
                      <dt>Toegang</dt>
                      <dd>{boardRightsAccessLabel(project)}</dd>
                    </div>
                    <div>
                      <dt>Kaarten</dt>
                      <dd>{project.card_count}</dd>
                    </div>
                  </dl>
                  <div className="admin-board-rights-card-footer">
                    <p className={`admin-board-rights-helper${isDirty ? " is-dirty" : ""}`}>
                      {isDirty ? "Niet opgeslagen" : "Rechten opgeslagen"}
                    </p>
                    <button
                      type="button"
                      className="button-danger admin-board-rights-delete"
                      onClick={() => deleteProject(project.id, project.name)}
                      disabled={isArchiving}
                    >
                      {isArchiving ? "Verwijderen..." : "Verwijder bord"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

function AdminQueryStatus({
  resource,
  isLoading,
  isError,
  onRetry
}: {
  resource: string;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  if (isLoading) {
    return <p className="muted">{resource} laden...</p>;
  }

  if (isError) {
    return (
      <div className="error" role="alert">
        <p>{resource} konden niet worden geladen.</p>
        <button type="button" className="button-neutral" onClick={onRetry} aria-label={`${resource} opnieuw laden`}>
          Opnieuw laden
        </button>
      </div>
    );
  }

  return null;
}

function normalizeModelOptionList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return Array.from(
    new Set(value.filter((option): option is string => typeof option === "string" && option.length > 0))
  );
}

function normalizeGenAIModelOptions(value: unknown): GenAIModelOptions {
  const options = value && typeof value === "object"
    ? value as Partial<Record<keyof GenAIModelOptions, unknown>>
    : {};

  return {
    text_models: normalizeModelOptionList(options.text_models),
    image_models: normalizeModelOptionList(options.image_models),
    transcription_models: normalizeModelOptionList(options.transcription_models)
  };
}

function getHttpErrorStatus(error: unknown): number | null {
  if (!error || typeof error !== "object" || !("status" in error)) {
    return null;
  }

  return typeof error.status === "number" ? error.status : null;
}

function AdminPage({ currentUser }: { currentUser: CurrentUser | undefined }) {
  type AdminTab = "users" | "boardRights" | "projects" | "themes" | "ai" | "scheduler" | "workHoursHistory" | "workHoursAudit" | "activity";

  const queryClient = useQueryClient();
  const [activeAdminTab, setActiveAdminTab] = useState<AdminTab>("users");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [passwordEditorUserId, setPasswordEditorUserId] = useState<string | null>(null);
  const [profileEditorUser, setProfileEditorUser] = useState<AdminUser | null>(null);
  const [profileDraft, setProfileDraft] = useState({ fullName: "", email: "" });
  const [profileAvatarFile, setProfileAvatarFile] = useState<File | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [isCreateUserOpen, setIsCreateUserOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectVisibility, setNewProjectVisibility] = useState({
    is_visible_in_boards: true,
    is_visible_in_work_hours: true,
    is_visible_in_participation: true
  });
  const [newWorkPostName, setNewWorkPostName] = useState("");
  const [newWorkPostDescription, setNewWorkPostDescription] = useState("");
  const [workPostDrafts, setWorkPostDrafts] = useState<Record<string, { name: string; description: string }>>({});
  const [newThemeName, setNewThemeName] = useState("");
  const [genAIApiKey, setGenAIApiKey] = useState("");
  const [genAIForm, setGenAIForm] = useState<{
    system_prompt: string;
    website_prompt: string;
    facebook_prompt: string;
    newsletter_prompt: string;
    text_model: string;
    image_model: string;
    whisper_model: string;
    whisper_language: string;
    websearch_enabled: boolean;
    websearch_max_results: number;
  } | null>(null);
  const [projectDrafts, setProjectDrafts] = useState<Record<string, string>>({});
  const [themeDrafts, setThemeDrafts] = useState<Record<string, string>>({});
  const [passwordDrafts, setPasswordDrafts] = useState<
    Record<string, { password: string; confirm: string }>
  >({});

  const usersQuery = useQuery({
    queryKey: ["admin-users"],
    queryFn: listAdminUsers,
    enabled: currentUser?.is_admin === true
  });

  const projectsQuery = useQuery({
    queryKey: ["admin-projects"],
    queryFn: listAdminProjects,
    enabled: currentUser?.is_admin === true
  });
  const workPostsQuery = useQuery({
    queryKey: ["work-hours-admin-masterdata"],
    queryFn: listWorkHoursAdminMasterdata,
    enabled: currentUser?.is_admin === true
  });

  const themesQuery = useQuery({
    queryKey: ["admin-themes"],
    queryFn: listAdminThemes,
    enabled: currentUser?.is_admin === true
  });

  const adminActivityQuery = useQuery({
    queryKey: ["admin-activity"],
    queryFn: listAdminActivity,
    enabled: currentUser?.is_admin === true,
    refetchInterval: 30000
  });

  const schedulerQuery = useQuery({
    queryKey: ["scheduler-overview"],
    queryFn: getSchedulerOverview,
    enabled: currentUser?.is_admin === true,
    refetchInterval: 30000
  });

  const adminUiSettingsQuery = useQuery({
    queryKey: ["admin-ui-settings"],
    queryFn: getAdminUiSettings,
    enabled: currentUser?.is_admin === true
  });

  const genAIConfigQuery = useQuery({
    queryKey: ["admin-genai-config"],
    queryFn: getAdminGenAIConfig,
    enabled: currentUser?.is_admin === true
  });

  const modelOptionsQuery = useQuery({
    queryKey: ["admin-genai-model-options"],
    queryFn: getAdminGenAIModelOptions,
    enabled: currentUser?.is_admin === true
  });

  const modelOptions = normalizeGenAIModelOptions(modelOptionsQuery.data);
  const textModelOptions = modelOptions.text_models;
  const imageModelOptions = modelOptions.image_models;
  const transcriptionModelOptions = modelOptions.transcription_models;

  useEffect(() => {
    if (!genAIConfigQuery.data) {
      return;
    }
    setGenAIForm({
      system_prompt: genAIConfigQuery.data.system_prompt,
      website_prompt: genAIConfigQuery.data.website_prompt,
      facebook_prompt: genAIConfigQuery.data.facebook_prompt,
      newsletter_prompt: genAIConfigQuery.data.newsletter_prompt,
      text_model: genAIConfigQuery.data.text_model,
      image_model: genAIConfigQuery.data.image_model,
      whisper_model: genAIConfigQuery.data.whisper_model,
      whisper_language: genAIConfigQuery.data.whisper_language,
      websearch_enabled: genAIConfigQuery.data.websearch_enabled,
      websearch_max_results: genAIConfigQuery.data.websearch_max_results
    });
    setGenAIApiKey("");
  }, [genAIConfigQuery.data]);

  const updateMutation = useMutation({
    mutationFn: ({ userId, isAdmin }: { userId: string; isAdmin: boolean }) =>
      updateAdminUser(userId, isAdmin),
    onSuccess: (updated) => {
      queryClient.setQueryData<AdminUser[] | undefined>(["admin-users"], (existing) => {
        if (!existing) {
          return existing;
        }
        return existing.map((user) =>
          user.id === updated.id ? { ...user, is_admin: updated.is_admin } : user
        );
      });
      setFeedback("Adminrechten bijgewerkt.");
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("last admin")) {
        setFeedback("Dit is de laatste admin en kan niet worden gedegradeerd.");
        return;
      }
      setFeedback("Bijwerken van adminrechten is mislukt.");
    }
  });

  const activeMutation = useMutation({
    mutationFn: ({ userId, isActive }: { userId: string; isActive: boolean }) =>
      updateAdminUserActive(userId, isActive),
    onSuccess: (updated) => {
      queryClient.setQueryData<AdminUser[] | undefined>(["admin-users"], (existing) => {
        if (!existing) {
          return existing;
        }
        return existing.map((user) =>
          user.id === updated.id ? { ...user, is_active: updated.is_active } : user
        );
      });
      setFeedback("Gebruikersstatus bijgewerkt.");
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("last admin")) {
        setFeedback("De laatste admin kan niet worden gedeactiveerd.");
        return;
      }
      setFeedback("Gebruiker status wijzigen is mislukt.");
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (userId: string) => deleteAdminUser(userId),
    onSuccess: (_, deletedUserId) => {
      queryClient.setQueryData<AdminUser[] | undefined>(["admin-users"], (existing) =>
        existing ? existing.filter((user) => user.id !== deletedUserId) : existing
      );
      setPasswordEditorUserId((current) => (current === deletedUserId ? null : current));
      setProfileEditorUser((current) => (current?.id === deletedUserId ? null : current));
      setFeedback("Gebruiker verwijderd.");
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("last admin")) {
        setFeedback("De laatste admin kan niet worden verwijderd.");
        return;
      }
      if (message.includes("cannot delete themselves")) {
        setFeedback("Je kunt jezelf niet verwijderen.");
        return;
      }
      setFeedback("Gebruiker verwijderen is mislukt.");
    }
  });

  const createMutation = useMutation({
    mutationFn: ({ username, password }: { username: string; password: string }) =>
      createAdminUser(username, password),
    onSuccess: (created) => {
      queryClient.setQueryData<AdminUser[] | undefined>(["admin-users"], (existing) => {
        if (!existing) {
          return [created];
        }
        return [...existing, created].sort((a, b) => a.username.localeCompare(b.username));
      });
      setNewUsername("");
      setNewPassword("");
      setIsCreateUserOpen(false);
      setFeedback("Nieuwe gebruiker toegevoegd.");
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("already exists")) {
        setFeedback("Gebruikersnaam bestaat al.");
        return;
      }
      if (message.includes("422")) {
        setFeedback("Gebruikersnaam of wachtwoord is ongeldig.");
        return;
      }
      setFeedback("Nieuwe gebruiker toevoegen is mislukt.");
    }
  });

  const createProjectMutation = useMutation({
    mutationFn: (payload: { name: string; is_visible_in_boards: boolean; is_visible_in_work_hours: boolean; is_visible_in_participation: boolean }) => createAdminProject(payload),
    onSuccess: (created) => {
      queryClient.setQueryData(["admin-projects"], (existing: Project[] | undefined) => {
        if (!existing) {
          return [created];
        }
        return [...existing, created].sort((a, b) => a.name.localeCompare(b.name));
      });
      setNewProjectName("");
      setNewProjectVisibility({ is_visible_in_boards: true, is_visible_in_work_hours: true, is_visible_in_participation: true });
      setFeedback("Project toegevoegd.");
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("already exists")) {
        setFeedback("Projectnaam bestaat al.");
        return;
      }
      setFeedback("Project toevoegen is mislukt.");
    }
  });

  const updateProjectMutation = useMutation({
    mutationFn: ({ projectId, payload }: { projectId: string; payload: { name?: string; is_active?: boolean; is_visible_in_boards?: boolean; is_visible_in_work_hours?: boolean; is_visible_in_participation?: boolean } }) =>
      updateAdminProject(projectId, payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(["admin-projects"], (existing: Project[] | undefined) => {
        if (!existing) {
          return existing;
        }
        return existing
          .map((project) => (project.id === updated.id ? updated : project))
          .sort((a, b) => a.name.localeCompare(b.name));
      });
      setFeedback("Project bijgewerkt.");
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("already exists")) {
        setFeedback("Projectnaam bestaat al.");
        return;
      }
      setFeedback("Project bijwerken is mislukt.");
    }
  });

  const refreshWorkPosts = async () => {
    await queryClient.invalidateQueries({ queryKey: ["work-hours-admin-masterdata"] });
    await queryClient.invalidateQueries({ queryKey: ["work-hours-meta"] });
  };
  const createWorkPostMutation = useMutation({
    mutationFn: () => createWorkPost({ name: newWorkPostName.trim(), description: newWorkPostDescription.trim() }),
    onSuccess: async () => { setNewWorkPostName(""); setNewWorkPostDescription(""); setFeedback("Globale post toegevoegd."); await refreshWorkPosts(); },
    onError: () => setFeedback("Globale post toevoegen is mislukt.")
  });
  const updateWorkPostMutation = useMutation({
    mutationFn: ({ post, draft }: { post: WorkHourPost; draft: { name: string; description: string } }) => updateWorkPost(post.id, { ...draft, expected_row_version: post.row_version }),
    onSuccess: async () => { setFeedback("Globale post bijgewerkt."); await refreshWorkPosts(); },
    onError: () => setFeedback("Globale post bijwerken is mislukt.")
  });
  const archiveWorkPostMutation = useMutation({
    mutationFn: (post: WorkHourPost) => archiveWorkPost(post.id, post.row_version ?? 1),
    onSuccess: async () => { setFeedback("Globale post gearchiveerd."); await refreshWorkPosts(); }
  });
  const restoreWorkPostMutation = useMutation({
    mutationFn: (post: WorkHourPost) => restoreWorkPost(post.id, post.row_version ?? 1),
    onSuccess: async () => { setFeedback("Globale post hersteld."); await refreshWorkPosts(); }
  });

  const createThemeMutation = useMutation({
    mutationFn: (name: string) => createAdminTheme(name),
    onSuccess: (created) => {
      queryClient.setQueryData(["admin-themes"], (existing: AdminTheme[] | undefined) => {
        if (!existing) {
          return [created];
        }
        return [...existing, created].sort((a, b) => a.name.localeCompare(b.name));
      });
      setNewThemeName("");
      setFeedback("Thema toegevoegd.");
      queryClient.invalidateQueries({ queryKey: ["topic-themes"] });
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("already exists")) {
        setFeedback("Themanaam bestaat al.");
        return;
      }
      setFeedback("Thema toevoegen is mislukt.");
    }
  });

  const updateThemeMutation = useMutation({
    mutationFn: ({ themeId, payload }: { themeId: string; payload: { name?: string; is_active?: boolean } }) =>
      updateAdminTheme(themeId, payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(["admin-themes"], (existing: AdminTheme[] | undefined) => {
        if (!existing) {
          return existing;
        }
        return existing
          .map((theme) => (theme.id === updated.id ? updated : theme))
          .sort((a, b) => a.name.localeCompare(b.name));
      });
      setFeedback("Thema bijgewerkt.");
      queryClient.invalidateQueries({ queryKey: ["topic-themes"] });
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("already exists")) {
        setFeedback("Themanaam bestaat al.");
        return;
      }
      setFeedback("Thema bijwerken is mislukt.");
    }
  });

  const updateGenAIMutation = useMutation({
    mutationFn: (payload: {
      system_prompt: string;
      website_prompt: string;
      facebook_prompt: string;
      newsletter_prompt: string;
      text_model: string;
      image_model: string;
      whisper_model: string;
      whisper_language: string;
      websearch_enabled: boolean;
      websearch_max_results: number;
      openai_api_key?: string;
    }) => updateAdminGenAIConfig(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData<GenAIConfig | undefined>(["admin-genai-config"], updated);
      setGenAIApiKey("");
      setFeedback("GenAI-config opgeslagen.");
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("422")) {
        setFeedback("GenAI-config bevat ongeldige waarden.");
        return;
      }
      setFeedback("GenAI-config opslaan is mislukt.");
    }
  });

  const updateUiSettingsMutation = useMutation({
    mutationFn: (payload: UiSettings) => updateAdminUiSettings(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData<UiSettings | undefined>(["admin-ui-settings"], updated);
      queryClient.setQueryData<UiSettings | undefined>(["ui-settings"], updated);
      setFeedback(updated.wind_theme_enabled ? "Wind-thema ingeschakeld." : "Wind-thema uitgeschakeld.");
    },
    onError: () => {
      setFeedback("Wind-thema bijwerken is mislukt.");
    }
  });

  const passwordMutation = useMutation({
    mutationFn: ({ userId, password }: { userId: string; password: string }) =>
      changeAdminUserPassword(userId, password),
    onSuccess: (_, variables) => {
      setPasswordDrafts((current) => ({
        ...current,
        [variables.userId]: { password: "", confirm: "" }
      }));
      setPasswordEditorUserId(null);
      setFeedback("Wachtwoord bijgewerkt.");
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      const status = getHttpErrorStatus(error);
      if (status === 422 || (status === null && message.includes("422"))) {
        setFeedback("Wachtwoord moet minimaal 4 tekens bevatten.");
        return;
      }
      if (
        (status === 403 || status === null) &&
        message.includes("Request origin is not allowed")
      ) {
        setFeedback("De beveiligingscontrole heeft deze wijziging geblokkeerd. Neem contact op met de beheerder.");
        return;
      }
      setFeedback("Wachtwoord wijzigen is mislukt.");
    }
  });

  const resetTwoFactorMutation = useMutation({
    mutationFn: (userId: string) => resetAdminUserTwoFactor(userId, true),
    onSuccess: (updated) => {
      queryClient.setQueryData<AdminUser[]>(["admin-users"], (users) =>
        users?.map((user) => (user.id === updated.id ? updated : user))
      );
      void queryClient.invalidateQueries({ queryKey: ["admin-activity"] });
      setFeedback("2FA gereset. De gebruiker koppelt bij de volgende aanmelding een nieuwe authenticator.");
    },
    onError: (error) => {
      if (getHttpErrorStatus(error) === 409) {
        void queryClient.invalidateQueries({ queryKey: ["admin-users"] });
        setFeedback("De 2FA-status is intussen gewijzigd. De reset is niet uitgevoerd.");
        return;
      }
      setFeedback("2FA resetten is mislukt.");
    }
  });

  const profileMutation = useMutation({
    mutationFn: async ({ user, fullName, email, avatar }: { user: AdminUser; fullName: string; email: string; avatar: File | null }) => {
      if (avatar) {
        await uploadAdminUserAvatar(user.id, avatar);
      }
      return updateAdminUserProfile(user.id, {
        full_name: fullName.trim() || null,
        email: email.trim() || null
      });
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<AdminUser[] | undefined>(["admin-users"], (existing) => {
        if (!existing) {
          return existing;
        }
        return existing.map((user) => (user.id === updated.id ? updated : user));
      });
      setProfileEditorUser(null);
      setProfileAvatarFile(null);
      setProfileError(null);
      setFeedback("Gebruikersprofiel bijgewerkt.");
      if (updated.id === currentUser?.id) {
        queryClient.invalidateQueries({ queryKey: ["current-user"] });
      }
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("Email already in use")) {
        setProfileError("Dit e-mailadres is al in gebruik.");
        return;
      }
      if (message.includes("422") || message.toLowerCase().includes("email")) {
        setProfileError("Vul een geldig e-mailadres in.");
        return;
      }
      if (message.includes("Avatar") || message.includes("Empty upload") || message.includes("image type")) {
        setProfileError("Avatar opslaan is mislukt. Gebruik een geldig PNG-, JPEG-, GIF- of WebP-bestand van maximaal 5 MB.");
        return;
      }
      setProfileError("Gebruikersprofiel opslaan is mislukt.");
    }
  });

  function updatePasswordDraft(userId: string, field: "password" | "confirm", value: string) {
    setPasswordDrafts((current) => {
      const existing = current[userId] ?? { password: "", confirm: "" };
      return {
        ...current,
        [userId]: {
          ...existing,
          [field]: value
        }
      };
    });
  }

  function updateProjectDraft(projectId: string, value: string) {
    setProjectDrafts((current) => ({
      ...current,
      [projectId]: value
    }));
  }

  function updateThemeDraft(themeId: string, value: string) {
    setThemeDrafts((current) => ({
      ...current,
      [themeId]: value
    }));
  }

  function updateGenAIField<K extends keyof NonNullable<typeof genAIForm>>(
    field: K,
    value: NonNullable<typeof genAIForm>[K]
  ) {
    setGenAIForm((current) => {
      if (!current) {
        return current;
      }
      return {
        ...current,
        [field]: value
      };
    });
  }

  function isCurrentUser(user: AdminUser): boolean {
    return Boolean(currentUser?.id && user.id === currentUser.id);
  }

  function confirmUserAction(message: string): boolean {
    return window.confirm(message);
  }

  function openProfileEditor(user: AdminUser) {
    setFeedback(null);
    setProfileError(null);
    setProfileEditorUser(user);
    setProfileDraft({ fullName: user.full_name ?? "", email: user.email ?? "" });
    setProfileAvatarFile(null);
  }

  function hasProfileEditorChanges(): boolean {
    if (!profileEditorUser) {
      return false;
    }
    return (
      profileDraft.fullName !== (profileEditorUser.full_name ?? "") ||
      profileDraft.email !== (profileEditorUser.email ?? "") ||
      Boolean(profileAvatarFile)
    );
  }

  function closeProfileEditor() {
    if (profileMutation.isPending) {
      return;
    }
    if (
      hasProfileEditorChanges() &&
      !window.confirm("Er zijn onopgeslagen profielwijzigingen. Wil je deze wijzigingen weggooien?")
    ) {
      return;
    }
    setProfileEditorUser(null);
    setProfileAvatarFile(null);
    setProfileError(null);
  }

  useEffect(() => {
    if (!profileEditorUser) {
      return undefined;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeProfileEditor();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [profileEditorUser, profileDraft.fullName, profileDraft.email, profileAvatarFile, profileMutation.isPending]);

  function saveProfileEditor() {
    if (!profileEditorUser) {
      return;
    }
    const normalizedEmail = profileDraft.email.trim();
    if (normalizedEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalizedEmail)) {
      setProfileError("Vul een geldig e-mailadres in.");
      return;
    }
    const avatarError = validateAdminAvatarFile(profileAvatarFile);
    if (avatarError) {
      setProfileError(avatarError);
      return;
    }
    setFeedback(null);
    setProfileError(null);
    profileMutation.mutate({
      user: profileEditorUser,
      fullName: profileDraft.fullName,
      email: profileDraft.email,
      avatar: profileAvatarFile
    });
  }

  function toggleAdminRoleForUser(user: AdminUser) {
    const blockSelfLockout = isCurrentUser(user) && user.is_admin;
    setFeedback(null);
    if (user.is_admin) {
      if (blockSelfLockout) {
        setFeedback("Je kunt je eigen adminrechten niet verwijderen.");
        return;
      }
      if (!confirmUserAction(`Weet je zeker dat je adminrechten van ${user.username} wilt verwijderen?`)) {
        return;
      }
    }
    updateMutation.mutate({ userId: user.id, isAdmin: !user.is_admin });
  }

  function toggleActiveForUser(user: AdminUser) {
    const blockSelfLockout = isCurrentUser(user) && user.is_admin;
    setFeedback(null);
    if (user.is_active) {
      if (blockSelfLockout) {
        setFeedback("Je kunt je eigen account niet uitschakelen.");
        return;
      }
      if (!confirmUserAction(`Weet je zeker dat je ${user.username} wilt uitschakelen?`)) {
        return;
      }
    }
    activeMutation.mutate({
      userId: user.id,
      isActive: !user.is_active
    });
  }

  function deleteUser(user: AdminUser) {
    const blockSelfLockout = isCurrentUser(user) && user.is_admin;
    setFeedback(null);
    if (blockSelfLockout) {
      setFeedback("Je kunt jezelf niet verwijderen.");
      return;
    }
    const confirmed = window.confirm(`Wilt u gebruiker ${user.username} echt verwijderen?`);
    if (!confirmed) {
      return;
    }
    deleteMutation.mutate(user.id);
  }

  function changePasswordForUser(user: AdminUser) {
    const draft = passwordDrafts[user.id] ?? { password: "", confirm: "" };
    setFeedback(null);
    if (draft.password !== draft.confirm) {
      setFeedback("Wachtwoorden komen niet overeen.");
      return;
    }
    if (!confirmUserAction(`Weet je zeker dat je het wachtwoord van ${user.username} wilt resetten?`)) {
      return;
    }
    passwordMutation.mutate({
      userId: user.id,
      password: draft.password
    });
  }

  function resetTwoFactorForUser(user: AdminUser) {
    setFeedback(null);
    if (!confirmUserAction(
      `Bevestig alleen als je de identiteit van ${user.username} hebt gecontroleerd. De huidige sessies en herstelcodes vervallen. Bij de volgende aanmelding moet de gebruiker een nieuwe authenticator koppelen.`
    )) {
      return;
    }
    resetTwoFactorMutation.mutate(user.id);
  }

  const modalUser = profileEditorUser
    ? (usersQuery.data ?? []).find((user) => user.id === profileEditorUser.id) ?? profileEditorUser
    : null;
  const feedbackNotice = feedback && (
    <p
      role="status"
      className={/mislukt|laatste|niet|bestaat|geblokkeerd|minimaal/.test(feedback) ? "error" : "success"}
    >
      {feedback}
    </p>
  );
  const profileAvatarPreviewUrl = useMemo(
    () => (profileAvatarFile && typeof URL.createObjectURL === "function" ? URL.createObjectURL(profileAvatarFile) : null),
    [profileAvatarFile]
  );

  useEffect(() => {
    return () => {
      if (profileAvatarPreviewUrl) {
        URL.revokeObjectURL(profileAvatarPreviewUrl);
      }
    };
  }, [profileAvatarPreviewUrl]);

  if (!currentUser?.is_admin) {
    return (
      <section className="panel">
        <h1>Admin</h1>
        <p>Je hebt geen toegang tot deze pagina.</p>
      </section>
    );
  }

  return (
    <section className="panel">
      <h1>Admin</h1>
      {activeAdminTab === "boardRights" && (
        <div className="admin-primary-actions">
          <NavLink to={WERVEL_PATHS.adminVergaderborden}>Nieuw vergaderbord aanmaken</NavLink>
        </div>
      )}
      <div className="admin-tab-row" role="tablist" aria-label="Admin onderdelen">
        <button type="button" role="tab" aria-selected={activeAdminTab === "users"} onClick={() => setActiveAdminTab("users")}>Gebruikers</button>
        <button type="button" role="tab" aria-selected={activeAdminTab === "boardRights"} onClick={() => setActiveAdminTab("boardRights")}>Bordrechten</button>
        <button type="button" role="tab" aria-selected={activeAdminTab === "projects"} onClick={() => setActiveAdminTab("projects")}>Projecten</button>
        <button type="button" role="tab" aria-selected={activeAdminTab === "themes"} onClick={() => setActiveAdminTab("themes")}>Thema&apos;s</button>
        <button type="button" role="tab" aria-selected={activeAdminTab === "ai"} onClick={() => setActiveAdminTab("ai")}>AI</button>
        <button type="button" role="tab" aria-selected={activeAdminTab === "scheduler"} onClick={() => setActiveAdminTab("scheduler")}>Scheduler</button>
        <button type="button" role="tab" aria-selected={activeAdminTab === "workHoursHistory"} onClick={() => setActiveAdminTab("workHoursHistory")}>Urenhistorie en identiteiten</button>
        <button type="button" role="tab" aria-selected={activeAdminTab === "workHoursAudit"} onClick={() => setActiveAdminTab("workHoursAudit")}>Uren-audit</button>
        <button type="button" role="tab" aria-selected={activeAdminTab === "activity"} onClick={() => setActiveAdminTab("activity")}>Admin log</button>
      </div>
      <div hidden={activeAdminTab !== "boardRights"}>
        <BoardRightsAdminTab />
      </div>
      {!modalUser && feedbackNotice}

      <div hidden={activeAdminTab !== "users"}>
      <AdminQueryStatus resource="Gebruikers" isLoading={usersQuery.isLoading} isError={usersQuery.isError} onRetry={() => void usersQuery.refetch()} />
      <header className="admin-users-header admin-section-heading-row">
        <div className="admin-users-table-heading-row">
          <h2>Gebruikers beheren</h2>
          <p className="muted">Beheer accounts, tijdelijke wachtwoorden, actieve status en adminrechten voor het team.</p>
        </div>
        <button
          type="button"
          className="button-neutral admin-create-toggle"
          aria-expanded={isCreateUserOpen}
          aria-controls="admin-create-user-form"
          onClick={() => setIsCreateUserOpen((open) => !open)}
        >
          {isCreateUserOpen ? "Annuleren" : "+ Nieuwe gebruiker"}
        </button>
      </header>
      {isCreateUserOpen && (
      <form
        id="admin-create-user-form"
        className="admin-create-inline"
        aria-label="Nieuwe gebruiker toevoegen"
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          setFeedback(null);
          createMutation.mutate({
            username: newUsername.trim(),
            password: newPassword
          });
        }}
      >
        <label className="admin-field">
          <span>Gebruikersnaam</span>
          <input
            type="text"
            value={newUsername}
            onChange={(event) => setNewUsername(event.target.value)}
            placeholder="Bijv. redacteur"
            aria-label="Nieuwe gebruikersnaam"
            name="new-user-username"
            autoComplete="off"
            minLength={3}
            maxLength={80}
            required
            autoFocus
          />
        </label>
        <label className="admin-field">
          <span>Tijdelijk wachtwoord</span>
          <input
            type="password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            placeholder="Minimaal 4 tekens"
            aria-label="Tijdelijk wachtwoord"
            name="new-user-password"
            autoComplete="new-password"
            minLength={4}
            maxLength={128}
            required
          />
        </label>
        <button
          type="submit"
          className="button-primary"
          disabled={createMutation.isPending || newUsername.trim().length < 3 || newPassword.length < 4}
        >
          Gebruiker toevoegen
        </button>
        <p className="admin-create-inline-hint muted">De gebruiker kan het tijdelijke wachtwoord later zelf wijzigen.</p>
      </form>
      )}
      <section className="admin-users-table-section" aria-labelledby="admin-users-table-heading">
        <div className="admin-users-table-heading-row">
          <h3 id="admin-users-table-heading">Bestaande gebruikers <span className="admin-count">{usersQuery.data?.length ?? 0}</span></h3>
        </div>
      <div className="table-wrap">
        <ResponsiveTable className="admin-users-table">
          <thead>
            <ResponsiveRow>
              <th>Gebruiker</th>
              <th>E-mail</th>
              <th>Status</th>
              <th>Rol</th>
              <th>Acties</th>
            </ResponsiveRow>
          </thead>
          <tbody>
            {(usersQuery.data ?? []).map((user) => (
              <ResponsiveRow key={user.id} className={user.is_active ? undefined : "is-inactive"}>
                <td>
                  <div className="admin-user-identity">
                    <span className="admin-user-initials" aria-hidden="true">{userInitials(user.full_name || user.username)}</span>
                    <span className="admin-user-names">
                      {user.full_name && <span className="admin-user-fullname">{user.full_name}</span>}
                      <span className={user.full_name ? "admin-user-username muted" : "admin-user-fullname"}>{user.username}</span>
                    </span>
                  </div>
                </td>
                <td>{user.email ?? <span className="muted">-</span>}</td>
                <td><span className={`status-badge ${user.is_active ? "status-badge-active" : "status-badge-inactive"}`}>{user.is_active ? "Actief" : "Inactief"}</span></td>
                <td><span className={`role-badge ${user.is_admin ? "role-badge-admin" : "role-badge-user"}`}>{user.is_admin ? "Admin" : "Gebruiker"}</span></td>
                <td>
                  <div className="admin-user-actions" aria-label={`Acties voor ${user.username}`}>
                    <button
                      type="button"
                      className="button-neutral admin-user-action-compact"
                      aria-label={`Bewerk gebruiker ${user.username}`}
                      onClick={() => openProfileEditor(user)}
                    >
                      Bewerken
                    </button>
                  </div>
                </td>
              </ResponsiveRow>
            ))}
          </tbody>
        </ResponsiveTable>
      </div>
      </section>
      {modalUser && (
        <div
          className="modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-user-profile-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeProfileEditor();
            }
          }}
        >
          <div className="admin-user-profile-modal">
            <button
              type="button"
              className="board-detail-close"
              aria-label="Profielbewerking sluiten"
              onClick={closeProfileEditor}
              disabled={profileMutation.isPending}
            >
              ×
            </button>
            <header className="admin-user-modal-header">
              <p className="eyebrow">Gebruikersbeheer</p>
              <h3 id="admin-user-profile-title">Profiel en account beheren: {modalUser.username}</h3>
              <p className="muted">Bewerk profiel of account. Onopgeslagen wijzigingen blijven beschermd.</p>
            </header>
            {profileError && <p className="error" role="alert">{profileError}</p>}
            {feedbackNotice}
            <section className="admin-user-modal-section" aria-labelledby="admin-user-profile-fields-title">
              <div className="admin-user-modal-section-heading">
                <h4 id="admin-user-profile-fields-title">Profielgegevens</h4>
                <p className="muted">Zichtbare naam, e-mail en avatar.</p>
              </div>
              <label className="admin-field">
                <span>Naam</span>
                <input
                  type="text"
                  value={profileDraft.fullName}
                  onChange={(event) => setProfileDraft((current) => ({ ...current, fullName: event.target.value }))}
                  maxLength={160}
                  aria-label="Naam"
                />
              </label>
              <label className="admin-field">
                <span>E-mailadres</span>
                <input
                  type="email"
                  value={profileDraft.email}
                  onChange={(event) => setProfileDraft((current) => ({ ...current, email: event.target.value }))}
                  maxLength={255}
                  aria-label="E-mailadres"
                />
              </label>
              <div className="admin-field admin-avatar-upload-field">
                <span>Avatar</span>
                <div className="admin-avatar-upload-row">
                  {profileAvatarPreviewUrl ? (
                    <img src={profileAvatarPreviewUrl} alt="Nieuwe avatar preview" className="admin-avatar-preview" />
                  ) : (
                    <span aria-hidden="true" className="admin-avatar-preview admin-avatar-preview-placeholder">
                      {initialsForName(modalUser.full_name || modalUser.username)}
                    </span>
                  )}
                  <div className="admin-avatar-upload-copy">
                    <label className="admin-avatar-upload-button">
                      <span>Avatar kiezen</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/gif,image/webp"
                        aria-label="Avatar"
                        onChange={(event) => {
                          const file = event.target.files?.[0] ?? null;
                          const avatarError = validateAdminAvatarFile(file);
                          if (avatarError) {
                            setProfileAvatarFile(null);
                            setProfileError(avatarError);
                            return;
                          }
                          setProfileError(null);
                          setProfileAvatarFile(file);
                        }}
                      />
                    </label>
                    <small className="muted">{profileAvatarFile ? `Gekozen bestand: ${profileAvatarFile.name}` : "PNG/JPEG/GIF/WebP tot 5 MB; leeg laten behoudt de huidige avatar."}</small>
                  </div>
                </div>
              </div>
              <div className="admin-user-profile-actions">
                <button type="button" className="button-primary" onClick={saveProfileEditor} disabled={profileMutation.isPending}>
                  {profileMutation.isPending ? "Opslaan..." : "Opslaan"}
                </button>
                <button type="button" className="button-neutral" onClick={closeProfileEditor} disabled={profileMutation.isPending}>
                  Annuleren
                </button>
              </div>
            </section>
            <section className="admin-user-modal-section" aria-labelledby="admin-user-account-actions-title">
              <div className="admin-user-modal-section-heading">
                <h4 id="admin-user-account-actions-title">Accountacties</h4>
                <p className="muted">Toegang en beveiliging; risicovolle acties vragen bevestiging.</p>
              </div>
              {isCurrentUser(modalUser) && modalUser.is_admin && (
                <p className="self-protection-note admin-user-modal-note">
                  Eigen account beschermd: je kunt jezelf niet uitschakelen, verwijderen of je eigen adminrol afnemen.
                </p>
              )}
              <div className="admin-account-actions admin-account-actions-stack admin-account-actions-neutral" aria-label="Neutrale accountacties">
                <button
                  type="button"
                  className="button-neutral"
                  aria-expanded={passwordEditorUserId === modalUser.id}
                  aria-label={`Reset wachtwoord voor ${modalUser.username}`}
                  onClick={() => {
                    setFeedback(null);
                    setPasswordEditorUserId((current) =>
                      current === modalUser.id ? null : modalUser.id
                    );
                  }}
                >
                  {passwordEditorUserId === modalUser.id ? "Verberg wachtwoordreset" : "Reset wachtwoord"}
                </button>
                <button
                  type="button"
                  className="button-neutral"
                  title={isCurrentUser(modalUser) && modalUser.is_admin ? "Je kunt je eigen adminrechten niet verwijderen." : undefined}
                  onClick={() => toggleAdminRoleForUser(modalUser)}
                  disabled={updateMutation.isPending || (isCurrentUser(modalUser) && modalUser.is_admin)}
                >
                  {modalUser.is_admin ? (isCurrentUser(modalUser) ? "Eigen adminrol behouden" : "Verwijder admin") : "Maak admin"}
                </button>
              </div>
              <div className="admin-account-actions admin-account-actions-stack admin-account-actions-danger" aria-label="Risicovolle accountacties">
                {modalUser.mfa_enabled && (
                  <button
                    type="button"
                    className="button-danger"
                    aria-label={`Reset 2FA voor ${modalUser.username}`}
                    title={isCurrentUser(modalUser) ? "Een andere beheerder kan je 2FA resetten." : undefined}
                    onClick={() => resetTwoFactorForUser(modalUser)}
                    disabled={resetTwoFactorMutation.isPending || isCurrentUser(modalUser)}
                  >
                    {resetTwoFactorMutation.isPending ? "2FA resetten…" : "Reset 2FA"}
                  </button>
                )}
                <button
                  type="button"
                  className={modalUser.is_active ? "button-danger" : "button-neutral"}
                  aria-label={`${modalUser.is_active ? "Uitschakelen" : "Inschakelen"} gebruiker ${modalUser.username}`}
                  title={isCurrentUser(modalUser) && modalUser.is_admin ? "Je kunt je eigen account niet uitschakelen." : undefined}
                  onClick={() => toggleActiveForUser(modalUser)}
                  disabled={activeMutation.isPending || deleteMutation.isPending || (modalUser.is_active && isCurrentUser(modalUser) && modalUser.is_admin)}
                >
                  {modalUser.is_active ? "Uitschakelen" : "Inschakelen"}
                </button>
                <button
                  type="button"
                  className="button-danger"
                  aria-label={`Verwijder gebruiker ${modalUser.username}`}
                  title={isCurrentUser(modalUser) && modalUser.is_admin ? "Je kunt je eigen account niet verwijderen." : undefined}
                  onClick={() => deleteUser(modalUser)}
                  disabled={deleteMutation.isPending || activeMutation.isPending || (isCurrentUser(modalUser) && modalUser.is_admin)}
                >
                  Verwijder
                </button>
              </div>
              {passwordEditorUserId === modalUser.id && (() => {
                const draft = passwordDrafts[modalUser.id] ?? { password: "", confirm: "" };
                return (
                  <div className="admin-password-editor admin-password-editor-modal">
                    <input
                      type="password"
                      value={draft.password}
                      onChange={(e) => updatePasswordDraft(modalUser.id, "password", e.target.value)}
                      minLength={4}
                      placeholder="Nieuw wachtwoord"
                      aria-label={`Nieuw wachtwoord voor ${modalUser.username}`}
                    />
                    <input
                      type="password"
                      value={draft.confirm}
                      onChange={(e) => updatePasswordDraft(modalUser.id, "confirm", e.target.value)}
                      minLength={4}
                      placeholder="Bevestig"
                      aria-label={`Bevestig wachtwoord voor ${modalUser.username}`}
                    />
                    <div className="admin-password-actions">
                      <button
                        type="button"
                        className="button-danger"
                        aria-label={`Wijzig wachtwoord voor ${modalUser.username}`}
                        onClick={() => changePasswordForUser(modalUser)}
                        disabled={passwordMutation.isPending || draft.password.length < 4 || draft.confirm.length < 4}
                      >
                        Wijzig wachtwoord
                      </button>
                      <button
                        type="button"
                        className="button-neutral"
                        onClick={() => setPasswordEditorUserId(null)}
                        disabled={passwordMutation.isPending}
                      >
                        Annuleer wachtwoordreset
                      </button>
                    </div>
                  </div>
                );
              })()}
            </section>
          </div>
        </div>
      )}
      </div>

      <div hidden={activeAdminTab !== "projects"}>
      <AdminQueryStatus resource="Projecten" isLoading={projectsQuery.isLoading} isError={projectsQuery.isError} onRetry={() => void projectsQuery.refetch()} />
      <header className="admin-users-header">
        <h2>Projecten</h2>
        <p className="muted">Beheer de projecten waaraan databasebestanden gekoppeld worden, en waar ze zichtbaar zijn.</p>
      </header>
      <form
        className="admin-create-user admin-create-user-card"
        aria-label="Nieuw project toevoegen"
        onSubmit={(event) => {
          event.preventDefault();
          setFeedback(null);
          createProjectMutation.mutate({ name: newProjectName.trim(), ...newProjectVisibility });
        }}
      >
        <div className="admin-create-user-intro">
          <h3>Nieuw project toevoegen</h3>
          <p className="muted">Kies direct in welke onderdelen het project beschikbaar is.</p>
        </div>
        <label className="admin-field">
          <span>Projectnaam</span>
          <input
            type="text"
            value={newProjectName}
            onChange={(event) => setNewProjectName(event.target.value)}
            placeholder="Bijv. Windpark de Boldijk"
            aria-label="Nieuw project"
            minLength={2}
            maxLength={120}
            required
          />
        </label>
        <fieldset className="admin-field admin-visibility-fieldset">
          <legend>Zichtbaar in</legend>
          <div className="admin-visibility-toggles">
            <label className="admin-visibility-toggle"><input type="checkbox" aria-label="Nieuw project zichtbaar in Vergaderborden" checked={newProjectVisibility.is_visible_in_boards} onChange={(event) => setNewProjectVisibility((current) => ({ ...current, is_visible_in_boards: event.target.checked }))} />Vergaderborden</label>
            <label className="admin-visibility-toggle"><input type="checkbox" aria-label="Nieuw project zichtbaar in Urenregistratie" checked={newProjectVisibility.is_visible_in_work_hours} onChange={(event) => setNewProjectVisibility((current) => ({ ...current, is_visible_in_work_hours: event.target.checked }))} />Urenregistratie</label>
            <label className="admin-visibility-toggle"><input type="checkbox" aria-label="Nieuw project zichtbaar in Participatiemomenten" checked={newProjectVisibility.is_visible_in_participation} onChange={(event) => setNewProjectVisibility((current) => ({ ...current, is_visible_in_participation: event.target.checked }))} />Participatiemomenten</label>
          </div>
        </fieldset>
        <button
          type="submit"
          className="button-primary"
          disabled={createProjectMutation.isPending || newProjectName.trim().length < 2}
        >
          Project toevoegen
        </button>
      </form>
      <section className="admin-users-table-section" aria-labelledby="admin-projects-table-heading">
        <div className="admin-users-table-heading-row">
          <h3 id="admin-projects-table-heading">Bestaande projecten</h3>
          <p className="muted">Pas de naam aan, kies de zichtbaarheid of zet een project op inactief.</p>
        </div>
      <div className="table-wrap">
        <ResponsiveTable className="admin-projects-table">
          <thead>
            <ResponsiveRow>
              <th>Project</th>
              <th>Status</th>
              <th>Zichtbaar in</th>
              <th>Acties</th>
            </ResponsiveRow>
          </thead>
          <tbody>
            {(projectsQuery.data ?? []).map((project) => {
              const draftName = projectDrafts[project.id] ?? project.name;
              const isNameChanged = draftName.trim() !== project.name;
              return (
                <ResponsiveRow key={project.id} className={project.is_active ? undefined : "is-inactive"}>
                  <td>
                    <div className="admin-inline-edit">
                      <input
                        type="text"
                        value={draftName}
                        aria-label={`Projectnaam ${project.name}`}
                        onChange={(event) => updateProjectDraft(project.id, event.target.value)}
                      />
                      <button
                        type="button"
                        className={`${isNameChanged ? "button-primary" : "button-neutral"} admin-user-action-compact`}
                        onClick={() => {
                          setFeedback(null);
                          updateProjectMutation.mutate({
                            projectId: project.id,
                            payload: { name: draftName.trim() }
                          });
                        }}
                        disabled={updateProjectMutation.isPending || !isNameChanged || draftName.trim().length < 2}
                      >
                        Naam opslaan
                      </button>
                    </div>
                  </td>
                  <td>
                    <span className={`status-badge ${project.is_active ? "status-badge-active" : "status-badge-muted"}`}>{project.is_active ? "Actief" : "Inactief"}</span>
                  </td>
                  <td>
                    <div className="admin-visibility-toggles">
                      <label className="admin-visibility-toggle"><input type="checkbox" aria-label={`Zichtbaar in Vergaderborden voor ${project.name}`} checked={project.is_visible_in_boards} onChange={(event) => updateProjectMutation.mutate({ projectId: project.id, payload: { is_visible_in_boards: event.target.checked } })} disabled={updateProjectMutation.isPending} />Vergaderborden</label>
                      <label className="admin-visibility-toggle"><input type="checkbox" aria-label={`Zichtbaar in Urenregistratie voor ${project.name}`} checked={project.is_visible_in_work_hours} onChange={(event) => updateProjectMutation.mutate({ projectId: project.id, payload: { is_visible_in_work_hours: event.target.checked } })} disabled={updateProjectMutation.isPending} />Urenregistratie</label>
                      <label className="admin-visibility-toggle"><input type="checkbox" aria-label={`Zichtbaar in Participatiemomenten voor ${project.name}`} checked={project.is_visible_in_participation} onChange={(event) => updateProjectMutation.mutate({ projectId: project.id, payload: { is_visible_in_participation: event.target.checked } })} disabled={updateProjectMutation.isPending} />Participatiemomenten</label>
                    </div>
                  </td>
                  <td>
                    <div className="admin-user-actions">
                      <button
                        type="button"
                        className={`${project.is_active ? "button-danger" : "button-neutral"} admin-user-action-compact`}
                        onClick={() => {
                          setFeedback(null);
                          updateProjectMutation.mutate({
                            projectId: project.id,
                            payload: { is_active: !project.is_active }
                          });
                        }}
                        disabled={updateProjectMutation.isPending}
                      >
                        {project.is_active ? "Deactiveer" : "Activeer"}
                      </button>
                    </div>
                  </td>
                </ResponsiveRow>
              );
            })}
          </tbody>
        </ResponsiveTable>
      </div>
      </section>
      <section className="admin-work-posts" aria-labelledby="admin-work-posts-title">
        <AdminQueryStatus resource="Globale urenposten" isLoading={workPostsQuery.isLoading} isError={workPostsQuery.isError} onRetry={() => void workPostsQuery.refetch()} />
        <header className="admin-users-header">
          <h2 id="admin-work-posts-title">Globale urenposten / categorieën</h2>
          <p className="muted">Deze posten zijn bij ieder actief project beschikbaar. Beheer ze uitsluitend hier in Admin.</p>
        </header>
        <form className="admin-create-user admin-create-user-card" aria-label="Nieuwe urenpost toevoegen" onSubmit={(event) => { event.preventDefault(); setFeedback(null); createWorkPostMutation.mutate(); }}>
          <div className="admin-create-user-intro">
            <h3>Nieuwe post toevoegen</h3>
            <p className="muted">Een korte naam met optioneel een toelichting voor wie uren schrijft.</p>
          </div>
          <label className="admin-field">
            <span>Postnaam</span>
            <input aria-label="Nieuwe globale post" placeholder="Bijv. Communicatie" value={newWorkPostName} onChange={(event) => setNewWorkPostName(event.target.value)} minLength={2} maxLength={120} required />
          </label>
          <label className="admin-field">
            <span>Beschrijving</span>
            <textarea aria-label="Beschrijving nieuwe globale post" placeholder="Optioneel" rows={1} style={{ resize: "vertical" }} value={newWorkPostDescription} onChange={(event) => setNewWorkPostDescription(event.target.value)} />
          </label>
          <button type="submit" className="button-primary" disabled={createWorkPostMutation.isPending || newWorkPostName.trim().length < 2}>Post toevoegen</button>
        </form>
        <div className="table-wrap"><ResponsiveTable className="admin-work-posts-table"><thead><ResponsiveRow><th>Post</th><th>Beschrijving</th><th>Status</th><th>Acties</th></ResponsiveRow></thead><tbody>
          {(workPostsQuery.data?.posts ?? []).map((post) => {
            const draft = workPostDrafts[post.id] ?? { name: post.name, description: post.description ?? "" };
            const isRemoved = Boolean(post.is_archived || post.deleted_at);
            const isPostChanged = draft.name !== post.name || draft.description !== (post.description ?? "");
            const status = post.deleted_at
              ? { label: "Verwijderd", tone: "inactive" }
              : post.is_archived
                ? { label: "Gearchiveerd", tone: "muted" }
                : post.is_active
                  ? { label: "Actief", tone: "active" }
                  : { label: "Inactief", tone: "muted" };
            return <ResponsiveRow key={post.id} className={isRemoved ? "is-inactive" : undefined}><td><input aria-label={`Naam post ${post.name}`} value={draft.name} onChange={(event) => setWorkPostDrafts((current) => ({ ...current, [post.id]: { ...draft, name: event.target.value } }))} /></td><td><textarea aria-label={`Beschrijving post ${post.name}`} rows={1} style={{ resize: "vertical" }} placeholder="Geen beschrijving" value={draft.description} onChange={(event) => setWorkPostDrafts((current) => ({ ...current, [post.id]: { ...draft, description: event.target.value } }))} /></td><td><span className={`status-badge status-badge-${status.tone}`}>{status.label}</span></td><td><div className="admin-user-actions"><button type="button" className={`${isPostChanged ? "button-primary" : "button-neutral"} admin-user-action-compact`} onClick={() => updateWorkPostMutation.mutate({ post, draft })}>Opslaan</button>{isRemoved ? <button type="button" className="button-neutral admin-user-action-compact" onClick={() => restoreWorkPostMutation.mutate(post)}>Herstellen</button> : <button type="button" className="button-neutral admin-user-action-compact" onClick={() => archiveWorkPostMutation.mutate(post)}>Archiveren</button>}</div></td></ResponsiveRow>;
          })}
        </tbody></ResponsiveTable></div>
      </section>
      </div>

      <div hidden={activeAdminTab !== "themes"}>
        <AdminQueryStatus resource="UI-instellingen" isLoading={adminUiSettingsQuery.isLoading} isError={adminUiSettingsQuery.isError} onRetry={() => void adminUiSettingsQuery.refetch()} />
        <h2>Thema&apos;s</h2>
        <p className="muted">Beheer hier de themalijst die gebruikt wordt in Planning en AI-context.</p>
        <article className="panel">
          <h3>Wind-thema</h3>
          <p className="muted">Zet subtiele windturbine-accenten in de interface centraal aan of uit.</p>
          <label className="admin-checkbox-field">
            <input
              type="checkbox"
              aria-label="Wind-thema actief"
              checked={adminUiSettingsQuery.data?.wind_theme_enabled ?? true}
              onChange={(event) => {
                setFeedback(null);
                updateUiSettingsMutation.mutate({ wind_theme_enabled: event.target.checked });
              }}
              disabled={updateUiSettingsMutation.isPending}
            />
            Windthema actief
          </label>
        </article>
        <AdminQueryStatus resource="Thema's" isLoading={themesQuery.isLoading} isError={themesQuery.isError} onRetry={() => void themesQuery.refetch()} />
        <form
          className="admin-create-user"
          onSubmit={(event) => {
            event.preventDefault();
            setFeedback(null);
            createThemeMutation.mutate(newThemeName.trim());
          }}
        >
          <input
            type="text"
            value={newThemeName}
            onChange={(event) => setNewThemeName(event.target.value)}
            placeholder="Nieuw thema"
            aria-label="Nieuw thema"
            minLength={2}
            maxLength={120}
            required
          />
          <span />
          <button
            type="submit"
            disabled={createThemeMutation.isPending || newThemeName.trim().length < 2}
          >
            Thema toevoegen
          </button>
        </form>
        <div className="table-wrap">
          <ResponsiveTable>
            <thead>
              <ResponsiveRow>
                <th>Thema</th>
                <th>Status</th>
                <th>Bewerken</th>
              </ResponsiveRow>
            </thead>
            <tbody>
              {(themesQuery.data ?? []).map((theme) => {
                const draftName = themeDrafts[theme.id] ?? theme.name;
                return (
                  <ResponsiveRow key={theme.id}>
                    <td>
                      <input
                        type="text"
                        value={draftName}
                        aria-label={`Themanaam ${theme.name}`}
                        onChange={(event) => updateThemeDraft(theme.id, event.target.value)}
                      />
                    </td>
                    <td>{theme.is_active ? "actief" : "inactief"}</td>
                    <td>
                      <div className="admin-account-actions">
                        <button
                          type="button"
                          onClick={() => {
                            setFeedback(null);
                            updateThemeMutation.mutate({
                              themeId: theme.id,
                              payload: { name: draftName.trim() }
                            });
                          }}
                          disabled={updateThemeMutation.isPending || draftName.trim().length < 2}
                        >
                          Naam opslaan
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFeedback(null);
                            updateThemeMutation.mutate({
                              themeId: theme.id,
                              payload: { is_active: !theme.is_active }
                            });
                          }}
                          disabled={updateThemeMutation.isPending}
                        >
                          {theme.is_active ? "Deactiveer" : "Activeer"}
                        </button>
                      </div>
                    </td>
                  </ResponsiveRow>
                );
              })}
            </tbody>
          </ResponsiveTable>
        </div>
      </div>

      <div hidden={activeAdminTab !== "ai"}>
      <AdminQueryStatus resource="GenAI-instellingen" isLoading={genAIConfigQuery.isLoading} isError={genAIConfigQuery.isError} onRetry={() => void genAIConfigQuery.refetch()} />
      <AdminQueryStatus resource="GenAI-modelopties" isLoading={modelOptionsQuery.isLoading} isError={modelOptionsQuery.isError} onRetry={() => void modelOptionsQuery.refetch()} />
      <h2>GenAI configuratie</h2>
      <p className="muted">Compact beheer van prompts, modellen en websearch.</p>
      {genAIForm && (
        <form
          className="admin-genai-form"
          onSubmit={(event) => {
            event.preventDefault();
            setFeedback(null);
            updateGenAIMutation.mutate({
              ...genAIForm,
              ...(genAIApiKey.trim() ? { openai_api_key: genAIApiKey.trim() } : {})
            });
          }}
        >
          <label className="admin-genai-span-2">
            Systeemprompt
            <textarea
              value={genAIForm.system_prompt}
              onChange={(event) => updateGenAIField("system_prompt", event.target.value)}
              rows={10}
              required
            />
          </label>
          <label>
            Website prompt
            <input
              type="text"
              value={genAIForm.website_prompt}
              onChange={(event) => updateGenAIField("website_prompt", event.target.value)}
              minLength={5}
              required
            />
          </label>
          <label>
            Facebook prompt
            <input
              type="text"
              value={genAIForm.facebook_prompt}
              onChange={(event) => updateGenAIField("facebook_prompt", event.target.value)}
              minLength={5}
              required
            />
          </label>
          <label>
            Nieuwsbrief prompt
            <input
              type="text"
              value={genAIForm.newsletter_prompt}
              onChange={(event) => updateGenAIField("newsletter_prompt", event.target.value)}
              minLength={5}
              required
            />
          </label>
          <label>
            Tekstmodel
            <select
              value={genAIForm.text_model}
              onChange={(event) => updateGenAIField("text_model", event.target.value)}
            >
              {!textModelOptions.includes(genAIForm.text_model) && (
                <option value={genAIForm.text_model}>{genAIForm.text_model}</option>
              )}
              {textModelOptions.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </label>
          <label>
            Afbeeldingsmodel
            <select
              value={genAIForm.image_model}
              onChange={(event) => updateGenAIField("image_model", event.target.value)}
            >
              {!imageModelOptions.includes(genAIForm.image_model) && (
                <option value={genAIForm.image_model}>{genAIForm.image_model}</option>
              )}
              {imageModelOptions.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </label>
          <label>
            Transcriptiemodel
            <select
              value={genAIForm.whisper_model}
              onChange={(event) => updateGenAIField("whisper_model", event.target.value)}
            >
              {!transcriptionModelOptions.includes(genAIForm.whisper_model) && (
                <option value={genAIForm.whisper_model}>{genAIForm.whisper_model}</option>
              )}
              {transcriptionModelOptions.map((model) => (
                <option key={model} value={model}>
                  {model === "gpt-transcribe"
                    ? "GPT Transcribe — nieuwste kwaliteitsmodel"
                    : model === "gpt-4o-mini-transcribe"
                    ? "GPT-4o mini Transcribe — aanbevolen"
                    : model === "gpt-4o-transcribe"
                      ? "GPT-4o Transcribe — hoogste kwaliteit"
                      : model === "whisper-1"
                        ? "Whisper-1 — ouder model"
                        : model}
                </option>
              ))}
            </select>
          </label>
          <label>
            Whisper-taal
            <input
              type="text"
              value={genAIForm.whisper_language}
              onChange={(event) => updateGenAIField("whisper_language", event.target.value)}
              minLength={2}
              maxLength={20}
              required
            />
          </label>
          <label>
            OpenAI API key {genAIConfigQuery.data?.has_api_key ? "(ingesteld)" : "(niet ingesteld)"}
            <input
              type="password"
              value={genAIApiKey}
              onChange={(event) => setGenAIApiKey(event.target.value)}
              placeholder="Leeg laten om bestaande key te behouden"
            />
          </label>
          <label className="admin-checkbox-field">
            <input
              type="checkbox"
              checked={genAIForm.websearch_enabled}
              onChange={(event) =>
                updateGenAIField("websearch_enabled", event.target.checked)
              }
            />
            Websearch inschakelen (standaard uit)
          </label>
          <label>
            Max websearch resultaten
            <input
              type="number"
              min={1}
              max={10}
              value={genAIForm.websearch_max_results}
              onChange={(event) =>
                updateGenAIField(
                  "websearch_max_results",
                  Math.max(1, Math.min(10, Number(event.target.value) || 1))
                )
              }
              required
            />
          </label>
          <div className="admin-account-actions">
            <button
              type="submit"
              disabled={
                updateGenAIMutation.isPending ||
                genAIForm.system_prompt.trim().length < 10 ||
                genAIForm.website_prompt.trim().length < 5 ||
                genAIForm.facebook_prompt.trim().length < 5 ||
                genAIForm.newsletter_prompt.trim().length < 5 ||
                genAIForm.whisper_model.trim().length < 2 ||
                genAIForm.whisper_language.trim().length < 2
              }
            >
              GenAI-config opslaan
            </button>
          </div>
        </form>
      )}
      </div>

      <div hidden={activeAdminTab !== "scheduler"}>
        <h2>Scheduler</h2>
        <AdminQueryStatus resource="Scheduler-overzicht" isLoading={schedulerQuery.isLoading} isError={schedulerQuery.isError} onRetry={() => void schedulerQuery.refetch()} />
        {schedulerQuery.data && (
          <div className="scheduler-grid">
            <article className="panel">
              <h3>Recent gedraaid</h3>
              <div className="table-wrap">
                <ResponsiveTable>
                  <thead>
                    <ResponsiveRow>
                      <th>Taak</th>
                      <th>Status</th>
                      <th>Gepland voor</th>
                    </ResponsiveRow>
                  </thead>
                  <tbody>
                    {schedulerQuery.data.recent_runs.slice(0, 8).map((run) => (
                      <ResponsiveRow key={run.schedule_id}>
                        <td>{run.topic_subject}</td>
                        <td>{run.status}</td>
                        <td>{formatAmsterdamDateTime(run.scheduled_for)}</td>
                      </ResponsiveRow>
                    ))}
                  </tbody>
                </ResponsiveTable>
              </div>
            </article>
            <article className="panel">
              <h3>Komende planning</h3>
              <div className="table-wrap">
                <ResponsiveTable>
                  <thead>
                    <ResponsiveRow>
                      <th>Taak</th>
                      <th>Status</th>
                      <th>Volgende run</th>
                    </ResponsiveRow>
                  </thead>
                  <tbody>
                    {schedulerQuery.data.upcoming_runs.slice(0, 8).map((run) => (
                      <ResponsiveRow key={run.schedule_id}>
                        <td>{run.topic_subject}</td>
                        <td>{run.status}</td>
                        <td>{formatAmsterdamDateTime(run.scheduled_for)}</td>
                      </ResponsiveRow>
                    ))}
                  </tbody>
                </ResponsiveTable>
              </div>
            </article>
          </div>
        )}
      </div>

      {activeAdminTab === "workHoursHistory" && <WorkHoursHistoryAdminTab />}

      {activeAdminTab === "workHoursAudit" && <WorkHoursAuditAdminTab />}

      <div hidden={activeAdminTab !== "activity"}>
        <header className="admin-users-header">
          <h2>Admin log</h2>
          <p className="muted">De laatste 40 beheeracties en systeemevents, nieuwste eerst. Ververst elke 30 seconden.</p>
        </header>
        <AdminQueryStatus resource="Admin log" isLoading={adminActivityQuery.isLoading} isError={adminActivityQuery.isError} onRetry={() => void adminActivityQuery.refetch()} />
        <AdminActivityLog items={adminActivityQuery.data ?? []} />
      </div>
    </section>
  );
}

function SettingsPage({
  user,
  avatarUrl,
  displayName,
  isLoading,
  hasError,
  onUserUpdated,
  onAvatarUpdated
}: {
  user: CurrentUser | undefined;
  avatarUrl: string | null;
  displayName: string;
  isLoading: boolean;
  hasError: boolean;
  onUserUpdated: (user: CurrentUser) => void;
  onAvatarUpdated: () => void;
}) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [theme, setTheme] = useState<ThemePreference>("system");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordFeedback, setPasswordFeedback] = useState<string | null>(null);
  const [cropSource, setCropSource] = useState<string | null>(null);
  const [cropZoom, setCropZoom] = useState(1);
  const [cropOffsetX, setCropOffsetX] = useState(0);
  const [cropOffsetY, setCropOffsetY] = useState(0);
  const [avatarFeedback, setAvatarFeedback] = useState<string | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);

  useEffect(() => {
    if (!user) {
      return;
    }
    setFullName(user.full_name ?? "");
    setEmail(user.email ?? "");
    setTheme(user.theme_preference);
  }, [user]);

  const saveMutation = useMutation({
    mutationFn: () =>
      updateCurrentUser({
        full_name: fullName.trim() || null,
        email: email.trim() || null,
        theme_preference: theme
      }),
    onSuccess: (updated) => {
      onUserUpdated(updated);
      setFullName(updated.full_name ?? "");
      setEmail(updated.email ?? "");
      setTheme(updated.theme_preference);
      setFeedback("Instellingen opgeslagen.");
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("Email already in use")) {
        setFeedback("Dit e-mailadres is al gekoppeld aan een andere gebruiker.");
        return;
      }
      if (message.toLowerCase().includes("invalid email format")) {
        setFeedback("Het e-mailadres heeft geen geldig formaat.");
        return;
      }
      setFeedback("Opslaan mislukt. Probeer het opnieuw.");
    }
  });

  const passwordMutation = useMutation({
    mutationFn: () =>
      changeCurrentUserPassword({
        current_password: currentPassword,
        new_password: newPassword
      }),
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordFeedback("Wachtwoord succesvol gewijzigd.");
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("Current password is incorrect")) {
        setPasswordFeedback("Huidig wachtwoord is onjuist.");
        return;
      }
      setPasswordFeedback("Wachtwoord wijzigen mislukt. Probeer het opnieuw.");
    }
  });

  const avatarMutation = useMutation({
    mutationFn: (file: Blob) => uploadCurrentUserAvatar(file),
    onSuccess: (updated) => {
      onUserUpdated(updated);
      onAvatarUpdated();
      setAvatarFeedback("Profielfoto opgeslagen.");
      setCropSource(null);
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("Avatar file too large")) {
        setAvatarFeedback("Bestand is te groot. Gebruik maximaal 5 MB.");
        return;
      }
      if (message.includes("Avatar must be a PNG image")) {
        setAvatarFeedback("Uploaden mislukt. Probeer opnieuw na het bijsnijden.");
        return;
      }
      setAvatarFeedback("Profielfoto opslaan mislukt. Probeer het opnieuw.");
    }
  });

  function resetCropState() {
    setCropZoom(1);
    setCropOffsetX(0);
    setCropOffsetY(0);
    dragStartRef.current = null;
  }

  function startDrag(clientX: number, clientY: number) {
    dragStartRef.current = {
      x: clientX,
      y: clientY,
      offsetX: cropOffsetX,
      offsetY: cropOffsetY
    };
  }

  function moveDrag(clientX: number, clientY: number) {
    if (!dragStartRef.current) {
      return;
    }
    const deltaX = clientX - dragStartRef.current.x;
    const deltaY = clientY - dragStartRef.current.y;
    setCropOffsetX(clamp(dragStartRef.current.offsetX + deltaX, -120, 120));
    setCropOffsetY(clamp(dragStartRef.current.offsetY + deltaY, -120, 120));
  }

  function endDrag() {
    dragStartRef.current = null;
  }

  function onAvatarFileSelected(file: File | null) {
    if (!file) {
      return;
    }
    setAvatarFeedback(null);
    const reader = new FileReader();
    reader.onload = () => {
      setCropSource(typeof reader.result === "string" ? reader.result : null);
      resetCropState();
    };
    reader.onerror = () => {
      setAvatarFeedback("Kon het gekozen bestand niet lezen.");
    };
    reader.readAsDataURL(file);
  }

  async function saveAvatarCrop() {
    if (!cropSource) {
      return;
    }
    setAvatarFeedback(null);
    const blob = await createCircularAvatarPng(cropSource, cropZoom, cropOffsetX, cropOffsetY);
    avatarMutation.mutate(blob);
  }

  if (isLoading) {
    return (
      <section className="panel">
        <h1>Settings</h1>
        <p>Laden...</p>
      </section>
    );
  }

  if (hasError || !user) {
    return (
      <section className="panel">
        <h1>Settings</h1>
        <p>Kon gebruikersinstellingen niet laden.</p>
      </section>
    );
  }

  return (
    <section className="panel panel-grid settings-grid">
      <article>
        <h1>Settings</h1>
        <p className="muted">Werk hier je profiel en thema-voorkeur bij.</p>

        <section className="avatar-section">
          <h2>Profielfoto</h2>
          <div className="avatar-preview-row">
            {avatarUrl ? (
              <img src={avatarUrl} alt="Huidige profielfoto" className="avatar avatar-large" />
            ) : (
              <span aria-hidden="true" className="avatar avatar-large avatar-fallback">
                {initialsForName(displayName)}
              </span>
            )}
            <label className="avatar-upload-label">
              Kies foto
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => onAvatarFileSelected(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
          <p className="muted">Na kiezen kun je de foto rond bijsnijden. Het resultaat wordt als PNG opgeslagen.</p>
          {avatarFeedback && (
            <p
              role="status"
              className={avatarFeedback.includes("mislukt") || avatarFeedback.includes("te groot") ? "error" : "success"}
            >
              {avatarFeedback}
            </p>
          )}
        </section>

        <form
          className="settings-form"
          onSubmit={(e) => {
            e.preventDefault();
            setFeedback(null);
            saveMutation.mutate();
          }}
        >
          <label>
            Volledige naam
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Bijv. Jan Jansen" />
          </label>
          <label>
            E-mailadres
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="naam@organisatie.nl"
              inputMode="email"
            />
          </label>
          <label>
            Thema
            <select value={theme} onChange={(e) => setTheme(e.target.value as ThemePreference)}>
              <option value="system">Systeem volgen</option>
              <option value="light">Licht</option>
              <option value="dark">Donker</option>
            </select>
          </label>
          <button type="submit" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? "Opslaan..." : "Opslaan"}
          </button>
          {feedback && (
            <p role="status" className={feedback.includes("mislukt") || feedback.includes("geldig") || feedback.includes("al gekoppeld") ? "error" : "success"}>
              {feedback}
            </p>
          )}
        </form>

        <BoardMcpKeys key={user.id} userId={user.id} />

        <h2>Wachtwoord wijzigen</h2>
        <form
          className="settings-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (newPassword !== confirmPassword) {
              setPasswordFeedback("Nieuw wachtwoord en herhaling komen niet overeen.");
              return;
            }
            setPasswordFeedback(null);
            passwordMutation.mutate();
          }}
        >
          <label>
            Huidig wachtwoord
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
              minLength={4}
              required
            />
          </label>
          <label>
            Nieuw wachtwoord
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              minLength={4}
              required
            />
          </label>
          <label>
            Herhaal nieuw wachtwoord
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              minLength={4}
              required
            />
          </label>
          <button type="submit" disabled={passwordMutation.isPending}>
            {passwordMutation.isPending ? "Wijzigen..." : "Wachtwoord wijzigen"}
          </button>
          {passwordFeedback && (
            <p
              role="status"
              className={
                passwordFeedback.includes("mislukt") ||
                passwordFeedback.includes("onjuist") ||
                passwordFeedback.includes("niet overeen")
                  ? "error"
                  : "success"
              }
            >
              {passwordFeedback}
            </p>
          )}
        </form>

        {cropSource && (
          <div className="cropper-overlay" role="dialog" aria-modal="true" aria-label="Profielfoto bijsnijden">
            <div className="cropper-card">
              <h2>Profielfoto bijsnijden</h2>
              <div className="cropper-preview-shell">
                <div className="cropper-preview-circle">
                  <img
                    src={cropSource}
                    alt="Crop preview"
                    draggable={false}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      startDrag(e.clientX, e.clientY);
                    }}
                    onMouseMove={(e) => {
                      if (!dragStartRef.current) {
                        return;
                      }
                      moveDrag(e.clientX, e.clientY);
                    }}
                    onMouseUp={endDrag}
                    onMouseLeave={endDrag}
                    onTouchStart={(e) => {
                      const touch = e.touches[0];
                      if (!touch) {
                        return;
                      }
                      startDrag(touch.clientX, touch.clientY);
                    }}
                    onTouchMove={(e) => {
                      const touch = e.touches[0];
                      if (!touch) {
                        return;
                      }
                      moveDrag(touch.clientX, touch.clientY);
                    }}
                    onTouchEnd={endDrag}
                    style={{
                      transform: `translate(${cropOffsetX}px, ${cropOffsetY}px) scale(${cropZoom})`
                    }}
                  />
                </div>
              </div>
              <label>
                Zoom
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.01}
                  value={cropZoom}
                  onChange={(e) => setCropZoom(Number(e.target.value))}
                />
              </label>
              <label>
                Horizontaal
                <input
                  type="range"
                  min={-120}
                  max={120}
                  step={1}
                  value={cropOffsetX}
                  onChange={(e) => setCropOffsetX(Number(e.target.value))}
                />
              </label>
              <label>
                Verticaal
                <input
                  type="range"
                  min={-120}
                  max={120}
                  step={1}
                  value={cropOffsetY}
                  onChange={(e) => setCropOffsetY(Number(e.target.value))}
                />
              </label>
              <div className="cropper-actions">
                <button
                  type="button"
                  onClick={() => {
                    setCropSource(null);
                    resetCropState();
                  }}
                >
                  Annuleren
                </button>
                <button type="button" onClick={saveAvatarCrop} disabled={avatarMutation.isPending}>
                  {avatarMutation.isPending ? "Opslaan..." : "Ronde foto opslaan"}
                </button>
              </div>
            </div>
          </div>
        )}
      </article>

      <article>
        <h2>Aanbevolen extra instellingen</h2>
        <ul>
          <li>Notificatievoorkeuren voor Telegram en e-mailmeldingen.</li>
          <li>Standaard publicatiekanaal bij handmatig publiceren.</li>
          <li>Standaard planningstijd en tijdzone voor nieuwe berichten.</li>
          <li>Voorkeur voor schrijfstijl of tone-of-voice per gebruiker.</li>
        </ul>
      </article>
    </section>
  );
}

function initialsForName(value: string): string {
  const parts = value
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

async function createCircularAvatarPng(
  source: string,
  zoom: number,
  offsetX: number,
  offsetY: number
): Promise<Blob> {
  const image = await loadImage(source);
  const outputSize = 512;
  const previewSize = 260;
  const offsetScale = outputSize / previewSize;

  const canvas = document.createElement("canvas");
  canvas.width = outputSize;
  canvas.height = outputSize;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Canvas context unavailable");
  }

  const baseScale = Math.max(outputSize / image.width, outputSize / image.height);
  const finalScale = baseScale * zoom;
  const drawWidth = image.width * finalScale;
  const drawHeight = image.height * finalScale;
  const drawX = (outputSize - drawWidth) / 2 + offsetX * offsetScale;
  const drawY = (outputSize - drawHeight) / 2 + offsetY * offsetScale;

  context.clearRect(0, 0, outputSize, outputSize);
  context.save();
  context.beginPath();
  context.arc(outputSize / 2, outputSize / 2, outputSize / 2, 0, Math.PI * 2);
  context.closePath();
  context.clip();
  context.drawImage(image, drawX, drawY, drawWidth, drawHeight);
  context.restore();

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Avatar rendering failed"));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Image load failed"));
    image.src = source;
  });
}
