"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  COURSE_LEVEL_LABELS,
  CourseDTO,
  CourseLevel,
  CoursePricingType,
} from "@/modules/courses/types";
import { DEFAULT_COURSE_IMAGE_URL, resolveCourseImageUrl } from "@/lib/media";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle,
  Clock,
  CreditCard,
  Edit,
  GraduationCap,
  Image as ImageIcon,
  Loader2,
  LogOut,
  MapPin,
  Plus,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";

interface CoursesAdminClientProps {
  initialCourses: CourseDTO[];
  user: {
    id: string;
    email: string;
    name: string;
  };
}

interface CourseFormState {
  name: string;
  slug: string;
  description: string;
  level: CourseLevel;
  technologiesText: string;
  pricingType: CoursePricingType;
  price: string;
  discount: string;
  modality: string;
  location: string;
  classDays: string[];
  classStartTime: string;
  classEndTime: string;
  totalHours: string;
  hoursPerDay: string;
  startDate: string;
  endDate: string;
  maxStudents: string;
  imageUrl: string;
  published: boolean;
}

type LevelFilter = "ALL" | CourseLevel;
type ModalStep = 1 | 2 | 3;

const WEEK_DAYS = [
  { id: "Seg", label: "Seg" },
  { id: "Ter", label: "Ter" },
  { id: "Qua", label: "Qua" },
  { id: "Qui", label: "Qui" },
  { id: "Sex", label: "Sex" },
  { id: "Sáb", label: "Sáb" },
  { id: "Dom", label: "Dom" },
] as const;

const EMPTY_FORM: CourseFormState = {
  name: "",
  slug: "",
  description: "",
  level: "BASIC_INTERMEDIATE",
  technologiesText: "",
  pricingType: "FREE",
  price: "0",
  discount: "0",
  modality: "Online",
  location: "",
  classDays: [],
  classStartTime: "19:00",
  classEndTime: "21:00",
  totalHours: "",
  hoursPerDay: "2",
  startDate: "",
  endDate: "",
  maxStudents: "",
  imageUrl: "",
  published: true,
};

const MODAL_STEPS: { step: ModalStep; title: string }[] = [
  { step: 1, title: "Dados Básicos" },
  { step: 2, title: "Investimento & Capa" },
  { step: 3, title: "Local, Horário & Vagas" },
];

function slugifyClient(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function toDateInputValue(iso: string | null): string {
  if (!iso) return "";
  return iso.slice(0, 10);
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("pt-PT", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function computeHoursDiff(start: string, end: string): number | null {
  if (!start || !end) return null;
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  if (
    !Number.isFinite(sh) ||
    !Number.isFinite(sm) ||
    !Number.isFinite(eh) ||
    !Number.isFinite(em)
  ) {
    return null;
  }
  const diffMinutes = eh * 60 + em - (sh * 60 + sm);
  if (diffMinutes <= 0) return null;
  return Math.round((diffMinutes / 60) * 100) / 100;
}

function formatDurationSummary(totalDays: number): string {
  if (totalDays >= 30) {
    const months = Math.round((totalDays / 30) * 10) / 10;
    const monthsLabel = months === 1 ? "1 mês" : `${months} meses`;
    return `${totalDays} dias (~${monthsLabel})`;
  }
  return totalDays === 1 ? "1 dia" : `${totalDays} dias`;
}

export function CoursesAdminClient({
  initialCourses,
  user,
}: CoursesAdminClientProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [courses, setCourses] = useState<CourseDTO[]>(initialCourses);
  const [levelFilter, setLevelFilter] = useState<LevelFilter>("ALL");

  const [modalOpen, setModalOpen] = useState(false);
  const [currentStep, setCurrentStep] = useState<ModalStep>(1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [form, setForm] = useState<CourseFormState>(EMPTY_FORM);
  const [stepError, setStepError] = useState<string | null>(null);

  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [courseToDelete, setCourseToDelete] = useState<CourseDTO | null>(null);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const showNotification = (type: "success" | "error", text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 4000);
  };

  const levelCounts = useMemo(
    () => ({
      ALL: courses.length,
      BASIC_INTERMEDIATE: courses.filter(
        (c) => c.level === "BASIC_INTERMEDIATE"
      ).length,
      ADVANCED: courses.filter((c) => c.level === "ADVANCED").length,
    }),
    [courses]
  );

  const filteredCourses = useMemo(() => {
    if (levelFilter === "ALL") return courses;
    return courses.filter((c) => c.level === levelFilter);
  }, [courses, levelFilter]);

  const previewFinalPrice = useMemo(() => {
    if (form.pricingType === "FREE") return 0;
    const price = Number(form.price) || 0;
    const discount = Math.min(100, Math.max(0, Number(form.discount) || 0));
    return Math.round(price * (1 - discount / 100) * 100) / 100;
  }, [form.pricingType, form.price, form.discount]);

  const workloadSummary = useMemo(() => {
    const total = Number(form.totalHours);
    const perDay = Number(form.hoursPerDay);
    if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(perDay) || perDay <= 0) {
      return null;
    }
    const days = Math.ceil(total / perDay);
    const summaryText = formatDurationSummary(days);
    const daysPerWeek = form.classDays.length;
    const calendarNote =
      daysPerWeek > 0
        ? ` (~${Math.ceil(days / daysPerWeek)} semanas com ${daysPerWeek}x/semana)`
        : "";
    return {
      total,
      perDay,
      days,
      label: `${total}h (${perDay}h/dia • ${summaryText})`,
      calendarNote,
    };
  }, [form.totalHours, form.hoursPerDay, form.classDays.length]);

  const openCreateModal = () => {
    setEditingId(null);
    setSlugTouched(false);
    setForm(EMPTY_FORM);
    setCurrentStep(1);
    setStepError(null);
    setModalOpen(true);
  };

  const openEditModal = (course: CourseDTO) => {
    setEditingId(course.id);
    setSlugTouched(true);
    setForm({
      name: course.name,
      slug: course.slug,
      description: course.description,
      level: course.level,
      technologiesText: course.technologies.join(", "),
      pricingType: course.pricingType,
      price: String(course.price),
      discount: String(course.discount),
      modality: course.modality,
      location: course.location,
      classDays: course.classDays ?? [],
      classStartTime: course.classStartTime ?? "19:00",
      classEndTime: course.classEndTime ?? "21:00",
      totalHours: course.totalHours !== null ? String(course.totalHours) : "",
      hoursPerDay: course.hoursPerDay !== null ? String(course.hoursPerDay) : "2",
      startDate: toDateInputValue(course.startDate),
      endDate: toDateInputValue(course.endDate),
      maxStudents: course.maxStudents !== null ? String(course.maxStudents) : "",
      imageUrl:
        course.imageUrl && course.imageUrl !== DEFAULT_COURSE_IMAGE_URL
          ? course.imageUrl
          : "",
      published: course.published,
    });
    setCurrentStep(1);
    setStepError(null);
    setModalOpen(true);
  };

  const validateStep = (step: ModalStep): string | null => {
    if (step === 1) {
      if (form.name.trim().length < 2) {
        return "Informe o nome do curso (mínimo 2 caracteres).";
      }
      const normalizedSlug = slugifyClient(form.slug || form.name);
      if (!normalizedSlug) {
        return "Informe um slug válido para o curso.";
      }
      if (form.description.trim().length < 5) {
        return "Informe uma descrição para o curso (mínimo 5 caracteres).";
      }
    }

    if (step === 2 && form.pricingType === "PAID") {
      const price = Number(form.price);
      if (!Number.isFinite(price) || price <= 0) {
        return "Cursos pagos devem ter um preço maior que zero.";
      }
      const discount = Number(form.discount || 0);
      if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
        return "O desconto deve estar entre 0% e 100%.";
      }
    }

    if (step === 3) {
      if (form.location.trim().length < 2) {
        return "Informe o local do curso.";
      }
      if (form.classDays.length === 0) {
        return "Selecione pelo menos um dia da semana para as aulas.";
      }
      if (!form.classStartTime || !form.classEndTime) {
        return "Informe a hora de início e fim da aula do dia.";
      }
      if (form.classEndTime <= form.classStartTime) {
        return "A hora de fim da aula deve ser posterior à hora de início.";
      }
      if (!form.totalHours || Number(form.totalHours) <= 0) {
        return "Informe a carga horária total (em horas).";
      }
      if (!form.hoursPerDay || Number(form.hoursPerDay) <= 0) {
        return "Informe as horas por dia.";
      }
      if (
        form.startDate &&
        form.endDate &&
        new Date(form.endDate) < new Date(form.startDate)
      ) {
        return "A data de término deve ser posterior à data de início.";
      }
    }

    return null;
  };

  const handleNextStep = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const error = validateStep(currentStep);
    if (error) {
      setStepError(error);
      return;
    }
    setStepError(null);
    setCurrentStep((prev) => (prev < 3 ? ((prev + 1) as ModalStep) : prev));
  };

  const handlePrevStep = () => {
    setStepError(null);
    setCurrentStep((prev) => (prev > 1 ? ((prev - 1) as ModalStep) : prev));
  };

  const handleStepClick = (targetStep: ModalStep) => {
    if (targetStep <= currentStep) {
      setStepError(null);
      setCurrentStep(targetStep);
      return;
    }
    // Validate intermediate steps before jumping forward
    for (let s = currentStep; s < targetStep; s += 1) {
      const err = validateStep(s as ModalStep);
      if (err) {
        setStepError(err);
        return;
      }
    }
    setStepError(null);
    setCurrentStep(targetStep);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingImage(true);
    setStepError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const result = await res.json();
      if (!res.ok || !result.url) {
        throw new Error(result.error || "Erro ao enviar imagem.");
      }

      setForm((prev) => ({ ...prev, imageUrl: result.url }));
      showNotification("success", "Imagem enviada com sucesso!");
    } catch (err) {
      setStepError(
        err instanceof Error ? err.message : "Erro ao enviar imagem."
      );
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const error = validateStep(3);
    if (error) {
      setStepError(error);
      return;
    }

    setStepError(null);
    setSubmitting(true);

    const payload = {
      name: form.name,
      slug: form.slug || slugifyClient(form.name),
      description: form.description,
      level: form.level,
      technologies: form.technologiesText
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      pricingType: form.pricingType,
      price: form.pricingType === "FREE" ? 0 : Number(form.price || 0),
      discount: form.pricingType === "FREE" ? 0 : Number(form.discount || 0),
      modality: form.modality,
      location: form.location,
      schedule: `${form.classDays.join(", ")} • ${form.classStartTime} - ${form.classEndTime}`,
      classDays: form.classDays,
      classStartTime: form.classStartTime,
      classEndTime: form.classEndTime,
      totalHours: Number(form.totalHours),
      hoursPerDay: Number(form.hoursPerDay),
      duration: workloadSummary ? workloadSummary.label : `${form.totalHours}h`,
      startDate: form.startDate || null,
      endDate: form.endDate || null,
      maxStudents: form.maxStudents ? Number(form.maxStudents) : null,
      imageUrl: form.imageUrl.trim() || null,
      published: form.published,
    };

    try {
      const url = editingId
        ? `/api/admin/courses/${editingId}`
        : "/api/admin/courses";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const result = await res.json();
      if (!res.ok) {
        throw new Error(result.error || "Erro ao salvar formação.");
      }

      const savedCourse = result.course as CourseDTO;
      if (editingId) {
        setCourses((prev) =>
          prev.map((c) => (c.id === editingId ? savedCourse : c))
        );
        showNotification("success", "Formação atualizada com sucesso!");
      } else {
        setCourses((prev) => [savedCourse, ...prev]);
        showNotification("success", "Formação cadastrada com sucesso!");
      }

      setModalOpen(false);
      router.refresh();
    } catch (err) {
      setStepError(
        err instanceof Error ? err.message : "Erro ao salvar formação."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = (course: CourseDTO) => {
    setCourseToDelete(course);
    setDeletePassword("");
    setDeleteError(null);
  };

  const confirmDelete = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!courseToDelete) return;
    if (
      courseToDelete.enrollmentCounts.approved > 0 &&
      !deletePassword
    ) {
      setDeleteError("Informe a senha do administrador para continuar.");
      return;
    }

    setDeletingId(courseToDelete.id);
    try {
      const res = await fetch(`/api/admin/courses/${courseToDelete.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: deletePassword }),
      });
      const result = await res.json();
      if (!res.ok) {
        throw new Error(result.error || "Erro ao eliminar formação.");
      }

      setCourses((prev) => prev.filter((c) => c.id !== courseToDelete.id));
      setCourseToDelete(null);
      setDeletePassword("");
      showNotification("success", "Formação eliminada com sucesso.");
      router.refresh();
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "Erro ao eliminar formação."
      );
    } finally {
      setDeletingId(null);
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
            href="/admin"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Voltar ao Admin</span>
          </Link>
          <div className="flex items-center gap-2 min-w-0">
            <GraduationCap className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h1 className="font-bold text-sm sm:text-base text-white truncate">
                Gestão de Formações
              </h1>
              <p className="text-[11px] text-zinc-400 font-mono truncate">
                {user.name}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/admin/formacoes/pagamentos"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-200 border border-zinc-700 transition-all"
          >
            <CreditCard className="w-4 h-4 text-emerald-400" />
            <span className="hidden sm:inline">Pagamentos</span>
          </Link>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white shadow-md shadow-emerald-600/30 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Nova Formação</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="p-2 sm:px-3 sm:py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 text-xs font-medium transition-colors flex items-center gap-1.5"
            title="Encerrar Sessão"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sair</span>
          </button>
        </div>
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

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Level Radio Filter */}
        <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Filtrar por Nível
            </h2>
            <p className="text-xs text-zinc-400">
              Escolha o nível para visualizar as formações correspondentes.
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Filtrar cursos por nível"
            className="flex flex-wrap gap-2"
          >
            {(
              [
                { value: "ALL", label: `Todos (${levelCounts.ALL})` },
                {
                  value: "BASIC_INTERMEDIATE",
                  label: `Básico ao Intermediário (${levelCounts.BASIC_INTERMEDIATE})`,
                },
                {
                  value: "ADVANCED",
                  label: `Avançado (${levelCounts.ADVANCED})`,
                },
              ] as { value: LevelFilter; label: string }[]
            ).map((option) => {
              const checked = levelFilter === option.value;
              return (
                <label
                  key={option.value}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-all ${
                    checked
                      ? "bg-emerald-600/20 border-emerald-500 text-emerald-300 shadow-sm"
                      : "bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700"
                  }`}
                >
                  <input
                    type="radio"
                    name="course-level-filter"
                    value={option.value}
                    checked={checked}
                    onChange={() => setLevelFilter(option.value)}
                    className="sr-only"
                  />
                  <span
                    className={`w-3 h-3 rounded-full border flex items-center justify-center ${
                      checked
                        ? "border-emerald-400 bg-emerald-500"
                        : "border-zinc-600"
                    }`}
                  >
                    {checked && (
                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                    )}
                  </span>
                  <span>{option.label}</span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Courses Grid */}
        {filteredCourses.length === 0 ? (
          <div className="bg-zinc-900/50 border border-dashed border-zinc-800 rounded-2xl p-10 text-center space-y-3">
            <p className="text-sm text-zinc-400">
              Nenhuma formação encontrada para o filtro selecionado.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Cadastrar Formação</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredCourses.map((course) => (
              <div
                key={course.id}
                className="bg-zinc-900/70 border border-zinc-800 hover:border-emerald-500/40 rounded-2xl overflow-hidden flex flex-col justify-between transition-all"
              >
                <div>
                  <Link
                    href={`/admin/formacoes/${course.id}`}
                    className="block relative h-40 bg-zinc-950 border-b border-zinc-800 overflow-hidden group"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={resolveCourseImageUrl(course.imageUrl)}
                      alt={course.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                      <span
                        className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full backdrop-blur-md border ${
                          course.level === "BASIC_INTERMEDIATE"
                            ? "bg-emerald-950/80 text-emerald-300 border-emerald-500/40"
                            : "bg-amber-950/80 text-amber-300 border-amber-500/40"
                        }`}
                      >
                        {COURSE_LEVEL_LABELS[course.level]}
                      </span>
                    </div>
                    <div className="absolute top-3 right-3">
                      <span
                        className={`text-[11px] font-mono px-2 py-0.5 rounded-full backdrop-blur-md border ${
                          course.published
                            ? "bg-zinc-950/80 text-emerald-400 border-emerald-500/30"
                            : "bg-zinc-950/80 text-zinc-400 border-zinc-700"
                        }`}
                      >
                        {course.published ? "Publicado" : "Rascunho"}
                      </span>
                    </div>
                  </Link>

                  <div className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <Link
                          href={`/admin/formacoes/${course.id}`}
                          className="block text-base font-bold text-white hover:text-emerald-400 transition-colors truncate"
                        >
                          {course.name}
                        </Link>
                        <div className="text-[11px] font-mono text-zinc-400">
                          /{course.slug}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        {course.pricingType === "FREE" ? (
                          <span className="inline-block px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-semibold">
                            Grátis
                          </span>
                        ) : (
                          <div className="space-y-0.5">
                            <div className="text-sm font-bold text-white">
                              {formatCurrency(course.finalPrice)}
                            </div>
                            {course.discount > 0 && (
                              <div className="text-[11px] text-zinc-400">
                                <span className="line-through mr-1">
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

                    <p className="text-xs text-zinc-400 line-clamp-2">
                      {course.description}
                    </p>

                    {course.technologies.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {course.technologies.map((tech) => (
                          <span
                            key={tech}
                            className="text-[11px] px-2 py-0.5 rounded-md bg-zinc-800/90 text-zinc-300 border border-zinc-700/60"
                          >
                            {tech}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-zinc-400 pt-1">
                      <div className="flex items-center gap-1.5 truncate">
                        <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="truncate">
                          {course.modality} • {course.location}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 truncate">
                        <Clock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="truncate">{course.schedule}</span>
                      </div>
                      {course.startDate && (
                        <div className="flex items-center gap-1.5 truncate">
                          <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>
                            Início:{" "}
                            {new Date(course.startDate).toLocaleDateString(
                              "pt-PT"
                            )}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>
                          {course.enrollmentCounts.total} inscrições (
                          {course.enrollmentCounts.pending} pendentes)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-3 border-t border-zinc-800/80 flex items-center justify-between gap-2">
                  <Link
                    href={`/admin/formacoes/${course.id}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-300 border border-emerald-500/30 text-xs font-medium transition-colors"
                  >
                    <Users className="w-3.5 h-3.5" />
                    Ver Detalhes & Inscrições
                  </Link>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(course)}
                      className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors"
                      title="Editar formação"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(course)}
                      disabled={deletingId === course.id}
                      className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 transition-colors disabled:opacity-50"
                      title="Eliminar formação"
                    >
                      {deletingId === course.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Multi-step Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 z-10 bg-zinc-900/95 backdrop-blur border-b border-zinc-800 px-6 py-4 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-white">
                  {editingId ? "Editar Formação" : "Cadastrar Nova Formação"}
                </h2>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Stepper */}
              <div className="grid grid-cols-3 gap-2">
                {MODAL_STEPS.map((item) => {
                  const isActive = currentStep === item.step;
                  const isCompleted = currentStep > item.step;
                  return (
                    <button
                      key={item.step}
                      type="button"
                      onClick={() => handleStepClick(item.step)}
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left text-xs transition-all ${
                        isActive
                          ? "bg-emerald-600/20 border-emerald-500 text-emerald-300 font-semibold"
                          : isCompleted
                          ? "bg-zinc-800/80 border-emerald-500/40 text-zinc-200"
                          : "bg-zinc-950/60 border-zinc-800 text-zinc-400"
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                          isActive
                            ? "bg-emerald-500 text-white"
                            : isCompleted
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-zinc-800 text-zinc-400"
                        }`}
                      >
                        {isCompleted ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          item.step
                        )}
                      </span>
                      <span className="truncate">{item.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              {stepError && (
                <div className="p-3 rounded-xl bg-red-950/80 border border-red-700 text-red-200 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{stepError}</span>
                </div>
              )}

              {/* STEP 1 */}
              {currentStep === 1 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Nome do Curso *
                      </label>
                      <input
                        type="text"
                        value={form.name}
                        onChange={(e) => {
                          const nextName = e.target.value;
                          setForm((prev) => ({
                            ...prev,
                            name: nextName,
                            slug: slugTouched
                              ? prev.slug
                              : slugifyClient(nextName),
                          }));
                        }}
                        placeholder="Ex: Full Stack com Next.js"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Slug *
                      </label>
                      <input
                        type="text"
                        value={form.slug}
                        onChange={(e) => {
                          setSlugTouched(true);
                          setForm((prev) => ({
                            ...prev,
                            slug: e.target.value,
                          }));
                        }}
                        placeholder="full-stack-com-nextjs"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm font-mono text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Nível *
                      </label>
                      <select
                        value={form.level}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            level: e.target.value as CourseLevel,
                          }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                      >
                        <option value="BASIC_INTERMEDIATE">
                          Nível Básico ao Intermediário
                        </option>
                        <option value="ADVANCED">Nível Avançado</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Tecnologias (separadas por vírgula)
                      </label>
                      <input
                        type="text"
                        value={form.technologiesText}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            technologiesText: e.target.value,
                          }))
                        }
                        placeholder="React, Next.js, TypeScript, Prisma"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Descrição *
                    </label>
                    <textarea
                      rows={4}
                      value={form.description}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          description: e.target.value,
                        }))
                      }
                      placeholder="Descreva os objetivos, público-alvo e conteúdo da formação..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              )}

              {/* STEP 2 */}
              {currentStep === 2 && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Tipo *
                      </label>
                      <select
                        value={form.pricingType}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            pricingType: e.target.value as CoursePricingType,
                          }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                      >
                        <option value="FREE">Grátis</option>
                        <option value="PAID">Pago</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Preço
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        disabled={form.pricingType === "FREE"}
                        value={form.pricingType === "FREE" ? "0" : form.price}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            price: e.target.value,
                          }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white disabled:opacity-50 focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Desconto (%)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        disabled={form.pricingType === "FREE"}
                        value={
                          form.pricingType === "FREE" ? "0" : form.discount
                        }
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            discount: e.target.value,
                          }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white disabled:opacity-50 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  {form.pricingType === "PAID" && (
                    <div className="text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3.5 py-2">
                      Preço final com desconto:{" "}
                      <strong>{formatCurrency(previewFinalPrice)}</strong>
                    </div>
                  )}

                  {/* Cover Image Section */}
                  <div className="space-y-3 border-t border-zinc-800 pt-4">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                        <ImageIcon className="w-4 h-4 text-emerald-400" />
                        <span>
                          Imagem de Capa (URL externa ou arquivo local)
                        </span>
                      </label>

                      {form.imageUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({ ...prev, imageUrl: "" }))
                          }
                          className="text-[11px] text-zinc-400 hover:text-white underline"
                        >
                          Usar imagem padrão
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
                      <div className="sm:col-span-1 rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950 h-28">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={resolveCourseImageUrl(form.imageUrl)}
                          alt="Pré-visualização da capa"
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="sm:col-span-2 space-y-2.5">
                        <input
                          type="text"
                          value={form.imageUrl}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              imageUrl: e.target.value,
                            }))
                          }
                          placeholder="https://... (deixe vazio para usar padrão)"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-emerald-500"
                        />

                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            onChange={handleImageUpload}
                            className="hidden"
                          />
                          <button
                            type="button"
                            disabled={uploadingImage}
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 border border-zinc-700 disabled:opacity-50 transition-colors"
                          >
                            {uploadingImage ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Enviando...</span>
                              </>
                            ) : (
                              <>
                                <Upload className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Enviar arquivo local (R2)</span>
                              </>
                            )}
                          </button>
                          <span className="text-[11px] text-zinc-500">
                            PNG, JPG, WEBP ou GIF até 5MB.
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3 */}
              {currentStep === 3 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Modalidade
                      </label>
                      <select
                        value={form.modality}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            modality: e.target.value,
                          }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                      >
                        <option value="Online">Online</option>
                        <option value="Presencial">Presencial</option>
                        <option value="Híbrido">Híbrido</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Local *
                      </label>
                      <input
                        type="text"
                        value={form.location}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            location: e.target.value,
                          }))
                        }
                        placeholder="Ex: Zoom / Google Meet ou Sala 2, Luanda"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-2">
                      Dias da Aula *
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {WEEK_DAYS.map((day) => {
                        const selected = form.classDays.includes(day.id);
                        return (
                          <button
                            key={day.id}
                            type="button"
                            onClick={() =>
                              setForm((prev) => ({
                                ...prev,
                                classDays: selected
                                  ? prev.classDays.filter((d) => d !== day.id)
                                  : [...prev.classDays, day.id],
                              }))
                            }
                            className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-all ${
                              selected
                                ? "bg-emerald-600/25 border-emerald-500 text-emerald-300"
                                : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700"
                            }`}
                          >
                            {day.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Hora de Início da Aula *
                      </label>
                      <input
                        type="time"
                        value={form.classStartTime}
                        onChange={(e) => {
                          const nextStart = e.target.value;
                          const diff = computeHoursDiff(
                            nextStart,
                            form.classEndTime
                          );
                          setForm((prev) => ({
                            ...prev,
                            classStartTime: nextStart,
                            hoursPerDay: diff ? String(diff) : prev.hoursPerDay,
                          }));
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Hora de Fim da Aula *
                      </label>
                      <input
                        type="time"
                        value={form.classEndTime}
                        onChange={(e) => {
                          const nextEnd = e.target.value;
                          const diff = computeHoursDiff(
                            form.classStartTime,
                            nextEnd
                          );
                          setForm((prev) => ({
                            ...prev,
                            classEndTime: nextEnd,
                            hoursPerDay: diff ? String(diff) : prev.hoursPerDay,
                          }));
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Duração / Carga Horária Total (horas) *
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="0.5"
                        value={form.totalHours}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            totalHours: e.target.value,
                          }))
                        }
                        placeholder="Ex: 40"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Horas por Dia *
                      </label>
                      <input
                        type="number"
                        min="0.5"
                        step="0.5"
                        value={form.hoursPerDay}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            hoursPerDay: e.target.value,
                          }))
                        }
                        placeholder="Ex: 2"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  {workloadSummary && (
                    <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Duração calculada:{" "}
                        <strong>{workloadSummary.label}</strong>
                      </span>
                      {workloadSummary.calendarNote && (
                        <span className="text-emerald-400/90 font-mono">
                          {workloadSummary.calendarNote}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Data de Início
                      </label>
                      <input
                        type="date"
                        value={form.startDate}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            startDate: e.target.value,
                          }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Data de Término
                      </label>
                      <input
                        type="date"
                        value={form.endDate}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            endDate: e.target.value,
                          }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Máximo de Vagas
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={form.maxStudents}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            maxStudents: e.target.value,
                          }))
                        }
                        placeholder="Ilimitado"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer pt-2">
                    <input
                      type="checkbox"
                      checked={form.published}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          published: e.target.checked,
                        }))
                      }
                      className="rounded border-zinc-700 bg-zinc-950 text-emerald-500 focus:ring-emerald-500"
                    />
                    <span>
                      Publicado (disponível na API pública para inscrições)
                    </span>
                  </label>
                </div>
              )}

              {/* Modal Footer Navigation */}
              <div className="flex items-center justify-between gap-3 pt-4 border-t border-zinc-800">
                <div>
                  {currentStep > 1 ? (
                    <button
                      type="button"
                      onClick={handlePrevStep}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 transition-colors"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Anterior</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 transition-colors"
                    >
                      Cancelar
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {currentStep < 3 ? (
                    <button
                      type="button"
                      onClick={handleNextStep}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white shadow-md shadow-emerald-600/30 transition-all"
                    >
                      <span>Próximo</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={submitting || uploadingImage}
                      className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white shadow-md shadow-emerald-600/30 disabled:opacity-50 transition-all"
                    >
                      {submitting && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>
                        {editingId
                          ? "Salvar Alterações"
                          : "Cadastrar Formação"}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {courseToDelete && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-course-title"
          aria-describedby="delete-course-description"
        >
          <form
            onSubmit={confirmDelete}
            className="w-full max-w-md space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/10 text-red-400">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div>
                <h2 id="delete-course-title" className="text-lg font-semibold text-white">
                  Eliminar formação?
                </h2>
                <p id="delete-course-description" className="mt-1 text-sm text-zinc-400">
                  A formação “{courseToDelete.name}” e todas as inscrições
                  associadas serão eliminadas. Esta ação não pode ser desfeita.
                </p>
              </div>
            </div>

            {courseToDelete.enrollmentCounts.approved > 0 && (
              <div className="space-y-2">
                <p className="text-sm text-amber-300">
                  Esta formação tem {courseToDelete.enrollmentCounts.approved}{" "}
                  inscrição(ões) aprovada(s). Confirme a sua senha de
                  administrador para autorizar a exclusão.
                </p>
                <label
                  htmlFor="delete-course-password"
                  className="block text-xs font-medium text-zinc-300"
                >
                  Senha atual do administrador
                </label>
                <input
                  id="delete-course-password"
                  type="password"
                  autoComplete="current-password"
                  value={deletePassword}
                  onChange={(event) => {
                    setDeletePassword(event.target.value);
                    setDeleteError(null);
                  }}
                  required
                  maxLength={128}
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            )}

            {deleteError && (
              <p role="alert" className="text-sm text-red-300">
                {deleteError}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCourseToDelete(null);
                  setDeletePassword("");
                  setDeleteError(null);
                }}
                disabled={deletingId === courseToDelete.id}
                className="rounded-xl bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-700 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={deletingId === courseToDelete.id}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50"
              >
                {deletingId === courseToDelete.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
                Eliminar formação
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
