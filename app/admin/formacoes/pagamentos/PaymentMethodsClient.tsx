"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  PAYMENT_METHOD_LABELS,
  PaymentMethodDTO,
  PaymentMethodType,
} from "@/modules/courses/types";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle,
  CreditCard,
  Loader2,
  LogOut,
  Save,
  Smartphone,
  Trash2,
} from "lucide-react";

interface PaymentMethodsClientProps {
  initialMethods: PaymentMethodDTO[];
  user: { id: string; email: string; name: string };
}

interface FormState {
  label: string;
  phone: string;
  iban: string;
  holderName: string;
  active: boolean;
}

const TYPES: { type: PaymentMethodType; icon: React.ReactNode; color: string }[] = [
  {
    type: "EXPRESS",
    icon: <Smartphone className="w-5 h-5" />,
    color: "text-orange-400",
  },
  {
    type: "UNITEL_MONEY",
    icon: <Smartphone className="w-5 h-5" />,
    color: "text-purple-400",
  },
  {
    type: "IBAN",
    icon: <CreditCard className="w-5 h-5" />,
    color: "text-sky-400",
  },
];

function formatPhoneDisplay(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 9);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}

function formatIBANDisplay(value: string): string {
  const stripped = value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 21);
  return stripped.replace(/(.{4})(?=.)/g, "$1 ").trim();
}

function getMethodByType(
  methods: PaymentMethodDTO[],
  type: PaymentMethodType
): PaymentMethodDTO | undefined {
  return methods.find((m) => m.type === type);
}

export function PaymentMethodsClient({
  initialMethods,
  user,
}: PaymentMethodsClientProps) {
  const router = useRouter();
  const [methods, setMethods] = useState<PaymentMethodDTO[]>(initialMethods);
  const [savingType, setSavingType] = useState<PaymentMethodType | null>(null);
  const [deletingType, setDeletingType] = useState<PaymentMethodType | null>(null);
  const [notification, setNotification] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [forms, setForms] = useState<Record<PaymentMethodType, FormState>>({
    EXPRESS: {
      label: getMethodByType(initialMethods, "EXPRESS")?.label ?? "Express",
      phone: getMethodByType(initialMethods, "EXPRESS")?.phone ?? "",
      iban: "",
      holderName: "",
      active: getMethodByType(initialMethods, "EXPRESS")?.active ?? true,
    },
    UNITEL_MONEY: {
      label: getMethodByType(initialMethods, "UNITEL_MONEY")?.label ?? "Unitel Money",
      phone: getMethodByType(initialMethods, "UNITEL_MONEY")?.phone ?? "",
      iban: "",
      holderName: "",
      active: getMethodByType(initialMethods, "UNITEL_MONEY")?.active ?? true,
    },
    IBAN: {
      label: getMethodByType(initialMethods, "IBAN")?.label ?? "IBAN",
      phone: "",
      iban: getMethodByType(initialMethods, "IBAN")?.iban ?? "",
      holderName: getMethodByType(initialMethods, "IBAN")?.holderName ?? "",
      active: getMethodByType(initialMethods, "IBAN")?.active ?? true,
    },
  });

  const showNotification = (type: "success" | "error", text: string) => {
    setNotification({ type, text });
    setTimeout(() => setNotification(null), 4000);
  };

  const updateForm = (
    type: PaymentMethodType,
    field: keyof FormState,
    value: string | boolean
  ) => {
    setForms((prev) => ({
      ...prev,
      [type]: { ...prev[type], [field]: value },
    }));
  };

  const handleSave = async (type: PaymentMethodType) => {
    setSavingType(type);
    try {
      const form = forms[type];
      const body: Record<string, unknown> = {
        type,
        label: form.label,
        active: form.active,
        position: TYPES.findIndex((t) => t.type === type),
      };
      if (type === "EXPRESS" || type === "UNITEL_MONEY") {
        body.phone = form.phone;
      } else {
        body.iban = form.iban;
        body.holderName = form.holderName;
      }

      const res = await fetch("/api/admin/payment-methods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const result = await res.json();
      if (!res.ok) throw new Error(result.error ?? "Erro ao guardar.");

      setMethods((prev) => {
        const filtered = prev.filter((m) => m.type !== type);
        return [...filtered, result.method];
      });
      showNotification("success", `${PAYMENT_METHOD_LABELS[type]} guardado com sucesso!`);
      router.refresh();
    } catch (err) {
      showNotification(
        "error",
        err instanceof Error ? err.message : "Erro ao guardar método de pagamento."
      );
    } finally {
      setSavingType(null);
    }
  };

  const handleDelete = async (type: PaymentMethodType) => {
    const method = getMethodByType(methods, type);
    if (!method) return;
    setDeletingType(type);
    try {
      const res = await fetch(`/api/admin/payment-methods/${method.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const result = await res.json();
        throw new Error(result.error ?? "Erro ao remover.");
      }
      setMethods((prev) => prev.filter((m) => m.type !== type));
      showNotification("success", `${PAYMENT_METHOD_LABELS[type]} removido.`);
      router.refresh();
    } catch (err) {
      showNotification(
        "error",
        err instanceof Error ? err.message : "Erro ao remover método."
      );
    } finally {
      setDeletingType(null);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col w-full overflow-x-hidden">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-zinc-900/95 border-b border-zinc-800 backdrop-blur-md px-4 sm:px-8 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/admin/formacoes"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Formações</span>
          </Link>
          <div className="flex items-center gap-2 min-w-0">
            <CreditCard className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h1 className="font-bold text-sm sm:text-base text-white truncate">
                Métodos de Pagamento
              </h1>
              <p className="text-[11px] text-zinc-400 font-mono truncate">{user.name}</p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="p-2 sm:px-3 sm:py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 text-xs font-medium transition-colors flex items-center gap-1.5 shrink-0"
          title="Encerrar Sessão"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Sair</span>
        </button>
      </header>

      {/* Notification */}
      {notification && (
        <div
          className={`fixed bottom-5 right-5 left-5 sm:left-auto z-50 p-4 rounded-2xl shadow-2xl flex items-center gap-3 text-xs sm:text-sm ${
            notification.type === "success"
              ? "bg-emerald-950 border border-emerald-700 text-emerald-200"
              : "bg-red-950 border border-red-700 text-red-200"
          }`}
        >
          {notification.type === "success" ? (
            <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
          )}
          <span>{notification.text}</span>
        </div>
      )}

      <main className="flex-1 max-w-3xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        <p className="text-sm text-zinc-400">
          Configure os métodos de pagamento aceites nas inscrições de formações.
        </p>

        {TYPES.map(({ type, icon, color }) => {
          const form = forms[type];
          const existing = getMethodByType(methods, type);
          const isPhone = type === "EXPRESS" || type === "UNITEL_MONEY";
          const saving = savingType === type;
          const deleting = deletingType === type;

          return (
            <section
              key={type}
              className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-6 space-y-5"
            >
              {/* Card header */}
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className={color}>{icon}</span>
                  <div>
                    <h2 className="font-bold text-white text-base">
                      {PAYMENT_METHOD_LABELS[type]}
                    </h2>
                    {existing ? (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                        Configurado
                      </span>
                    ) : (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400">
                        Não configurado
                      </span>
                    )}
                  </div>
                </div>

                {/* Active toggle */}
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <span className="text-xs text-zinc-400">Ativo</span>
                  <div
                    role="switch"
                    aria-checked={form.active}
                    tabIndex={0}
                    onClick={() => updateForm(type, "active", !form.active)}
                    onKeyDown={(e) => {
                      if (e.key === " " || e.key === "Enter")
                        updateForm(type, "active", !form.active);
                    }}
                    className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer outline-none focus:ring-2 focus:ring-emerald-500 ${
                      form.active ? "bg-emerald-600" : "bg-zinc-700"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                        form.active ? "translate-x-5" : ""
                      }`}
                    />
                  </div>
                </label>
              </div>

              {/* Fields */}
              <div className="space-y-4">
                {/* Label */}
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Nome / Label
                  </label>
                  <input
                    type="text"
                    value={form.label}
                    onChange={(e) => updateForm(type, "label", e.target.value)}
                    placeholder={PAYMENT_METHOD_LABELS[type]}
                    className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>

                {/* Phone */}
                {isPhone && (
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1">
                      Número de Telefone <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="tel"
                      value={form.phone}
                      onChange={(e) =>
                        updateForm(
                          type,
                          "phone",
                          formatPhoneDisplay(e.target.value)
                        )
                      }
                      placeholder="9xx xxx xxx"
                      maxLength={11}
                      className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500 transition-colors font-mono"
                    />
                    <p className="text-[11px] text-zinc-500 mt-1">
                      Formato: 9xx xxx xxx (começando em 9, 9 dígitos)
                    </p>
                  </div>
                )}

                {/* IBAN */}
                {type === "IBAN" && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-zinc-400 mb-1">
                        IBAN <span className="text-red-400">*</span>
                      </label>
                      <input
                        type="text"
                        value={form.iban}
                        onChange={(e) =>
                          updateForm(
                            type,
                            "iban",
                            formatIBANDisplay(e.target.value)
                          )
                        }
                        placeholder="xxxx xxxx xxxx xxxx xxxx x"
                        maxLength={26}
                        className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500 transition-colors font-mono"
                      />
                      <p className="text-[11px] text-zinc-500 mt-1">
                        Formato: xxxx xxxx xxxx xxxx xxxx x (21 caracteres)
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-400 mb-1">
                        Nome do Titular <span className="text-red-400">*</span>
                      </label>
                      <input
                        type="text"
                        value={form.holderName}
                        onChange={(e) =>
                          updateForm(type, "holderName", e.target.value)
                        }
                        placeholder="Nome completo do titular"
                        className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500 transition-colors"
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Actions */}
              <div className="flex items-center gap-3 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => handleSave(type)}
                  disabled={saving || deleting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{saving ? "A guardar..." : "Guardar"}</span>
                </button>

                {existing && (
                  <button
                    type="button"
                    onClick={() => handleDelete(type)}
                    disabled={saving || deleting}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 disabled:opacity-50 text-red-400 border border-red-500/30 text-xs font-semibold transition-colors"
                  >
                    {deleting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span>{deleting ? "A remover..." : "Remover"}</span>
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </main>
    </div>
  );
}
