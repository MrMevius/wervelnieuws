import { resolveApiBase } from "./baseUrl";

const API_BASE = resolveApiBase(import.meta.env.VITE_API_BASE_URL, window.location, import.meta.env.DEV);

export type Topic = {
  id: string;
  title: string;
  subject: string;
  theme: string;
  project_id: string;
  project_name: string;
  editorial_notes: string;
  text_feedback?: string;
  image_feedback?: string;
  planning_at: string | null;
  workflow_state: string;
  is_archived: boolean;
  target_channels: string[];
};

export type TopicImportResult = {
  created: number;
  failed: number;
  errors: Array<{ line: number; error: string }>;
};

export type Note = { id: string; note: string };
export type SourceDocument = {
  id: string;
  filename: string;
  parent_source_document_id: string | null;
  doc_type: string;
  status: string;
  duration_seconds: number | null;
  transcription_status: string;
  transcription_attempts: number;
  extraction_error: string;
  transcription_error: string;
  transcription_text: string;
  transcription_model: string;
  transcription_language: string;
  speaker_labels_json: string;
  transcript_document_id: string | null;
  created_at: string;
};

export type ContentVersion = {
  id: string;
  topic_id: string;
  version_number: number;
  title: string;
  slug: string;
  article_body: string;
  summary: string;
  source_trace_json: string;
  source_trace: SourceTraceHit[];
  generated_image_id: string | null;
  is_current: boolean;
  is_published: boolean;
  created_at: string;
};

export type ContentChannelVariant = {
  id: string;
  content_version_id: string;
  topic_id: string;
  channel: "website" | "facebook" | "newsletter";
  title: string;
  article_body: string;
  summary: string;
  generated_image_id: string | null;
  generated_image_path: string | null;
  approval_state: "pending" | "approved" | "rejected";
  text_approval_state?: "pending" | "approved" | "rejected";
  image_approval_state?: "pending" | "approved" | "rejected";
  approved_by_user_id: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
};

export type SourceTraceHit = {
  source: string;
  source_type: string;
  chunk_id: string;
  chunk_index: string;
  text: string;
  document_id: string;
  document_name: string;
  topic_id: string;
  project_id: string;
  project_name: string;
  relevance_score?: number | null;
};

export type ChannelStatus = {
  channel: string;
  state: string;
  external_id: string;
  error_message: string;
  created_at: string;
  updated_at: string;
};

export type CurrentSchedule = {
  schedule_id: string;
  topic_id: string;
  content_version_id: string;
  scheduled_for: string;
  status: string;
  created_at: string;
  updated_at: string;
};

export type AuditEvent = {
  id: string;
  topic_id: string | null;
  actor_user_id: string | null;
  event_type: string;
  details_json: string;
  created_at: string;
};

export type RetryJob = {
  id: string;
  topic_id: string;
  flow_name: string;
  error_type: string;
  error_message: string;
  attempt: number;
  max_attempts: number;
  status: string;
  next_run_at: string;
};

export type SchedulerRecentRun = {
  schedule_id: string;
  topic_id: string;
  topic_subject: string;
  content_version_id: string;
  scheduled_for: string;
  status: string;
  updated_at: string;
};

export type SchedulerUpcomingRun = {
  schedule_id: string;
  topic_id: string;
  topic_subject: string;
  content_version_id: string;
  scheduled_for: string;
  status: string;
};

export type SchedulerRetryJob = {
  id: string;
  topic_id: string;
  topic_subject: string;
  flow_name: string;
  status: string;
  attempt: number;
  max_attempts: number;
  next_run_at: string;
  error_type: string;
  error_message: string;
};

export type SchedulerOverview = {
  generated_at: string;
  recent_runs: SchedulerRecentRun[];
  upcoming_runs: SchedulerUpcomingRun[];
  retry_jobs: SchedulerRetryJob[];
};

export type CurrentUser = {
  id: string;
  username: string;
  full_name: string | null;
  email: string | null;
  is_admin: boolean;
  theme_preference: "light" | "dark" | "system";
  has_avatar: boolean;
};

export type AdminUser = {
  id: string;
  username: string;
  full_name: string | null;
  email: string | null;
  is_admin: boolean;
  is_active: boolean;
  has_avatar?: boolean;
  mfa_enabled?: boolean;
  avatar_url?: string | null;
};

export type UpdateAdminUserProfilePayload = {
  full_name: string | null;
  email: string | null;
};

export type Project = {
  id: string;
  name: string;
  is_active: boolean;
  is_visible_in_boards: boolean;
  is_visible_in_work_hours: boolean;
  is_visible_in_participation: boolean;
};

export type BoardProjectSummary = {
  id: string;
  name: string;
  description: string;
  invited_user_ids: string[];
  card_count: number;
  last_activity_at: string | null;
};

export type BoardRightsUser = AdminUser;

export type BoardRightsOverview = {
  users: BoardRightsUser[];
  projects: BoardProjectSummary[];
};

export type BoardRecording = {
  id: string;
  uploaded_by_user_id?: string | null;
  uploaded_by_username?: string | null;
  uploaded_by_display_name?: string | null;
  uploaded_by_avatar_user_id?: string | null;
  filename: string;
  file_path: string;
  duration?: number | null;
  recorded_at: string;
  processing_status?: "queued" | "transcribing" | "summarizing" | "posting" | "done" | "failed" | null;
  processing_error?: string | null;
  transcription_status: "pending" | "done" | "failed";
  transcription_text: string;
  mime_type: string;
  size_bytes?: number | null;
  created_at: string;
  download_url: string;
};

export type BoardCard = {
  id: string;
  project_id: string;
  title: string;
  description: string;
  column: "todo" | "doing" | "done";
  urgency: "normal" | "urgent";
  position: number;
  is_archived?: boolean;
  is_trello_import?: boolean;
  created_at?: string | null;
  created_by_user_id?: string | null;
  created_by_username?: string | null;
  created_by_display_name?: string | null;
  assignments: Array<{ id: string; user_id: string; username: string; user_display_name: string; has_avatar?: boolean; avatar_url?: string | null }>;
  updates_count: number;
  recordings_count: number;
  attachments_count: number;
  last_activity_at?: string | null;
};

export type BoardAccessUser = {
  id: string;
  username: string;
  full_name: string | null;
  is_admin: boolean;
  is_active: boolean;
  has_avatar?: boolean;
};

export type BoardProjectDetail = {
  project_id: string;
  project_name: string;
  invited_user_ids: string[];
  access_users: BoardAccessUser[];
  cards: BoardCard[];
  archived_cards: BoardCard[];
  is_read_only?: boolean;
};

export type BoardTrelloImportResult = {
  imported: Array<{ source_id: string | null; title: string; reason: string | null }>;
  skipped: Array<{ source_id: string | null; title: string; reason: string | null }>;
  failed: Array<{ source_id: string | null; title: string; reason: string | null }>;
  not_selected_count: number;
};

export type BoardRecycleBinCard = BoardCard & {
  project_name: string;
  deleted_at: string;
  deleted_by_user_id: string | null;
  deleted_by_username: string | null;
  deleted_by_display_name: string | null;
};

export type BoardCardDetail = {
  card: BoardCard;
  updates: Array<{ id: string; author_user_id: string; author_username: string; author_display_name: string; author_avatar_user_id?: string | null; message: string; image_url: string | null; edited_from_update_id: string | null; recording?: BoardRecording | null; created_at: string }>;
  recordings: BoardRecording[];
  attachments: Array<{
    id: string;
    uploaded_by_user_id: string;
    uploaded_by_username?: string | null;
    uploaded_by_display_name?: string | null;
    filename: string;
    mime_type: string;
    size_bytes: number;
    created_at: string;
    download_url: string;
  }>;
};

export type AdminTheme = {
  id: string;
  name: string;
  is_active: boolean;
};

export type TopicThemeOption = {
  id: string;
  name: string;
};

export type AdminScheduleTemplate = {
  id: string;
  label: string;
  subject_template: string;
  theme: string;
  editorial_notes: string;
  planning_time: string;
};

export type AdminActivity = {
  id: string;
  event_type: string;
  topic_id: string | null;
  topic_subject: string | null;
  actor_user_id: string | null;
  actor_username: string;
  target_username?: string | null;
  created_at: string;
};

export type ActivityFeedItem = {
  id: string;
  event_type: string;
  topic_id: string | null;
  topic_subject: string | null;
  actor_user_id: string | null;
  actor_username: string;
  details_json: string;
  created_at: string;
};

export type NotificationFeedItem = {
  id: string;
  event_type: string;
  status: "success" | "error";
  topic_id: string | null;
  topic_subject: string | null;
  message: string;
  payload_json: string;
  delivery_attempts: number;
  delivered_at: string | null;
  last_error: string;
  created_at: string;
};

export type ActivityFeedFilters = {
  event_type?: string;
  topic?: string;
  period?: "24h" | "7d" | "30d" | "all";
  limit?: number;
};

export type NotificationFeedFilters = {
  event_type?: string;
  status?: "success" | "error";
  topic?: string;
  period?: "24h" | "7d" | "30d" | "all";
  limit?: number;
};

export type GenAIConfig = {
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
  has_api_key: boolean;
};

export type GenAIModelOptions = {
  text_models: string[];
  image_models: string[];
  transcription_models: string[];
};

export type UpdateGenAIConfigPayload = Partial<{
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
  openai_api_key: string;
}>;

export type DatabaseDocument = {
  id: string;
  filename: string;
  doc_type: string;
  status: string;
  extraction_error: string;
  size_bytes: number;
  project_id: string;
  project_name: string;
  uploaded_by_user_id: string;
  uploaded_by_username: string;
  created_at: string;
};

export type UploadProgressCallback = (progress: number) => void;

export type UpdateCurrentUserPayload = {
  full_name: string | null;
  email: string | null;
  theme_preference: "light" | "dark" | "system";
};

export type ChangePasswordPayload = {
  current_password: string;
  new_password: string;
};

export type ChangelogEntry = {
  version: string;
  date: string;
  title: string;
  highlights: string[];
};

export type AboutContent = {
  version: string;
  description: string;
  disclaimer: string;
  developed_by: string;
  changelog: ChangelogEntry[];
};

export type UiSettings = {
  wind_theme_enabled: boolean;
};

let token = "";

export function setToken(value: string) {
  token = value;
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const isFormData = init?.body instanceof FormData;
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {})
    }
  });
  if (!res.ok) {
    const error = new Error(await res.text()) as Error & { status: number };
    error.status = res.status;
    throw error;
  }
  return res.json() as Promise<T>;
}

export async function requestBlob(path: string, init?: RequestInit): Promise<Blob> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {})
    }
  });
  if (!res.ok) {
    throw new Error(await res.text());
  }
  return res.blob();
}

export type LoginChallenge = {
  mfa_required: true;
  setup: { secret: string; setup_token: string } | null;
};

export type LoginVerification = { code: string; setup_token?: string };

export function login(username: string, password: string, rememberMe = false, verification?: LoginVerification) {
  return request<LoginChallenge | { access_token: string; recovery_codes?: string[] }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password, remember_me: rememberMe, ...verification })
  });
}

export function logout() {
  return request<{ status: string }>("/auth/logout", {
    method: "POST"
  });
}

export function getCurrentUser() {
  return request<CurrentUser>("/auth/me");
}

export function updateCurrentUser(payload: UpdateCurrentUserPayload) {
  return request<CurrentUser>("/auth/me", {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export function changeCurrentUserPassword(payload: ChangePasswordPayload) {
  return request<{ status: string }>("/auth/me/password", {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export function uploadCurrentUserAvatar(file: Blob) {
  const fd = new FormData();
  fd.append("file", file, "avatar.png");
  return request<CurrentUser>("/auth/me/avatar", {
    method: "POST",
    body: fd
  });
}

export function getCurrentUserAvatarBlob() {
  return requestBlob("/auth/me/avatar");
}

export function getAboutContent() {
  return request<AboutContent>("/meta/about");
}

export function getUiSettings() {
  return request<UiSettings>("/meta/ui-settings");
}

export function listAdminUsers() {
  return request<AdminUser[]>("/admin/users");
}

export function getBoardUserAvatarUrl(userId: string) {
  return `${API_BASE}/boards/users/${encodeURIComponent(userId)}/avatar`;
}

export function createAdminUser(username: string, password: string) {
  return request<AdminUser>("/admin/users", {
    method: "POST",
    body: JSON.stringify({ username, password })
  });
}

export function updateAdminUser(userId: string, is_admin: boolean) {
  return request<AdminUser>(`/admin/users/${userId}`, {
    method: "PATCH",
    body: JSON.stringify({ is_admin })
  });
}

export function updateAdminUserProfile(userId: string, payload: UpdateAdminUserProfilePayload) {
  return request<AdminUser>(`/admin/users/${userId}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export function uploadAdminUserAvatar(userId: string, file: Blob) {
  const fd = new FormData();
  fd.append("file", file, "avatar.png");
  return request<AdminUser>(`/admin/users/${userId}/avatar`, {
    method: "POST",
    body: fd
  });
}

export function changeAdminUserPassword(userId: string, new_password: string) {
  return request<{ status: string }>(`/admin/users/${userId}/password`, {
    method: "PATCH",
    body: JSON.stringify({ new_password })
  });
}

export function resetAdminUserTwoFactor(userId: string, identityVerified: true) {
  return request<AdminUser>(`/admin/users/${encodeURIComponent(userId)}/2fa/reset`, {
    method: "POST",
    body: JSON.stringify({ identity_verified: identityVerified })
  });
}

export function updateAdminUserActive(userId: string, is_active: boolean) {
  return request<AdminUser>(`/admin/users/${userId}/active`, {
    method: "PATCH",
    body: JSON.stringify({ is_active })
  });
}

export function deleteAdminUser(userId: string) {
  return request<{ status: string }>(`/admin/users/${userId}`, {
    method: "DELETE"
  });
}

export function listAdminProjects() {
  return request<Project[]>("/admin/projects");
}

export function createAdminProject(payload: { name: string; is_visible_in_boards?: boolean; is_visible_in_work_hours?: boolean; is_visible_in_participation?: boolean }) {
  return request<Project>("/admin/projects", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export function updateAdminProject(projectId: string, payload: { name?: string; is_active?: boolean; is_visible_in_boards?: boolean; is_visible_in_work_hours?: boolean; is_visible_in_participation?: boolean }) {
  return request<Project>(`/admin/projects/${projectId}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export function listBoardProjects() {
  return request<BoardProjectSummary[]>("/boards/projects");
}

export function createBoardProject(payload: { name: string; description: string; invited_user_ids: string[] }) {
  return request<BoardProjectSummary>("/boards/projects", { method: "POST", body: JSON.stringify(payload) });
}

export function listBoardRights() {
  return request<BoardRightsOverview>("/boards/admin/rights");
}

export function updateBoardRights(projectId: string, payload: { invited_user_ids: string[] }) {
  return request<BoardProjectSummary>(`/boards/admin/projects/${projectId}/rights`, { method: "PATCH", body: JSON.stringify(payload) });
}

export function archiveBoardProject(projectId: string) {
  return request<BoardProjectSummary>(`/boards/admin/projects/${projectId}`, { method: "DELETE" });
}

export function searchBoardProject(projectId: string, query: string) {
  return request<{ card_ids: string[] }>(`/boards/projects/${projectId}/search?q=${encodeURIComponent(query)}`);
}

export function getBoardProject(projectId: string) {
  return request<BoardProjectDetail>(`/boards/projects/${projectId}`);
}

export function importTrelloBoard(projectId: string, file: File, selectedListIds: string[]) {
  const fd = new FormData();
  fd.append("file", file, file.name || "trello-export.json");
  fd.append("selected_list_ids", JSON.stringify(selectedListIds));
  return request<BoardTrelloImportResult>(`/boards/projects/${projectId}/import/trello`, { method: "POST", body: fd });
}

export function clearBoardCards(projectId: string) {
  return request<{ cleared: number }>(`/boards/projects/${projectId}/cards`, { method: "DELETE" });
}

export function downloadBoardJson(projectId: string) {
  return requestBlob(`/boards/projects/${projectId}/export.json`);
}

export function downloadBoardMarkdown(projectId: string) {
  return requestBlob(`/boards/projects/${projectId}/export-markdown.zip`);
}

export function createBoardCard(projectId: string, payload: { title: string; description: string; column: "todo" | "doing" | "done"; urgency: "normal" | "urgent"; assignment_user_ids: string[] }) {
  return request<BoardCard>(`/boards/projects/${projectId}/cards`, { method: "POST", body: JSON.stringify(payload) });
}

export function archiveBoardCard(cardId: string) {
  return request<BoardCard>(`/boards/cards/${cardId}/archive`, { method: "PATCH" });
}

export function restoreBoardCard(cardId: string) {
  return request<BoardCard>(`/boards/cards/${cardId}/restore`, { method: "PATCH" });
}

export function deleteBoardCard(cardId: string) {
  return request<{ status: string }>(`/boards/cards/${cardId}`, { method: "DELETE" });
}

export function listBoardRecycleBin() {
  return request<BoardRecycleBinCard[]>("/boards/admin/recycle-bin");
}

export function restoreDeletedBoardCard(cardId: string) {
  return request<BoardCard>(`/boards/admin/recycle-bin/${cardId}/restore`, { method: "PATCH" });
}

export function moveBoardCard(cardId: string, payload: { column: "todo" | "doing" | "done"; position: number }) {
  return request<BoardCard>(`/boards/cards/${cardId}/move`, { method: "PATCH", body: JSON.stringify(payload) });
}

export function updateBoardCardTitle(cardId: string, payload: { title: string }) {
  return request<BoardCard>(`/boards/cards/${cardId}/title`, { method: "PATCH", body: JSON.stringify(payload) });
}

export function updateBoardCardDescription(cardId: string, payload: { description: string }) {
  return request<BoardCard>(`/boards/cards/${cardId}/description`, { method: "PATCH", body: JSON.stringify(payload) });
}

export function updateBoardCardUrgency(cardId: string, payload: { urgency: "normal" | "urgent" }) {
  return request<BoardCard>(`/boards/cards/${cardId}/urgency`, { method: "PATCH", body: JSON.stringify(payload) });
}

export function updateBoardCardAssignments(cardId: string, assignment_user_ids: string[]) {
  return request<BoardCard>(`/boards/cards/${cardId}/assignments`, { method: "PATCH", body: JSON.stringify({ assignment_user_ids }) });
}

export function getBoardCard(cardId: string) {
  return request<BoardCardDetail>(`/boards/cards/${cardId}`);
}

export function postBoardCardUpdate(cardId: string, message: string, recordingId?: string | null) {
  return request<{ id: string }>(`/boards/cards/${cardId}/updates`, {
    method: "POST",
    body: JSON.stringify(recordingId ? { message, recording_id: recordingId } : { message })
  });
}

export function editBoardCardUpdate(cardId: string, updateId: string, payload: { message: string; remove_image?: boolean; image?: Blob | null }) {
  const fd = new FormData();
  fd.append("message", payload.message);
  if (payload.remove_image) fd.append("remove_image", "true");
  if (payload.image) fd.append("image", payload.image, "update-image.png");
  return request<{ id: string }>(`/boards/cards/${cardId}/updates/${updateId}`, { method: "PATCH", body: fd });
}

export function deleteBoardCardUpdate(cardId: string, updateId: string) {
  return request<{ status: string }>(`/boards/cards/${cardId}/updates/${updateId}`, { method: "DELETE" });
}

export function uploadBoardRecording(cardId: string, blob: Blob, duration?: number, requestId?: string) {
  const fd = new FormData();
  fd.append("file", blob, "opname.webm");
  if (requestId) {
    fd.append("auto_update", "true");
    fd.append("client_request_id", requestId);
  }
  if (typeof duration === "number" && Number.isFinite(duration) && duration > 0) {
    fd.append("duration", String(Math.round(duration)));
  }
  return request<BoardRecording>(`/boards/cards/${cardId}/recordings`, { method: "POST", body: fd });
}

export function retryBoardRecording(recordingId: string) {
  return request<BoardRecording>(`/boards/recordings/${encodeURIComponent(recordingId)}/retry`, { method: "POST" });
}

export function summarizeBoardRecording(recordingId: string) {
  return request<{ summary: string; transcript: string }>(`/boards/recordings/${encodeURIComponent(recordingId)}/summary`, { method: "POST" });
}

export function transcribeBoardRecording(recordingId: string) {
  return request<BoardRecording>(`/boards/recordings/${encodeURIComponent(recordingId)}/transcribe`, { method: "POST" });
}

export function transcribeBoardAudioChunk(blob: Blob) {
  const fd = new FormData();
  fd.append("file", blob, "live-dictaat.webm");
  return request<{ text: string }>("/boards/transcribe", { method: "POST", body: fd });
}

export function reviewBoardTranscript(text: string, allowContentChanges = false) {
  return request<{ text: string }>("/boards/transcribe/review", {
    method: "POST",
    body: JSON.stringify({ text, allow_content_changes: allowContentChanges })
  });
}

export function suggestBoardCardTitle(description: string) {
  return request<{ title: string }>("/boards/title-suggestion", {
    method: "POST",
    body: JSON.stringify({ description })
  });
}

export function uploadBoardCardAttachment(cardId: string, file: File) {
  const fd = new FormData();
  fd.append("file", file, file.name || "bijlage");
  return request<{ id: string }>(`/boards/cards/${cardId}/attachments`, { method: "POST", body: fd });
}

export function deleteBoardCardAttachment(cardId: string, attachmentId: string) {
  return request<{ status: string }>(`/boards/cards/${cardId}/attachments/${attachmentId}`, { method: "DELETE" });
}

export function getAdminGenAIConfig() {
  return request<GenAIConfig>("/admin/genai-config");
}

export function getAdminGenAIModelOptions() {
  return request<GenAIModelOptions>("/admin/genai-model-options");
}

export function getAdminUiSettings() {
  return request<UiSettings>("/admin/ui-settings");
}

export function updateAdminUiSettings(payload: UiSettings) {
  return request<UiSettings>("/admin/ui-settings", {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export function updateAdminGenAIConfig(payload: UpdateGenAIConfigPayload) {
  return request<GenAIConfig>("/admin/genai-config", {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export function listTopicDocuments(topicId: string) {
  return request<SourceDocument[]>(`/topics/${topicId}/documents`);
}

export function uploadTopicDocument(topicId: string, file: File, durationSeconds?: number) {
  const fd = new FormData();
  fd.append("file", file);
  if (typeof durationSeconds === "number") {
    fd.append("duration_seconds", String(durationSeconds));
  }
  return request<SourceDocument>(`/topics/${topicId}/documents`, {
    method: "POST",
    body: fd
  });
}

export function retryTopicDocumentTranscription(topicId: string, documentId: string) {
  return request<SourceDocument>(`/topics/${topicId}/documents/${documentId}/retry-transcription`, {
    method: "POST"
  });
}

export function listDatabaseProjects() {
  return request<Project[]>("/database/projects");
}

export function listDatabaseDocuments(projectId?: string) {
  const suffix = projectId ? `?project_id=${encodeURIComponent(projectId)}` : "";
  return request<DatabaseDocument[]>(`/database/documents${suffix}`);
}

export function uploadDatabaseDocument(projectId: string, file: File) {
  const fd = new FormData();
  fd.append("project_id", projectId);
  fd.append("file", file);
  return request<DatabaseDocument>("/database/documents", {
    method: "POST",
    body: fd
  });
}

export function uploadDatabaseDocumentWithProgress(
  projectId: string,
  file: File,
  onProgress: UploadProgressCallback
) {
  const fd = new FormData();
  fd.append("project_id", projectId);
  fd.append("file", file);
  return new Promise<DatabaseDocument>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}/database/documents`);
    xhr.withCredentials = true;
    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total === 0) {
        return;
      }
      const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
      onProgress(pct);
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as DatabaseDocument;
          onProgress(100);
          resolve(parsed);
        } catch {
          reject(new Error("Invalid upload response"));
        }
        return;
      }
      reject(new Error(xhr.responseText || "Upload failed"));
    };

    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.send(fd);
  });
}

export function deleteDatabaseDocument(documentId: string) {
  return request<{ status: string }>(`/database/documents/${documentId}`, {
    method: "DELETE"
  });
}

export function bulkDeleteDatabaseDocuments(documentIds: string[]) {
  return request<{ status: string; affected: number }>("/database/documents/bulk/delete", {
    method: "POST",
    body: JSON.stringify({ document_ids: documentIds })
  });
}

export function bulkMoveDatabaseDocuments(documentIds: string[], targetProjectId: string) {
  return request<{ status: string; affected: number }>("/database/documents/bulk/move", {
    method: "POST",
    body: JSON.stringify({ document_ids: documentIds, target_project_id: targetProjectId })
  });
}

export function bulkCopyDatabaseDocuments(documentIds: string[], targetProjectId: string) {
  return request<{ status: string; affected: number }>("/database/documents/bulk/copy", {
    method: "POST",
    body: JSON.stringify({ document_ids: documentIds, target_project_id: targetProjectId })
  });
}

export function listTopics() {
  return request<Topic[]>("/topics");
}

export function listTopicThemes() {
  return request<TopicThemeOption[]>("/topics/themes");
}

export function listTopicScheduleTemplates() {
  return request<AdminScheduleTemplate[]>("/topics/schedule-templates");
}

export type CreateTopicPayload = {
  title: string;
  subject: string;
  theme: string;
  project_id: string;
  editorial_notes: string;
  text_feedback?: string;
  image_feedback?: string;
  planning_at: string | null;
  target_channels: string[];
};

export function createTopic(payload: CreateTopicPayload) {
  return request<Topic>("/topics", { method: "POST", body: JSON.stringify(payload) });
}

export function updateTopic(topicId: string, payload: Partial<CreateTopicPayload> & { workflow_state?: string }) {
  return request<Topic>(`/topics/${topicId}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export function deleteTopic(topicId: string) {
  return request<{ status: string }>(`/topics/${topicId}`, { method: "DELETE" });
}

export function importTopicsCsv(file: File) {
  const fd = new FormData();
  fd.append("file", file);
  return request<TopicImportResult>("/topics/import-csv", {
    method: "POST",
    body: fd
  });
}

export function triggerGeneration(topicId: string) {
  return request<{ version_id: string }>(`/content/${topicId}/generate`, { method: "POST" });
}

export function regenerateContent(topicId: string, channels: string[] = []) {
  return request<{ version_id: string }>(`/content/${topicId}/regenerate`, {
    method: "POST",
    body: JSON.stringify({ channels })
  });
}

export function listCurrentVariants(topicId: string) {
  return request<ContentChannelVariant[]>(`/content/${topicId}/variants/current`);
}

export function updateVariant(
  topicId: string,
  channel: ContentChannelVariant["channel"],
  payload: Pick<ContentChannelVariant, "title" | "article_body" | "summary">
) {
  return request<ContentChannelVariant>(`/content/${topicId}/variants/${channel}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export function approveVariant(topicId: string, channel: ContentChannelVariant["channel"]) {
  return request<ContentChannelVariant>(`/content/${topicId}/variants/${channel}/approve`, {
    method: "POST"
  });
}

export function approveVariantPart(
  topicId: string,
  channel: ContentChannelVariant["channel"],
  part: "text" | "image"
) {
  return request<ContentChannelVariant>(`/content/${topicId}/variants/${channel}/${part}/approve`, {
    method: "POST"
  });
}

export function rejectVariant(topicId: string, channel: ContentChannelVariant["channel"]) {
  return request<ContentChannelVariant>(`/content/${topicId}/variants/${channel}/reject`, {
    method: "POST"
  });
}

export function rejectVariantPart(
  topicId: string,
  channel: ContentChannelVariant["channel"],
  part: "text" | "image",
  note: string
) {
  return request<ContentChannelVariant>(`/content/${topicId}/variants/${channel}/${part}/reject`, {
    method: "POST",
    body: JSON.stringify({ note })
  });
}

export function listNotes(topicId: string) {
  return request<Note[]>(`/topics/${topicId}/notes`);
}

export function addNote(topicId: string, note: string) {
  return request<Note>(`/topics/${topicId}/notes`, {
    method: "POST",
    body: JSON.stringify({ note })
  });
}

export function listDocuments(topicId: string) {
  return request<SourceDocument[]>(`/topics/${topicId}/documents`);
}

export function uploadDocument(topicId: string, file: File) {
  const fd = new FormData();
  fd.append("file", file);
  return request<SourceDocument>(`/topics/${topicId}/documents`, {
    method: "POST",
    body: fd
  });
}

export function listVersions(topicId: string) {
  return request<ContentVersion[]>(`/content/${topicId}/versions`);
}

export function manualEdit(topicId: string, payload: Pick<ContentVersion, "title" | "slug" | "article_body" | "summary">) {
  return request<ContentVersion>(`/content/${topicId}/manual-edit`, {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export function rollbackVersion(topicId: string, versionId: string) {
  return request<{ status: string }>(`/content/${topicId}/rollback/${versionId}`, { method: "POST" });
}

export function approveTopic(topicId: string) {
  return request<{ status: string }>(`/content/${topicId}/approve`, { method: "POST" });
}

export type WorkHourProject = {
  id: string;
  display_name?: string;
  name?: string;
  description?: string;
  selectable?: boolean;
  is_active?: boolean;
  is_archived?: boolean;
  archived_at?: string | null;
  deleted_at?: string | null;
  row_version?: number;
};

export type WorkHourPost = {
  id: string;
  project_selection_key?: string;
  project_id?: string;
  display_name?: string;
  name?: string;
  description?: string;
  selectable?: boolean;
  is_active?: boolean;
  is_archived?: boolean;
  archived_at?: string | null;
  deleted_at?: string | null;
  row_version?: number;
};

export type WorkHourExternalPerson = {
  id: string;
  display_name: string;
  email?: string | null;
  note?: string;
  selectable?: boolean;
  is_active?: boolean;
  deleted_at?: string | null;
  row_version?: number;
};

export type WorkHourHistoricalIdentity = {
  id: string;
  display_name?: string;
  source_key?: string;
  snapshot_name?: string;
  snapshot_email?: string | null;
  snapshot_display_label?: string;
  linked_user_id?: string | null;
  linked_at?: string | null;
  selectable?: boolean;
  is_active?: boolean;
};

export type WorkHourEligibleUser = {
  id: string;
  display_name?: string;
  username?: string;
  full_name?: string | null;
  email?: string | null;
  selectable?: boolean;
};

export type WorkHourParticipant = {
  id: string;
  participant_kind?: "live_user" | "external_person" | "historical_identity";
  user_id?: string | null;
  external_person_id?: string | null;
  historical_identity_id?: string | null;
  display_name_snapshot: string;
  display_email_snapshot?: string | null;
  display_type_snapshot: string;
  /** User whose profile photo to show; null when there is no photo. */
  avatar_user_id?: string | null;
  sort_order: number;
};

export type WorkHourGroup = {
  id: string;
  work_date: string;
  start_time?: string | null;
  project_id: string;
  project_name: string;
  post_id: string | null;
  post_name: string;
  description: string;
  duration_minutes?: number;
  duration_half_hours: number | null;
  duration_hours: number;
  person_count: number;
  person_hours: number;
  row_version: number;
  deleted_at?: string | null;
  created_at?: string;
  updated_at?: string;
  participants: WorkHourParticipant[];
};

export type WorkHourTotals = {
  total_groups: number;
  total_people: number;
  total_duration_hours: number;
  total_person_hours: number;
};

export type WorkHourProjectTotal = {
  project_id: string;
  project_name: string;
  person_hours: number;
};

/** Registrations and person-hours per work month ("YYYY-MM") over the whole selection. */
export type WorkHourMonthTotal = {
  month: string;
  registrations: number;
  person_hours: number;
};

export type WorkHourSortKey = "work_date" | "name_person" | "type_person" | "project" | "post" | "duration_half_hours" | "created_at" | "updated_at";

export type WorkHourList = {
  items: WorkHourGroup[];
  total: number;
  page: number;
  page_size: number;
  sort_key: WorkHourSortKey;
  sort_direction: string;
  page_sizes: number[];
  totals: WorkHourTotals;
  /** Optional during a rolling backend deployment. */
  project_totals?: WorkHourProjectTotal[];
  /** Optional during a rolling backend deployment. */
  month_totals?: WorkHourMonthTotal[];
};

export type WorkHourQueryParams = {
  work_date?: string;
  project_id?: string;
  post_id?: string;
  participant_kind?: string;
  participant_query?: string;
  query?: string;
  include_deleted?: boolean;
  deleted_only?: boolean;
  page?: number;
  page_size?: number;
  sort_key?: WorkHourSortKey;
  sort_direction?: "asc" | "desc";
};

export function buildWorkHourQueryParams(params: WorkHourQueryParams) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  return search;
}

export type WorkHourMeta = {
  projects: WorkHourProject[];
  posts: WorkHourPost[];
  external_people: WorkHourExternalPerson[];
  historical_identities: WorkHourHistoricalIdentity[];
  eligible_users: WorkHourEligibleUser[];
  filter_projects?: WorkHourProject[];
  filter_posts?: WorkHourPost[];
  filter_participants?: string[];
  filter_dates?: string[];
  is_admin: boolean;
};

export function listWorkHoursMeta() {
  return request<WorkHourMeta>("/urenverantwoording/meta");
}

export function listWorkHourGroups(params: WorkHourQueryParams) {
  const search = buildWorkHourQueryParams(params);
  const suffix = search.toString() ? `?${search.toString()}` : "";
  return request<WorkHourList>(`/urenverantwoording/groepen${suffix}`);
}

export function createWorkHourGroup(payload: {
  work_date: string;
  start_time?: string | null;
  project_id: string;
  post_id?: string | null;
  description: string;
  duration_minutes?: number;
  duration_half_hours?: number;
  participants: Array<{
    participant_kind: "live_user" | "external_person" | "historical_identity";
    user_id?: string | null;
    external_person_id?: string | null;
    historical_identity_id?: string | null;
    display_name_snapshot: string;
    display_email_snapshot?: string | null;
    display_type_snapshot: string;
    sort_order?: number;
  }>;
  }) {
  return request<WorkHourGroup>("/urenverantwoording/groepen", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export function updateWorkHourGroup(groupId: string, payload: Omit<Partial<Parameters<typeof createWorkHourGroup>[0]>, "participants"> & {
  expected_row_version?: number;
  participants?: Array<{
    id?: string | null;
    participant_kind?: "live_user" | "external_person" | "historical_identity";
    user_id?: string | null;
    external_person_id?: string | null;
    historical_identity_id?: string | null;
    display_name_snapshot?: string;
    display_email_snapshot?: string | null;
    display_type_snapshot?: string;
    sort_order?: number;
  }>;
}) {
  return request<WorkHourGroup>(`/urenverantwoording/groepen/${groupId}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export function deleteWorkHourGroup(groupId: string, expectedRowVersion: number) {
  return request<{ status: string }>(`/urenverantwoording/groepen/${groupId}?expected_row_version=${expectedRowVersion}`, {
    method: "DELETE"
  });
}

export function restoreWorkHourGroup(groupId: string, expectedRowVersion: number) {
  return request<WorkHourGroup>(`/urenverantwoording/groepen/${groupId}/herstellen?expected_row_version=${expectedRowVersion}`, {
    method: "POST"
  });
}

export function createWorkExternalPerson(payload: { display_name: string; email?: string | null; note?: string; force_create?: boolean }) {
  return request<WorkHourExternalPerson>("/urenverantwoording/externe-personen", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export function updateWorkExternalPerson(personId: string, payload: { display_name?: string | null; email?: string | null; note?: string | null; expected_row_version?: number }) {
  return request<WorkHourExternalPerson>(`/urenverantwoording/externe-personen/${personId}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export function deactivateWorkExternalPerson(personId: string, expectedRowVersion: number) {
  return request<WorkHourExternalPerson>(`/urenverantwoording/externe-personen/${personId}/deactiveren?expected_row_version=${expectedRowVersion}`, { method: "POST" });
}

export function activateWorkExternalPerson(personId: string, expectedRowVersion: number) {
  return request<WorkHourExternalPerson>(`/urenverantwoording/externe-personen/${personId}/activeren?expected_row_version=${expectedRowVersion}`, { method: "POST" });
}

export function archiveWorkExternalPerson(personId: string, expectedRowVersion: number) {
  return request<WorkHourExternalPerson>(`/urenverantwoording/externe-personen/${personId}/archiveren?expected_row_version=${expectedRowVersion}`, { method: "POST" });
}

export function restoreWorkExternalPerson(personId: string, expectedRowVersion: number) {
  return request<WorkHourExternalPerson>(`/urenverantwoording/externe-personen/${personId}/herstellen?expected_row_version=${expectedRowVersion}`, { method: "POST" });
}

export function mergeWorkExternalPerson(personId: string, payload: { target_id: string; note?: string | null; expected_source_row_version?: number; expected_target_row_version?: number }) {
  return request<WorkHourExternalPerson>(`/urenverantwoording/externe-personen/${personId}/merge`, {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export function createWorkProject(payload: { name: string; description: string }) {
  return request<WorkHourProject>("/urenverantwoording/projecten", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export function updateWorkProject(projectId: string, payload: { name?: string; description?: string; expected_row_version?: number }) {
  return request<WorkHourProject>(`/urenverantwoording/projecten/${projectId}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export function archiveWorkProject(projectId: string, expectedRowVersion: number) {
  return request<WorkHourProject>(`/urenverantwoording/projecten/${projectId}/archiveren?expected_row_version=${expectedRowVersion}`, { method: "POST" });
}

export function restoreWorkProject(projectId: string, expectedRowVersion: number) {
  return request<WorkHourProject>(`/urenverantwoording/projecten/${projectId}/herstellen?expected_row_version=${expectedRowVersion}`, { method: "POST" });
}

export function deleteWorkProject(projectId: string, expectedRowVersion: number) {
  return request<{ status: string }>(`/urenverantwoording/projecten/${projectId}?expected_row_version=${expectedRowVersion}`, { method: "DELETE" });
}

export function createWorkPost(payload: { name: string; description: string; project_id?: string }) {
  return request<WorkHourPost>("/urenverantwoording/posten", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export function updateWorkPost(postId: string, payload: { name?: string; description?: string; expected_row_version?: number }) {
  return request<WorkHourPost>(`/urenverantwoording/posten/${postId}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export function archiveWorkPost(postId: string, expectedRowVersion: number) {
  return request<WorkHourPost>(`/urenverantwoording/posten/${postId}/archiveren?expected_row_version=${expectedRowVersion}`, { method: "POST" });
}

export function restoreWorkPost(postId: string, expectedRowVersion: number) {
  return request<WorkHourPost>(`/urenverantwoording/posten/${postId}/herstellen?expected_row_version=${expectedRowVersion}`, { method: "POST" });
}

export function deleteWorkPost(postId: string, expectedRowVersion: number) {
  return request<{ status: string }>(`/urenverantwoording/posten/${postId}?expected_row_version=${expectedRowVersion}`, { method: "DELETE" });
}

export function downloadWorkHoursCsv(params: WorkHourQueryParams) {
  const search = buildWorkHourQueryParams(params);
  const suffix = search.toString() ? `?${search.toString()}` : "";
  return requestBlob(`/urenverantwoording/export.csv${suffix}`);
}

export type WorkHoursAuditFilters = {
  actor?: string;
  action?: string;
  result?: string;
  method?: string;
  path?: string;
  from?: string;
  to?: string;
  page?: number;
  page_size?: 25 | 50 | 100;
};

export function listWorkHoursAudit(filters: WorkHoursAuditFilters = {}) {
  const search = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value) search.set(key, String(value));
  });
  const suffix = search.toString() ? `?${search.toString()}` : "";
  return request<{ items: Array<{ id: string; event_type: string; actor_user_id: string | null; actor_display_name: string; action: string; result: string; request_method: string; request_path: string; details_json: string; created_at: string; project_name?: string | null; post_name?: string | null }>; total: number; page: number; page_size: number }>(`/urenverantwoording/audit${suffix}`);
}

export function listWorkHoursAdminHistory(params: { page?: number; page_size?: 25 | 50 | 100; kind?: "post" | "external_person" | "historical_identity"; query?: string; sort_key?: "display_name" | "id"; sort_direction?: "asc" | "desc" } = {}) {
  const search = buildWorkHourQueryParams(params as WorkHourQueryParams);
  return request<{ items: Array<{ kind: "post" | "external_person" | "historical_identity"; id: string; display_name: string; row_version: number; linked_user_id?: string | null; deleted_at?: string | null }>; total: number; page: number; page_size: number }>(`/urenverantwoording/admin/history?${search.toString()}`);
}

export function listWorkHoursAdminMasterdata() {
  return request<{ projects: Required<WorkHourProject>[]; posts: Required<WorkHourPost>[]; external_people: Required<WorkHourExternalPerson>[] }>("/urenverantwoording/admin/masterdata");
}

export function relinkWorkHistoricalIdentity(identityId: string, linkedUserId: string, expectedRowVersion: number) {
  return request<WorkHourHistoricalIdentity>(`/urenverantwoording/historische-identiteiten/${identityId}/koppelen`, {
    method: "POST",
    body: JSON.stringify({ linked_user_id: linkedUserId, expected_row_version: expectedRowVersion })
  });
}

export function rejectTopic(topicId: string) {
  return request<{ status: string }>(`/content/${topicId}/reject`, { method: "POST" });
}

export function scheduleTopic(topicId: string, publishAt: string) {
  return request<{ schedule_id: string }>(`/content/${topicId}/schedule`, {
    method: "POST",
    body: JSON.stringify({ publish_at: publishAt })
  });
}

export function getCurrentSchedule(topicId: string) {
  return request<CurrentSchedule>(`/content/${topicId}/schedule/current`);
}

export function channelStatus(topicId: string) {
  return request<ChannelStatus[]>(`/content/${topicId}/channel-status`);
}

export function listRetryJobs() {
  return request<RetryJob[]>("/content/retry-jobs");
}

export function requeueRetryJob(jobId: string) {
  return request<{ status: string }>(`/content/retry-jobs/${jobId}/requeue`, { method: "POST" });
}

export function getSchedulerOverview() {
  return request<SchedulerOverview>("/content/scheduler/overview");
}

export function getGeneratedImageBlob(imageId: string) {
  return requestBlob(`/content/images/${imageId}`);
}

export function listActivityFeed(filters: ActivityFeedFilters = {}) {
  const params = new URLSearchParams();
  if (filters.event_type?.trim()) {
    params.set("event_type", filters.event_type.trim());
  }
  if (filters.topic?.trim()) {
    params.set("topic", filters.topic.trim());
  }
  if (filters.period) {
    params.set("period", filters.period);
  }
  if (typeof filters.limit === "number") {
    params.set("limit", String(filters.limit));
  }
  const suffix = params.size > 0 ? `?${params.toString()}` : "";
  return request<ActivityFeedItem[]>(`/content/activity${suffix}`);
}

export function listNotificationFeed(filters: NotificationFeedFilters = {}) {
  const params = new URLSearchParams();
  if (filters.event_type?.trim()) {
    params.set("event_type", filters.event_type.trim());
  }
  if (filters.status) {
    params.set("status", filters.status);
  }
  if (filters.topic?.trim()) {
    params.set("topic", filters.topic.trim());
  }
  if (filters.period) {
    params.set("period", filters.period);
  }
  if (typeof filters.limit === "number") {
    params.set("limit", String(filters.limit));
  }
  const suffix = params.size > 0 ? `?${params.toString()}` : "";
  return request<NotificationFeedItem[]>(`/content/notifications${suffix}`);
}

export function listAdminThemes() {
  return request<AdminTheme[]>("/admin/themes");
}

export function createAdminTheme(name: string) {
  return request<AdminTheme>("/admin/themes", {
    method: "POST",
    body: JSON.stringify({ name })
  });
}

export function updateAdminTheme(themeId: string, payload: Partial<Pick<AdminTheme, "name" | "is_active">>) {
  return request<AdminTheme>(`/admin/themes/${themeId}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export function listAdminScheduleTemplates() {
  return request<AdminScheduleTemplate[]>("/admin/schedule-templates");
}

export function listAdminActivity() {
  return request<AdminActivity[]>("/admin/activity");
}

export function listAuditEvents(topicId: string) {
  return request<AuditEvent[]>(`/topics/${topicId}/audit-events`);
}
