"use client";

interface Props {
  email: string;
  password: string;
  onNotice: (message: string) => void;
  onDone: () => void;
}

export function TempPasswordCard({ email, password, onNotice, onDone }: Readonly<Props>) {
  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(password);
      onNotice("Password copied");
    } catch {
      onNotice("Could not copy. Select the password and copy it yourself.");
    }
  }

  return (
    <section role="status" className="card-p">
      <h2 className="section-title">HR admin assigned</h2>
      <p className="mt-1 text-muted">
        Send this temporary password to {email}. It is shown only once, and they must change it when they first sign in.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <code className="select-all rounded-lg bg-gray-1 px-3 py-2 font-mono text-sm font-semibold text-dark dark:bg-dark-3 dark:text-white">{password}</code>
        <button type="button" onClick={handleCopy} className="btn-secondary">Copy password</button>
        <button type="button" onClick={onDone} className="btn-primary">Done</button>
      </div>
    </section>
  );
}
