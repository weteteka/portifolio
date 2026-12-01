"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CourseEnrollmentDTO,
  CourseWithEnrollmentsDTO,
  ENROLLMENT_STATUS_LABELS,
  EnrollmentStatus,
} from "@/modules/courses/types";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle,
  ExternalLink,
  FileText,
  GraduationCap,
  Loader2,
  LogOut,
  Mail,
  MessageSquare,
  Phone,
  Upload,
  User,
  X,
} from "lucide-react";

interface EnrollmentDetailClientProps {
  course: CourseWithEnrollmentsDTO;
  initialEnrollment: CourseEnrollmentDTO;
  user: {
    id: string;
    email: string;
    name: string;
  };
}

export function EnrollmentDetailClient({
  course,
  initialEnrollment,
  user,
}: EnrollmentDetailClientProps) {
  const router = useRouter();
  const [enrollment, setEnrollment] =
    useState<CourseEnrollmentDTO>(initialEnrollment);
  const [reviewMessage, setReviewMessage] = useState(
    initialEnrollment.reviewMessage ?? ""
  );
  const [submitting, setSubmitting] = useState<"APPROVED" | "REJECTED" | null>(
    null
  );
  const [uploadingProof, setUploadingProof] = useState(false);
  const [notification, setNotification] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const showNotification = (type: "success" | "error", text: string) => {
    setNotification({ type, text });
    setTimeout(() => setNotification(null), 4000);
  };

  const statusBadgeClass = (status: EnrollmentStatus) => {
    if (status === "APPROVED") {
      return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
    }
    if (status === "REJECTED") {
      return "bg-red-500/15 text-red-300 border-red-500/30";
    }
    return "bg-amber-500/15 text-amber-300 border-amber-500/30";
  };

  const handleReview = async (status: "APPROVED" | "REJECTED") => {
    if (!reviewMessage.trim()) {
      showNotification(
        "error",
        "Escreva uma mensagem para enviar ao aluno por WhatsApp e E-mail."
      );
      return;
    }

    setSubmitting(status);
    try {
      const res = await fetch(`/api/admin/enrollments/${enrollment.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          reviewMessage: reviewMessage.trim(),
        }),
      });

      const result = await res.json();
      if (!res.ok) {
        throw new Error(result.error || "Erro ao atualizar inscrição.");
      }

      const updated = result.enrollment as CourseEnrollmentDTO;
      setEnrollment(updated);
      showNotification(
        "success",
        status === "APPROVED"
          ? "Inscrição aprovada e notificação enviada!"
          : "Inscrição rejeitada e notificação enviada!"
      );
      router.refresh();
    } catch (err) {
      showNotification(
        "error",
        err instanceof Error ? err.message : "Erro ao atualizar inscrição."
      );
    } finally {
      setSubmitting(null);
    }
  };

  const handleProofReplacement = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    if (
      file.size > 4 * 1024 * 1024 ||
      (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf"))
    ) {
      showNotification("error", "Selecione um ficheiro PDF válido até 4 MB.");
      input.value = "";
      return;
    }

    if (!window.confirm("Substituir o comprovativo atual por este PDF?")) {
      input.value = "";
      return;
    }

    setUploadingProof(true);
    try {
      const formData = new FormData();
      formData.set("file", file);
      const res = await fetch(
        `/api/admin/enrollments/${enrollment.id}/proof`,
        { method: "POST", body: formData }
      );
      const result = await res.json();
      if (!res.ok) {
        throw new Error(result.error || "Erro ao substituir comprovativo.");
      }

      setEnrollment(result.enrollment as CourseEnrollmentDTO);
      showNotification("success", "Comprovativo substituído com sucesso.");
      router.refresh();
    } catch (err) {
      showNotification(
        "error",
        err instanceof Error ? err.message : "Erro ao substituir comprovativo."
      );
    } finally {
      setUploadingProof(false);
      input.value = "";
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col w-full overflow-x-hidden">
      <header className="sticky top-0 z-40 bg-zinc-900/95 border-b border-zinc-800 backdrop-blur-md px-4 sm:px-8 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href={`/admin/formacoes/${course.id}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar</span>
          </Link>
          <div className="flex items-center gap-2 min-w-0">
            <GraduationCap className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h1 className="font-bold text-sm sm:text-base text-white truncate">
                Detalhe da Inscrição
              </h1>
              <p className="text-[11px] text-zinc-400 font-mono truncate">
                {course.name} — {user.name}
              </p>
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

      <main className="flex-1 max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Student & Enrollment Info */}
        <section className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-white">
                  {enrollment.studentName}
                </h2>
                <p className="text-xs text-zinc-400">
                  Formação: {course.name}
                </p>
              </div>
            </div>

            <span
              className={`self-start sm:self-center text-xs font-semibold px-3 py-1 rounded-full border ${statusBadgeClass(
                enrollment.status
              )}`}
            >
              {ENROLLMENT_STATUS_LABELS[enrollment.status]}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-zinc-400">
                <Mail className="w-3.5 h-3.5 text-emerald-400" />
                <span>E-mail</span>
              </div>
              <div className="font-medium text-white break-all">
                {enrollment.studentEmail}
              </div>
            </div>

            <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-zinc-400">
                <Phone className="w-3.5 h-3.5 text-emerald-400" />
                <span>Telefone</span>
              </div>
              <div className="font-medium text-white">
                {enrollment.studentPhone || "—"}
              </div>
            </div>

            <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-zinc-400">
                <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                <span>Data de Inscrição</span>
              </div>
              <div className="font-medium text-white">
                {new Date(enrollment.createdAt).toLocaleString("pt-PT")}
              </div>
            </div>
          </div>

          {enrollment.notes && (
            <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-4 space-y-1.5">
              <div className="text-xs font-medium text-zinc-400">
                Observações do Aluno
              </div>
              <p className="text-sm text-zinc-200 whitespace-pre-line">
                {enrollment.notes}
              </p>
            </div>
          )}
        </section>

        {/* Payment Proof Section */}
        <section className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-emerald-400" />
            <h3 className="text-base font-bold text-white">
              Comprovativo de Pagamento
            </h3>
          </div>

          {enrollment.hasProof ? (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-zinc-950/60 border border-zinc-800 rounded-xl p-4">
                <p className="text-xs text-zinc-300 truncate">
                  Comprovativo anexado pelo aluno.
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  {enrollment.proofKind === "pdf" && (
                    <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-semibold text-zinc-100 transition-colors hover:bg-zinc-700 focus-within:ring-2 focus-within:ring-emerald-500">
                      {uploadingProof ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="h-4 w-4" />
                      )}
                      <span>
                        {uploadingProof ? "A enviar..." : "Substituir PDF"}
                      </span>
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        className="sr-only"
                        disabled={uploadingProof}
                        onChange={handleProofReplacement}
                      />
                    </label>
                  )}
                  <a
                    href={`/api/admin/enrollments/${enrollment.id}/proof?download=1`}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Baixar Comprovativo</span>
                  </a>
                  <a
                    href={`/api/admin/enrollments/${enrollment.id}/proof`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-100 transition-colors"
                  >
                    <span>Abrir</span>
                  </a>
                </div>
              </div>

              {enrollment.proofKind === "pdf" ? (
                <div className="rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950">
                  <iframe
                    src={`/api/admin/enrollments/${enrollment.id}/proof`}
                    title="Pré-visualização do comprovativo"
                    className="w-full h-[520px]"
                  />
                </div>
              ) : (
                <div className="rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950 p-3 flex justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/admin/enrollments/${enrollment.id}/proof`}
                    alt="Comprovativo de pagamento"
                    className="max-h-[520px] w-auto rounded-lg object-contain"
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-4 text-xs text-zinc-400">
              Nenhum comprovativo de pagamento foi enviado para esta inscrição.
            </div>
          )}
        </section>

        {/* Decision & Notification Section */}
        <section className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-6 space-y-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-emerald-400" />
              <h3 className="text-base font-bold text-white">
                Avaliação da Inscrição
              </h3>
            </div>
            <p className="text-xs text-zinc-400">
              A mensagem abaixo será enviada para o WhatsApp e para o e-mail do
              aluno ao aprovar ou rejeitar a inscrição.
            </p>
          </div>

          {enrollment.reviewedAt && (
            <div className="text-xs text-zinc-400 bg-zinc-950/60 border border-zinc-800 rounded-xl px-4 py-2.5">
              Última avaliação em{" "}
              {new Date(enrollment.reviewedAt).toLocaleString("pt-PT")}
            </div>
          )}

          <div>
            <label
              htmlFor="review-message"
              className="block text-xs font-medium text-zinc-300 mb-2"
            >
              Mensagem para o Aluno (WhatsApp & E-mail){" "}
              <span className="text-red-400">*</span>
            </label>
            <textarea
              id="review-message"
              rows={4}
              value={reviewMessage}
              onChange={(e) => setReviewMessage(e.target.value)}
              placeholder="Ex: Pagamento confirmado! Seja bem-vindo à turma. O link do grupo será enviado em breve."
              className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-4 py-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500 transition-colors"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-zinc-800">
            <button
              type="button"
              disabled={submitting !== null}
              onClick={() => handleReview("APPROVED")}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs sm:text-sm font-semibold text-white transition-colors"
            >
              {submitting === "APPROVED" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>Aprovar Inscrição</span>
            </button>

            <button
              type="button"
              disabled={submitting !== null}
              onClick={() => handleReview("REJECTED")}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 disabled:opacity-50 text-red-300 border border-red-500/30 text-xs sm:text-sm font-semibold transition-colors"
            >
              {submitting === "REJECTED" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <X className="w-4 h-4" />
              )}
              <span>Rejeitar Inscrição</span>
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
