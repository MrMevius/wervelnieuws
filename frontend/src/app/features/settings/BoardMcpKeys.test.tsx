import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { createBoardMcpKey, listBoardMcpKeys, revokeBoardMcpKey } from "../../../lib/api/boardMcpKeys";
import { BoardMcpKeys } from "./BoardMcpKeys";

vi.mock("../../../lib/api/boardMcpKeys", () => ({
  listBoardMcpKeys: vi.fn(),
  createBoardMcpKey: vi.fn(),
  revokeBoardMcpKey: vi.fn()
}));

it("reveals a newly created key and hides it when revoked", async () => {
  const key = {
    id: "mcp-1",
    name: "Claude",
    created_at: "2026-12-15T12:00:00Z",
    expires_at: "2027-03-15T12:00:00Z"
  };
  vi.mocked(listBoardMcpKeys).mockResolvedValueOnce([]).mockResolvedValueOnce([key]).mockResolvedValue([]);
  vi.mocked(createBoardMcpKey).mockResolvedValue({ ...key, token: "wwmcp_test" });
  vi.mocked(revokeBoardMcpKey).mockResolvedValue({ status: "ok" });

  render(
    <QueryClientProvider client={new QueryClient()}>
      <BoardMcpKeys userId="user-1" />
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByText("MCP-sleutels"));
  await screen.findByText("Je hebt geen actieve MCP-sleutels.");
  fireEvent.change(screen.getByLabelText("Naam voor de sleutel"), { target: { value: "Claude" } });
  fireEvent.change(screen.getByLabelText("Code uit je authenticator-app"), { target: { value: "012345" } });
  fireEvent.click(screen.getByRole("button", { name: "MCP-sleutel aanmaken" }));
  expect(await screen.findByLabelText("Nieuwe MCP-sleutel")).toHaveValue("wwmcp_test");
  expect(createBoardMcpKey).toHaveBeenCalledWith("Claude", "012345");
  fireEvent.click(await screen.findByRole("button", { name: "Sleutel Claude intrekken" }));
  await waitFor(() => expect(screen.queryByLabelText("Nieuwe MCP-sleutel")).toBeNull());
  expect(revokeBoardMcpKey).toHaveBeenCalledWith("mcp-1");
});
