import { useState, type FormEvent } from "react";

export default function AuthDialog({ onSubmit, onClose, busy, error }: {
  onSubmit: (mode: "login" | "register", username: string, password: string) => Promise<void>;
  onClose: () => void;
  busy: boolean;
  error: string;
}) {
  const [formMode, setFormMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [localError, setLocalError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLocalError("");
    if (formMode === "register" && (username.trim().length < 6 || username.trim().length > 20)) {
      setLocalError("Username must be between 6 and 20 characters.");
      return;
    }
    if (!username.trim() || !password) {
      setLocalError("Enter your username and password.");
      return;
    }
    await onSubmit(formMode, username.trim(), password);
  };

  return (
    <>
      <div className="modal-heading">
        <div>
          <span className="eyebrow">{formMode === "login" ? "WELCOME BACK" : "MAKE YOURSELF AT HOME"}</span>
          <h2>{formMode === "login" ? "Log in to your account" : "Create an account"}</h2>
        </div>
        <button className="icon-button" onClick={onClose} aria-label="Close"><i className="bi bi-x-lg" /></button>
      </div>
      <div className="auth-tabs" role="tablist" aria-label="Authentication">
        <button role="tab" aria-selected={formMode === "login"} className={formMode === "login" ? "is-active" : ""} onClick={() => { setFormMode("login"); setLocalError(""); }}>Log in</button>
        <button role="tab" aria-selected={formMode === "register"} className={formMode === "register" ? "is-active" : ""} onClick={() => { setFormMode("register"); setLocalError(""); }}>Register</button>
      </div>
      <form className="modal-body-content" onSubmit={(event) => void submit(event)}>
        <label className="form-label-custom" htmlFor="auth-username">Username</label>
        <input id="auth-username" className="input-custom" autoComplete="username" maxLength={20} value={username} onChange={(event) => setUsername(event.target.value)} />
        {formMode === "register" && <span className="auth-hint">6–20 characters</span>}
        <label className="form-label-custom" htmlFor="auth-password">Password</label>
        <input id="auth-password" className="input-custom" type="password" autoComplete={formMode === "login" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} />
        <p className="auth-hint">Password requirements are checked by the server.</p>
        {(localError || error) && <div className="field-error form-error" role="alert">{localError || error}</div>}
        <div className="modal-footer-custom">
          <button type="button" className="button button--text" onClick={onClose}>Cancel</button>
          <button type="submit" className="button button--primary" disabled={busy}>
            {busy ? <><span className="spinner-border spinner-border-sm" /> Please wait…</> : formMode === "login" ? "Log in" : "Create account"}
          </button>
        </div>
      </form>
    </>
  );
}
