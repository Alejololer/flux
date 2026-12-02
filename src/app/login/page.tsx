"use client";

import { useActionState } from "react";
import { authenticate } from "../actions";

export default function Login() {
  const [state, action, pending] = useActionState(authenticate, null);
  const input = "w-full rounded-xl border border-line bg-card px-4 py-3 outline-none focus:border-accent";
  return (
    <form action={action} className="mt-16 space-y-4">
      <h1 className="text-4xl font-semibold tracking-tight">Flux</h1>
      <p className="text-muted">Tu ciclo, aprendido de ti.</p>
      <input name="email" type="email" required autoComplete="email" placeholder="Email" className={input} />
      <input name="password" type="password" required minLength={8} autoComplete="current-password" placeholder="Contraseña" className={input} />
      {state?.error && <p className="text-sm text-accent">{state.error}</p>}
      <button name="intent" value="signin" disabled={pending} className="w-full rounded-xl bg-accent py-3 font-medium text-white disabled:opacity-50">
        Entrar
      </button>
      <button name="intent" value="signup" disabled={pending} className="w-full py-2 text-sm text-muted">
        Crear cuenta
      </button>
    </form>
  );
}
