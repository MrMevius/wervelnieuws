import { request } from "./client";

type BoardMcpKey = {
  id: string;
  name: string;
  created_at: string;
  expires_at: string;
};

const PATH = "/auth/me/mcp-keys";

export function listBoardMcpKeys() {
  return request<BoardMcpKey[]>(PATH);
}

export function createBoardMcpKey(name: string, code: string) {
  return request<BoardMcpKey & { token: string }>(PATH, {
    method: "POST",
    body: JSON.stringify({ name, code })
  });
}

export function revokeBoardMcpKey(id: string) {
  return request<{ status: string }>(`${PATH}/${encodeURIComponent(id)}/revoke`, { method: "POST" });
}
