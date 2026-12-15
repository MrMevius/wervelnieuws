import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import type { LoginChallenge, LoginVerification } from "../../lib/api/client";
import { Windmill } from "./WindWillyLandingPage";

export type LoginInput = {
  username: string;
  password: string;
  rememberMe: boolean;
  verification?: LoginVerification;
};

type LoginPageProps = {
  theme: "light" | "dark";
  isPending: boolean;
  error: string | null;
  notice?: string | null;
  challenge: LoginChallenge | null;
  recoveryCodes: string[] | null;
  onCancelVerification: () => void;
  onContinue: () => void;
  onSubmit: (input: LoginInput) => void;
};

const LIGHT_LOGO = "/groene-noabers-logo.png";
const DARK_LOGO = "/groene-noabers-logo-dark.png";

export function loginErrorMessage(error: unknown): string {
  const status = typeof error === "object" && error !== null ? (error as { status?: unknown }).status : undefined;
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  if (message.includes("expired setup")) {
    return "De code klopt niet of de insteltijd is voorbij. Probeer een nieuwe code of begin opnieuw.";
  }
  if (message.includes("invalid verification code")) {
    return "Deze code klopt niet of is al gebruikt. Probeer een nieuwe code.";
  }
  if (status === 401 || message.includes("invalid credentials")) {
    return "Gebruikersnaam of wachtwoord klopt niet. Controleer je gegevens en probeer het opnieuw.";
  }
  if (status === 429) {
    return message.includes("failed login")
      ? "Te veel mislukte inlogpogingen voor deze gebruiker. Wacht een kwartier en probeer het dan opnieuw."
      : "Te veel inlogpogingen achter elkaar. Wacht een minuut en probeer het dan opnieuw.";
  }
  if (typeof status === "number" && status >= 500) {
    return "Er ging iets mis aan de kant van de server. Probeer het over een paar minuten opnieuw.";
  }
  if (error instanceof TypeError) {
    return "De server is niet bereikbaar. Controleer je internetverbinding en probeer het opnieuw.";
  }
  return "Inloggen is niet gelukt. Probeer het opnieuw of neem contact op met een beheerder.";
}

export function LoginPage({
  theme, isPending, error, notice = null, challenge, recoveryCodes, onCancelVerification, onContinue, onSubmit
}: LoginPageProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Inloggen · WindWilly";
    return () => {
      document.title = previousTitle;
    };
  }, []);

  function updateCapsLock(e: KeyboardEvent<HTMLInputElement>) {
    if (typeof e.getModifierState === "function") {
      setCapsLockOn(e.getModifierState("CapsLock"));
    }
  }

  useEffect(() => {
    if (recoveryCodes) {
      continueRef.current?.focus();
    } else if (challenge || error) {
      const input = challenge ? codeRef.current : passwordRef.current;
      input?.focus();
      input?.select();
    }
  }, [challenge, error, recoveryCodes]);

  useEffect(() => {
    if (!challenge) {
      usernameRef.current?.focus();
    }
  }, [challenge]);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    onSubmit({
      username: String(data.get("username") ?? ""),
      password: String(data.get("password") ?? ""),
      rememberMe: data.get("rememberMe") === "on",
      verification: challenge ? {
        code: String(data.get("code") ?? "").trim(),
        setup_token: challenge.setup?.setup_token
      } : undefined
    });
  }

  return (
    <main className="login-shell">
      <div className="login-landscape" aria-hidden="true">
        <svg className="login-hill is-back" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d="M0 58 C18 46 34 54 52 47 S82 40 100 50 V100 H0 Z" />
        </svg>
        <Windmill tone="far" className="login-windmill" />
        <Windmill tone="mid" className="login-windmill" />
        <Windmill tone="near" className="login-windmill" />
        <Windmill tone="side" className="login-windmill" />
        <svg className="login-hill is-front" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d="M0 78 C22 66 44 80 66 70 S90 66 100 72 V100 H0 Z" />
        </svg>
      </div>

      <section className="login-card" aria-labelledby="login-title">
        <img className="login-logo" src={theme === "dark" ? DARK_LOGO : LIGHT_LOGO} alt="Groene Noabers" />
        <div className="login-intro">
          <h1 id="login-title">
            {recoveryCodes ? "Bewaar je herstelcodes" : challenge ? "Tweestapsverificatie" : "Welkom bij WindWilly"}
          </h1>
          {!challenge && !recoveryCodes && <p className="muted">
            De gezamenlijke werkplek van Groene Noabers voor vergaderborden, uren, planning en nieuws over het windpark.
          </p>}
        </div>

        {notice && !error && !challenge && !recoveryCodes && (
          <p className="login-notice" role="status">
            {notice}
          </p>
        )}

        {recoveryCodes ? (
          <div className="login-form">
            <p>Met een herstelcode kun je inloggen als je geen toegang meer hebt tot je authenticator-app. Bewaar deze codes op een veilige plek. Je ziet ze alleen nu en kunt elke code één keer gebruiken.</p>
            <ul className="login-recovery-codes">
              {recoveryCodes.map((code) => <li key={code}><code>{code}</code></li>)}
            </ul>
            <button type="button" ref={continueRef} className="login-submit" onClick={onContinue}>
              Ik heb mijn codes bewaard
            </button>
          </div>
        ) : <form className="login-form" onSubmit={handleSubmit}>
          <div hidden={Boolean(challenge)} className="login-credentials">
            <div className="login-field">
              <label htmlFor="login-username">Gebruikersnaam</label>
              <input id="login-username" name="username" ref={usernameRef} autoComplete="username" autoCapitalize="none" spellCheck={false} required />
            </div>
            <div className="login-field">
              <label htmlFor="login-password">Wachtwoord</label>
              <div className="login-password">
                <input
                  id="login-password"
                  ref={passwordRef}
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={[capsLockOn ? "login-capslock" : "", error ? "login-error" : ""].filter(Boolean).join(" ") || undefined}
                  onKeyDown={updateCapsLock}
                  onKeyUp={updateCapsLock}
                  onBlur={() => setCapsLockOn(false)}
                  required
                />
                <button
                  type="button"
                  className="login-password-toggle"
                  aria-label={showPassword ? "Wachtwoord verbergen" : "Wachtwoord tonen"}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((value) => !value)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                    <circle cx="12" cy="12" r="3" />
                    {showPassword && <path d="M4 4l16 16" />}
                  </svg>
                </button>
              </div>
              {capsLockOn && (
                <p id="login-capslock" className="login-capslock">
                  Caps Lock staat aan.
                </p>
              )}
            </div>
            <label className="remember-me-option">
              <input name="rememberMe" type="checkbox" />
              <span>Onthoud mij</span>
            </label>
          </div>
          {challenge && (
            <>
              {challenge.setup ? (
                <>
                  <p>Voeg in je authenticator-app handmatig een account voor WindWilly toe. Kies een tijdgebonden code en gebruik deze instelsleutel.</p>
                  <div className="login-field">
                    <label htmlFor="login-setup-key">Instelsleutel</label>
                    <input id="login-setup-key" readOnly value={challenge.setup.secret} onFocus={(event) => event.currentTarget.select()} />
                  </div>
                </>
              ) : (
                <p>Gebruik de code uit je authenticator-app of voer een herstelcode in.</p>
              )}
              <div className="login-field">
                <label htmlFor="login-code">{challenge.setup ? "Code uit je authenticator-app" : "Verificatiecode of herstelcode"}</label>
                <input
                  id="login-code"
                  name="code"
                  ref={codeRef}
                  autoComplete="one-time-code"
                  autoCapitalize="none"
                  spellCheck={false}
                  inputMode={challenge.setup ? "numeric" : undefined}
                  pattern={challenge.setup ? "[0-9]{6}" : undefined}
                  maxLength={64}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? "login-error" : undefined}
                  required
                />
              </div>
            </>
          )}
          <button type="submit" className="login-submit" disabled={isPending}>
            {isPending ? "Bezig met inloggen..." : challenge ? "Code bevestigen" : "Inloggen"}
          </button>
          {error && (
            <p id="login-error" className="login-error" role="alert">
              {error}
            </p>
          )}
          {challenge && <button type="button" className="button-neutral" disabled={isPending} onClick={(event) => {
            event.currentTarget.form?.reset();
            setShowPassword(false);
            onCancelVerification();
          }}>Opnieuw beginnen</button>}
        </form>}

        {!challenge && !recoveryCodes && <p className="login-help muted">
          Wachtwoord vergeten of lukt inloggen niet? Vraag een beheerder om je wachtwoord opnieuw in te stellen.
        </p>}
      </section>

      <footer className="login-footer">
        <small>
          © 2026 WindWilly · Ontwikkeld door BJ &amp; MM · Een initiatief van{" "}
          <a href="https://www.groenenoabers.nl/" target="_blank" rel="noreferrer">Groene Noabers</a>
        </small>
      </footer>
    </main>
  );
}
