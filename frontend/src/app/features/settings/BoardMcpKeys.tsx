import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { createBoardMcpKey, listBoardMcpKeys, revokeBoardMcpKey } from "../../../lib/api/boardMcpKeys";

const date = new Intl.DateTimeFormat("nl-NL", { dateStyle: "long", timeZone: "Europe/Amsterdam" });

export function BoardMcpKeys({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);

  return (
    <details className="settings-mcp" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>MCP-sleutels</summary>
      {open && <BoardMcpKeySettings key={userId} userId={userId} />}
    </details>
  );
}

function BoardMcpKeySettings({ userId }: { userId: string }) {
  const keys = useQuery({ queryKey: ["board-mcp-keys", userId], queryFn: listBoardMcpKeys });
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [created, setCreated] = useState<{ id: string; token: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setCreated(null);
    setError("");
    setFeedback("");
    setCode("");
    try {
      const { id, token } = await createBoardMcpKey(name.trim(), code);
      setCreated({ id, token });
      setName("");
      void keys.refetch();
    } catch (problem) {
      const status = (problem as { status?: number }).status;
      if (status === 400) {
        setError("Ongeldige of al gebruikte code. Wacht zo nodig op de volgende code.");
      } else if (status === 429) {
        setError("Te veel pogingen. Wacht even en probeer opnieuw.");
      } else {
        setError("Sleutel aanmaken mislukt. Probeer het opnieuw.");
      }
    } finally {
      setPending(false);
    }
  }

  async function revoke(id: string) {
    if (pending) return;
    setPending(true);
    setError("");
    setFeedback("");
    try {
      await revokeBoardMcpKey(id);
      if (created?.id === id) setCreated(null);
      setFeedback("MCP-sleutel ingetrokken.");
      await keys.refetch();
    } catch {
      setError("Sleutel intrekken mislukt. Probeer het opnieuw.");
    } finally {
      setPending(false);
    }
  }

  async function copyToken(token: string) {
    try {
      await navigator.clipboard.writeText(token);
      setFeedback("MCP-sleutel gekopieerd.");
    } catch {
      setFeedback("Selecteer en kopieer de sleutel handmatig.");
    }
  }

  return (
    <>
      <p className="muted">Verbind een AI-assistent met de vergaderborden waar jij toegang toe hebt. Een sleutel is 90 dagen geldig.</p>
      <form className="settings-form" onSubmit={(event) => void create(event)}>
        <label>
          Naam voor de sleutel
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />
        </label>
        <label>
          Code uit je authenticator-app
          <input
            type="password"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            required
          />
        </label>
        <button type="submit" disabled={pending || !name.trim()}>MCP-sleutel aanmaken</button>
      </form>

      {created && (
        <div className="settings-form">
          <p>Deze sleutel wordt één keer getoond. Bewaar hem op een veilige plek.</p>
          <label>
            Nieuwe MCP-sleutel
            <input readOnly value={created.token} onFocus={(event) => event.currentTarget.select()} spellCheck={false} />
          </label>
          <div className="settings-mcp-actions">
            <button type="button" onClick={() => void copyToken(created.token)}>Kopiëren</button>
            <button type="button" onClick={() => { setCreated(null); setFeedback(""); }}>Verbergen</button>
          </div>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {feedback && <p role="status">{feedback}</p>}

      <h3>Actieve sleutels</h3>
      {keys.isPending && <p role="status">Sleutels laden…</p>}
      {keys.isError && <p role="alert">Sleutels laden is mislukt. <button type="button" onClick={() => void keys.refetch()}>Opnieuw proberen</button></p>}
      {keys.data?.length === 0 && <p className="muted">Je hebt geen actieve MCP-sleutels.</p>}
      {!!keys.data?.length && (
        <ul className="settings-mcp-keys">
          {keys.data.map((key) => (
            <li key={key.id}>
              <span><strong>{key.name}</strong><br /><small>Geldig tot {date.format(new Date(key.expires_at))}</small></span>
              <button type="button" disabled={pending} aria-label={`Sleutel ${key.name} intrekken`} onClick={() => void revoke(key.id)}>Intrekken</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
