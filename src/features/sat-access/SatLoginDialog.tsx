"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { IconTile } from "@/components/ui/IconTile";
import { CloseIcon, EyeIcon, EyeOffIcon, LockIcon } from "@/components/ui/icons";
import { unlockSat } from "./actions";

interface SatLoginDialogProps {
  open: boolean;
  onClose: () => void;
  /** Entró con el usuario y la contraseña correctos (la cookie de acceso ya quedó guardada). */
  onUnlocked: () => void;
}

const inputClass =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-xs outline-none transition placeholder:text-slate-400 focus:border-sky-600 focus:ring-2 focus:ring-sky-600/20";

/** Pide el usuario y la contraseña genéricos del SAT de Santa Cruz antes de abrirlo. */
export function SatLoginDialog({ open, onClose, onUnlocked }: SatLoginDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(event) => event.target === ref.current && onClose()}
      aria-labelledby="sat-login-title"
      className="m-auto w-[calc(100%-2rem)] max-w-sm overflow-hidden rounded-2xl bg-white p-0 shadow-2xl ring-1 ring-slate-900/10 backdrop:bg-slate-950/60 backdrop:backdrop-blur-[2px]"
    >
      {/* Se monta al abrir: cada vez empieza limpio, sin el error de la vez anterior. */}
      {open && <SatLoginForm onClose={onClose} onUnlocked={onUnlocked} />}
    </dialog>
  );
}

function SatLoginForm({ onClose, onUnlocked }: Omit<SatLoginDialogProps, "open">) {
  const [state, action, pending] = useActionState(unlockSat, undefined);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (state?.ok) onUnlocked();
  }, [state, onUnlocked]);

  return (
    <form action={action} className="p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <IconTile className="bg-sky-700 text-white shadow-sm shadow-sky-700/30">
          <LockIcon className="size-4.5" />
        </IconTile>
        <div className="min-w-0 flex-1">
          <h2 id="sat-login-title" className="font-semibold text-slate-900">
            SAT · Alerta Galápagos
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">Acceso restringido. Ingresa el usuario y la contraseña que te entregaron.</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="-mt-1 -mr-1 grid size-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          <CloseIcon className="size-4" />
        </button>
      </div>

      <div className="mt-5 space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="sat-user" className="block text-sm font-medium text-slate-700">
            Usuario
          </label>
          <input id="sat-user" name="user" autoComplete="username" required autoFocus maxLength={120} className={inputClass} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="sat-password" className="block text-sm font-medium text-slate-700">
            Contraseña
          </label>
          <div className="relative">
            <input
              id="sat-password"
              name="password"
              type={visible ? "text" : "password"}
              autoComplete="current-password"
              required
              maxLength={200}
              className={`${inputClass} pr-11`}
            />
            <button
              type="button"
              onClick={() => setVisible((value) => !value)}
              aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
              className="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-400 hover:text-slate-700"
            >
              {visible ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
            </button>
          </div>
        </div>

        {state && !state.ok && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-700 ring-1 ring-red-600/15">
            {state.message}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60"
        >
          {pending ? "Verificando…" : "Entrar al SAT"}
        </button>
      </div>
    </form>
  );
}
