"use client";

import React, { useMemo, useState } from "react";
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
  Clock,
  GraduationCap,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  Phone,
  Users,
  X,
} from "lucide-react";

interface CourseDetailClientProps {
  initialCourse: CourseWithEnrollmentsDTO;
  user: {
    id: string;
    email: string;
    name: string;
  };
}

type StatusFilter = "ALL" | EnrollmentStatus;

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("pt-PT", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function CourseDetailClient({
  initialCourse,
  user,
}: CourseDetailClientProps) {
  const router = useRouter();
  const [course, setCourse] = useState<CourseWithEnrollmentsDTO>(initialCourse);
  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const showNotification = (type: "success" | "error", text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 4000);
  };

  const counts = useMemo(() => {
    const list = course.enrollments;
    return {
      total: list.length,
      pending: list.filter((e) => e.status === "PENDING").length,
      approved: list.filter((e) => e.status === "APPROVED").length,
      rejected: list.filter((e) => e.status === "REJECTED").length,
    };
  }, [course.enrollments]);

  const filteredEnrollments = useMemo(() => {
    if (filter === "ALL") return course.enrollments;
    return course.enrollments.filter((e) => e.status === filter);
  }, [course.enrollments, filter]);

  const handleReview = async (
    enrollmentId: string,
    status: "APPROVED" | "REJECTED"
  ) => {
    setUpdatingId(enrollmentId);
    try {
      const res = await fetch(`/api/admin/enrollments/${enrollmentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });

      const result = await res.json();
      if (!res.ok) {
        throw new Error(result.error || "Erro ao atualizar inscrição.");
      }

      const updated = result.enrollment as CourseEnrollmentDTO;
      setCourse((prev) => ({
        ...prev,
        enrollments: prev.enrollments.map((item) =>
          item.id === enrollmentId ? updated : item
        ),
      }));

      showNotification(
        "success",
        status === "APPROVED"
          ? "Inscrição aprovada com sucesso!"
          : "Inscrição recusada."
      );
      router.refresh();
    } catch (err) {
      showNotification(
        "error",
        err instanceof Error ? err.message : "Erro ao atualizar inscrição."
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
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

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col w-full overflow-x-hidden">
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
            <GraduationCap className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h1 className="font-bold text-sm sm:text-base text-white truncate">
                {course.name}
              </h1>
              <p className="text-[11px] text-zinc-400 font-mono truncate">
                {user.name}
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

      {message && (
        <div
          className={`fixed bottom-5 right-5 left-5 sm:left-auto z-50 p-4 rounded-2xl shadow-2xl flex items-center gap-3 text-xs sm:text-sm ${
            message.type === "success"
              ? "bg-emerald-950 border border-emerald-700 text-emerald-200"
              : "bg-red-950 border border-red-700 text-red-200"
          }`}
        >
          {message.type === "success" ? (
            <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-8">
        {/* Course Details Card */}
        <section className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-zinc-800 pb-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  {course.levelLabel}
                </span>
                <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-zinc-800 text-zinc-300">
                  /{course.slug}
                </span>
                <span
                  className={`text-[11px] font-mono px-2.5 py-0.5 rounded-full ${
                    course.published
                      ? "bg-emerald-500/10 text-emerald-300"
                      : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {course.published ? "Publicado" : "Rascunho"}
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-white">
                {course.name}
              </h2>
              <p className="text-sm text-zinc-300 whitespace-pre-line">
                {course.description}
              </p>
            </div>

            <div className="sm:text-right shrink-0 bg-zinc-950/70 border border-zinc-800 rounded-xl px-4 py-3">
              <div className="text-[11px] font-mono uppercase text-zinc-500">
                Investimento
              </div>
              {course.pricingType === "FREE" ? (
                <div className="text-lg font-bold text-emerald-400">Grátis</div>
              ) : (
                <div>
                  <div className="text-lg font-bold text-white">
                    {formatCurrency(course.finalPrice)}
                  </div>
                  {course.discount > 0 && (
                    <div className="text-xs text-zinc-400">
                      <span className="line-through mr-1.5">
                        {formatCurrency(course.price)}
                      </span>
                      <span className="text-amber-400 font-semibold">
                        -{course.discount}%
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {course.technologies.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {course.technologies.map((tech) => (
                <span
                  key={tech}
                  className="text-xs px-2.5 py-1 rounded-lg bg-zinc-800 text-zinc-200 border border-zinc-700"
                >
                  {tech}
                </span>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs text-zinc-300">
            <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-zinc-400">
                <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                <span>Local & Modalidade</span>
              </div>
              <div className="font-medium text-white">
                {course.modality} — {course.location}
              </div>
            </div>

            <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-zinc-400">
                <Clock className="w-3.5 h-3.5 text-emerald-400" />
                <span>Horário</span>
              </div>
              <div className="font-medium text-white">
                {course.schedule}
                {course.duration ? ` (${course.duration})` : ""}
              </div>
            </div>

            <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-zinc-400">
                <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                <span>Período</span>
              </div>
              <div className="font-medium text-white">
                {course.startDate
                  ? new Date(course.startDate).toLocaleDateString("pt-PT")
                  : "A definir"}
                {course.endDate
                  ? ` até ${new Date(course.endDate).toLocaleDateString("pt-PT")}`
                  : ""}
              </div>
            </div>

            <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-zinc-400">
                <Users className="w-3.5 h-3.5 text-emerald-400" />
                <span>Vagas</span>
              </div>
              <div className="font-medium text-white">
                {course.maxStudents !== null
                  ? `${counts.approved} / ${course.maxStudents} aprovados`
                  : `${counts.approved} aprovados (ilimitado)`}
              </div>
            </div>
          </div>
        </section>

        {/* Enrollments Section */}
        <section className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800 pb-4">
            <div>
              <h3 className="text-lg font-bold text-white">
                Inscrições Recebidas
              </h3>
              <p className="text-xs text-zinc-400">
                Aprove ou recuse os alunos inscritos nesta formação.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "ALL", label: `Todas (${counts.total})` },
                  { id: "PENDING", label: `Pendentes (${counts.pending})` },
                  { id: "APPROVED", label: `Aprovadas (${counts.approved})` },
                  { id: "REJECTED", label: `Recusadas (${counts.rejected})` },
                ] as { id: StatusFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                    filter === tab.id
                      ? "bg-emerald-600 text-white"
                      : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredEnrollments.length === 0 ? (
            <div className="py-10 text-center text-sm text-zinc-400">
              Nenhuma inscrição encontrada para este filtro.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredEnrollments.map((enrollment) => (
                <div
                  key={enrollment.id}
                  className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-white">
                        {enrollment.studentName}
                      </span>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${statusBadgeClass(
                          enrollment.status
                        )}`}
                      >
                        {ENROLLMENT_STATUS_LABELS[enrollment.status]}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-zinc-500" />
                        {enrollment.studentEmail}
                      </span>
                      {enrollment.studentPhone && (
                        <span className="inline-flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-zinc-500" />
                          {enrollment.studentPhone}
                        </span>
                      )}
                      <span>
                        Inscrito em{" "}
                        {new Date(enrollment.createdAt).toLocaleString("pt-PT")}
                      </span>
                    </div>

                    {enrollment.notes && (
                      <p className="text-xs text-zinc-300 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 mt-1">
                        {enrollment.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={
                        updatingId === enrollment.id ||
                        enrollment.status === "APPROVED"
                      }
                      onClick={() => handleReview(enrollment.id, "APPROVED")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white transition-colors"
                    >
                      {updatingId === enrollment.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      <span>Aprovar</span>
                    </button>

                    <button
                      type="button"
                      disabled={
                        updatingId === enrollment.id ||
                        enrollment.status === "REJECTED"
                      }
                      onClick={() => handleReview(enrollment.id, "REJECTED")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 disabled:opacity-40 text-red-300 border border-red-500/30 text-xs font-semibold transition-colors"
                    >
                      {updatingId === enrollment.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <X className="w-3.5 h-3.5" />
                      )}
                      <span>Recusar</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
