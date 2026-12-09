import { useCallback, useEffect, useState } from "react";
import {
  Activity as ActivityIcon,
  ArrowUpRight,
  BriefcaseBusiness,
  CheckCircle2,
  CircleAlert,
  Clock3,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Play,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  UserRound,
  X,
} from "lucide-react";
import {
  api,
  dateTime,
  downloadResume,
  type Activity,
  type Answer,
  type Application,
  type ApplicationLog,
  type Job,
  type Overview,
  type Profile,
  type Resume,
  type Settings,
} from "./api";

type Page =
  | "dashboard"
  | "jobs"
  | "applications"
  | "activity"
  | "profile"
  | "resumes"
  | "settings"
  | "integrations";
type Integration = { source: string; collection: string; submission: string };

const nav: { id: Page; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "Visão geral", icon: LayoutDashboard },
  { id: "jobs", label: "Vagas", icon: BriefcaseBusiness },
  { id: "applications", label: "Candidaturas", icon: CheckCircle2 },
  { id: "activity", label: "Atividades", icon: ActivityIcon },
  { id: "profile", label: "Meu perfil", icon: UserRound },
  { id: "resumes", label: "Currículos", icon: FileText },
  { id: "settings", label: "Configurações", icon: Settings2 },
  { id: "integrations", label: "Integrações", icon: SlidersHorizontal },
];

const statusLabel: Record<string, string> = {
  manual_action_required: "Ação manual",
  submitted: "Enviada",
  interview: "Entrevista",
  rejected_by_company: "Não selecionada",
  hired: "Contratado",
  withdrawn: "Retirada",
  failed: "Falha",
};
const eventLabel: Record<string, string> = {
  job_discovered: "Vaga encontrada",
  job_analyzed: "Compatibilidade calculada",
  job_discarded: "Vaga descartada",
  application_prepared: "Candidatura preparada",
  application_status_changed: "Status atualizado",
  answer_prepared: "Resposta preparada",
  answer_pending: "Resposta pendente",
  run_started: "Coleta iniciada",
  run_completed: "Coleta concluída",
  run_failed: "Falha na coleta",
  run_queued: "Coleta solicitada",
  resume_added: "Currículo adicionado",
  profile_updated: "Perfil atualizado",
  experience_added: "Experiência adicionada",
  settings_updated: "Configurações atualizadas",
};

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty">
      <CircleAlert size={22} aria-hidden="true" />
      <strong>{title}</strong>
      <p>{text}</p>
    </div>
  );
}

function Button({
  children,
  onClick,
  variant = "primary",
  disabled = false,
}: {
  children: React.ReactNode;
  onClick: () => void;
  variant?: "primary" | "secondary" | "quiet";
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={`button ${variant}`}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

function Score({ score }: { score: number | undefined }) {
  if (score === undefined) return <span className="muted">Não analisada</span>;
  return (
    <span
      className={`score ${score >= 80 ? "strong" : score >= 70 ? "good" : "low"}`}
    >
      {score.toFixed(0)}%
    </span>
  );
}

export default function App() {
  const [token, setToken] = useState(
    sessionStorage.getItem("jobhunter_token") || "",
  );
  const [tokenInput, setTokenInput] = useState("");
  const [page, setPage] = useState<Page>("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [selectedApplication, setSelectedApplication] =
    useState<Application | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [applicationLogs, setApplicationLogs] = useState<ApplicationLog[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const load = useCallback(async () => {
    if (!sessionStorage.getItem("jobhunter_token")) return;
    setLoading(true);
    try {
      const [o, j, a, activity, p, s, r, i] = await Promise.all([
        api<Overview>("/api/dashboard/overview"),
        api<Job[]>("/api/jobs"),
        api<Application[]>("/api/applications"),
        api<Activity[]>("/api/dashboard/activity"),
        api<Profile>("/api/profile"),
        api<Settings>("/api/settings"),
        api<Resume[]>("/api/resumes"),
        api<Integration[]>("/api/integrations"),
      ]);
      setOverview(o);
      setJobs(j);
      setApplications(a);
      setActivities(activity);
      setProfile(p);
      setSettings(s);
      setResumes(r);
      setIntegrations(i);
      setSelectedJob((previous) =>
        previous ? j.find((item) => item.id === previous.id) || null : null,
      );
      setSelectedApplication((previous) =>
        previous ? a.find((item) => item.id === previous.id) || null : null,
      );
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Erro ao carregar dados",
      );
      if (!sessionStorage.getItem("jobhunter_token")) setToken("");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) void load();
  }, [token, load]);
  useEffect(() => {
    if (!selectedApplication) {
      setAnswers([]);
      setApplicationLogs([]);
      return;
    }
    const id = selectedApplication.id;
    void Promise.all([
      api<Answer[]>(`/api/applications/${id}/answers`),
      api<ApplicationLog[]>(`/api/applications/${id}/logs`),
    ])
      .then(([nextAnswers, nextLogs]) => {
        setAnswers(nextAnswers);
        setApplicationLogs(nextLogs);
      })
      .catch(() => {
        setAnswers([]);
        setApplicationLogs([]);
      });
  }, [selectedApplication]);

  async function action(fn: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      setNotice(message);
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Operação não concluída",
      );
    } finally {
      setBusy(false);
    }
  }

  function login() {
    if (!tokenInput.trim()) return;
    sessionStorage.setItem("jobhunter_token", tokenInput.trim());
    setToken(tokenInput.trim());
    setTokenInput("");
  }

  if (!token)
    return (
      <main className="login-wrap">
        <section className="login-card">
          <div className="brand-icon">
            <BriefcaseBusiness size={23} />
          </div>
          <p className="eyebrow">SEU PAINEL LOCAL</p>
          <h1>
            JobHunter <span>AI</span>
          </h1>
          <p className="muted">
            Acesse vagas, análises e candidaturas em um só lugar.
          </p>
          {error && (
            <div className="alert error" role="alert">
              {error}
            </div>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              login();
            }}
          >
            <label htmlFor="token">Token de acesso local</label>
            <input
              id="token"
              type="password"
              value={tokenInput}
              onChange={(event) => setTokenInput(event.target.value)}
              autoComplete="off"
              placeholder="Cole o APP_TOKEN do arquivo .env"
              required
            />
            <button className="button primary full" type="submit">
              Entrar no painel
            </button>
          </form>
          <small>O token permanece apenas nesta sessão do navegador.</small>
        </section>
      </main>
    );

  const filteredJobs = jobs.filter(
    (job) =>
      `${job.title} ${job.company}`
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (statusFilter === "all" ||
        (statusFilter === "unanalyzed"
          ? !job.match
          : statusFilter === "qualified"
            ? (job.match?.score || 0) >= (settings?.min_match_score || 70)
            : statusFilter === "discarded"
              ? job.discarded
              : !!job.application_id)),
  );
  const filteredApplications = applications.filter(
    (application) =>
      `${application.job.title} ${application.job.company}`
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (statusFilter === "all" || application.status === statusFilter),
  );
  const title = nav.find((item) => item.id === page)?.label || "";

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="sidebar-brand">
          <div className="brand-icon">
            <BriefcaseBusiness size={20} />
          </div>
          <div>
            <strong>
              JobHunter <span>AI</span>
            </strong>
            <small>PAINEL DE CANDIDATURAS</small>
          </div>
          <button
            className="mobile-close"
            aria-label="Fechar menu"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={20} />
          </button>
        </div>
        <div className="nav-label">ESPAÇO DE TRABALHO</div>
        <nav aria-label="Navegação principal">
          {nav.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${page === item.id ? "active" : ""}`}
              onClick={() => {
                setPage(item.id);
                setSidebarOpen(false);
                setSearch("");
                setStatusFilter("all");
              }}
            >
              <item.icon size={19} strokeWidth={1.9} />
              <span>{item.label}</span>
              {item.id === "applications" &&
                overview &&
                overview.manual_pending > 0 && <b>{overview.manual_pending}</b>}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="source-indicator">
            <span className="live-dot" /> Gupy · coleta oficial
          </div>
          <button
            className="logout"
            onClick={() => {
              sessionStorage.removeItem("jobhunter_token");
              setToken("");
            }}
          >
            <LogOut size={17} /> Sair da sessão
          </button>
        </div>
      </aside>
      {sidebarOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="Fechar menu"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <div className="main-area">
        <header className="topbar">
          <button
            className="menu-button"
            aria-label="Abrir menu"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu size={22} />
          </button>
          <div className="breadcrumb">
            JobHunter AI <span>/</span> <strong>{title}</strong>
          </div>
          <div className="topbar-actions">
            <span className="local-label">
              <span className="live-dot" /> Sistema local
            </span>
            <button
              className="icon-button"
              aria-label="Atualizar dados"
              title="Atualizar dados"
              onClick={() => void load()}
              disabled={loading}
            >
              <RefreshCw size={18} className={loading ? "spin" : ""} />
            </button>
          </div>
        </header>
        <main className="content">
          {error && (
            <div className="alert error" role="alert">
              <CircleAlert size={18} /> {error}
              <button aria-label="Fechar alerta" onClick={() => setError("")}>
                <X size={17} />
              </button>
            </div>
          )}
          {notice && (
            <div className="alert success" role="status">
              <CheckCircle2 size={18} /> {notice}
              <button aria-label="Fechar aviso" onClick={() => setNotice("")}>
                <X size={17} />
              </button>
            </div>
          )}

          {page === "dashboard" && (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">ACOMPANHAMENTO</p>
                  <h1>Visão geral</h1>
                  <p>O que foi encontrado, analisado e preparado até agora.</p>
                </div>
                <Button
                  onClick={() =>
                    void action(
                      () => api("/api/scheduler/run-now", "POST"),
                      "Coleta solicitada. Atualize em alguns instantes.",
                    )
                  }
                  disabled={busy}
                >
                  <Play size={16} fill="currentColor" /> Buscar vagas agora
                </Button>
              </div>
              <div className="stats-grid">
                {(
                  [
                    ["Vagas encontradas", overview?.jobs, BriefcaseBusiness],
                    ["Analisadas", overview?.analyzed, Search],
                    ["Compatíveis", overview?.qualified, CheckCircle2],
                    ["Ação manual", overview?.manual_pending, Clock3],
                    ["Enviadas", overview?.submitted, ArrowUpRight],
                    ["Entrevistas", overview?.interviews, UserRound],
                  ] as const
                ).map(([label, value, Icon]) => (
                  <div className="stat" key={label}>
                    <div className="stat-head">
                      <span>{label}</span>
                      <Icon size={18} />
                    </div>
                    <strong>{value ?? "—"}</strong>
                  </div>
                ))}
              </div>
              <div className="dashboard-grid">
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>Vagas recentes</h2>
                      <p>Últimas oportunidades da coleta</p>
                    </div>
                    <button
                      className="text-link"
                      onClick={() => setPage("jobs")}
                    >
                      Ver todas <ArrowUpRight size={16} />
                    </button>
                  </div>
                  {jobs.length ? (
                    jobs.slice(0, 5).map((job) => (
                      <button
                        className="recent-job"
                        key={job.id}
                        onClick={() => setSelectedJob(job)}
                      >
                        <span className="job-avatar">
                          {job.company.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="recent-job-info">
                          <strong>{job.title}</strong>
                          <small>
                            {job.company} ·{" "}
                            {job.modality === "remote"
                              ? "Remoto"
                              : job.modality === "hybrid"
                                ? "Híbrido"
                                : job.modality === "on-site"
                                  ? "Presencial"
                                  : "Modalidade não informada"}
                          </small>
                        </span>
                        <Score score={job.match?.score} />
                      </button>
                    ))
                  ) : (
                    <Empty
                      title="Nenhuma vaga encontrada"
                      text="Use “Buscar vagas agora” para iniciar a primeira coleta."
                    />
                  )}
                </section>
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>Atividade recente</h2>
                      <p>Histórico das operações</p>
                    </div>
                    <button
                      className="text-link"
                      onClick={() => setPage("activity")}
                    >
                      Ver histórico <ArrowUpRight size={16} />
                    </button>
                  </div>
                  {activities.length ? (
                    activities.slice(0, 6).map((item) => (
                      <div className="activity-row" key={item.id}>
                        <span className="activity-dot" />
                        <div>
                          <strong>
                            {eventLabel[item.event] || item.event}
                          </strong>
                          <p>{item.detail || "Operação registrada"}</p>
                          <small>{dateTime(item.created_at)}</small>
                        </div>
                      </div>
                    ))
                  ) : (
                    <Empty
                      title="Sem atividades ainda"
                      text="As coletas e ações aparecerão aqui."
                    />
                  )}
                </section>
              </div>
            </>
          )}

          {page === "jobs" && (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">OPORTUNIDADES</p>
                  <h1>Vagas encontradas</h1>
                  <p>
                    {jobs.length} oportunidades registradas, inclusive as não
                    analisadas.
                  </p>
                </div>
                <Button
                  onClick={() =>
                    void action(
                      () => api("/api/scheduler/run-now", "POST"),
                      "Coleta solicitada.",
                    )
                  }
                  disabled={busy}
                >
                  <Play size={16} /> Nova coleta
                </Button>
              </div>
              <div className="filterbar">
                <div className="search-field">
                  <Search size={18} />
                  <input
                    aria-label="Buscar vaga ou empresa"
                    placeholder="Buscar vaga ou empresa"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </div>
                <select
                  aria-label="Filtrar vagas"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  <option value="all">Todas as vagas</option>
                  <option value="unanalyzed">Não analisadas</option>
                  <option value="qualified">Compatíveis</option>
                  <option value="prepared">Com candidatura</option>
                  <option value="discarded">Descartadas</option>
                </select>
              </div>
              <section className="panel table-panel">
                {filteredJobs.length ? (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Vaga</th>
                          <th>Plataforma</th>
                          <th>Modalidade</th>
                          <th>Compatibilidade</th>
                          <th>Descoberta</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredJobs.map((job) => (
                          <tr key={job.id}>
                            <td>
                              <strong>{job.title}</strong>
                              <small>{job.company}</small>
                            </td>
                            <td>Gupy</td>
                            <td>
                              {job.modality === "remote"
                                ? "Remoto"
                                : job.modality === "hybrid"
                                  ? "Híbrido"
                                  : job.modality === "on-site"
                                    ? "Presencial"
                                    : "Não informada"}
                            </td>
                            <td>
                              <Score score={job.match?.score} />
                            </td>
                            <td>{dateTime(job.discovered_at)}</td>
                            <td>
                              <button
                                className="row-action"
                                onClick={() => setSelectedJob(job)}
                              >
                                Detalhes <ArrowUpRight size={15} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty
                    title="Nenhuma vaga nesta lista"
                    text="Ajuste os filtros ou inicie uma coleta."
                  />
                )}
              </section>
            </>
          )}

          {page === "applications" && (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">ACOMPANHAMENTO</p>
                  <h1>Candidaturas</h1>
                  <p>Histórico de cada candidatura preparada ou enviada.</p>
                </div>
              </div>
              <div className="filterbar">
                <div className="search-field">
                  <Search size={18} />
                  <input
                    aria-label="Buscar candidatura"
                    placeholder="Buscar vaga ou empresa"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </div>
                <select
                  aria-label="Filtrar status"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  <option value="all">Todos os status</option>
                  {Object.entries(statusLabel).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <section className="panel table-panel">
                {filteredApplications.length ? (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Vaga</th>
                          <th>Compatibilidade</th>
                          <th>Currículo</th>
                          <th>Preparada em</th>
                          <th>Status</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredApplications.map((application) => (
                          <tr key={application.id}>
                            <td>
                              <strong>{application.job.title}</strong>
                              <small>{application.job.company} · Gupy</small>
                            </td>
                            <td>
                              <Score score={application.job.match?.score} />
                            </td>
                            <td>{application.resume?.filename || "—"}</td>
                            <td>{dateTime(application.created_at)}</td>
                            <td>
                              <span
                                className={`status ${application.status === "submitted" ? "submitted" : ""}`}
                              >
                                {statusLabel[application.status] ||
                                  application.status}
                              </span>
                            </td>
                            <td>
                              <button
                                className="row-action"
                                onClick={() =>
                                  setSelectedApplication(application)
                                }
                              >
                                Detalhes <ArrowUpRight size={15} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty
                    title="Nenhuma candidatura"
                    text="Analise uma vaga e cadastre um currículo para preparar a primeira."
                  />
                )}
              </section>
            </>
          )}

          {page === "activity" && (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">RASTREABILIDADE</p>
                  <h1>Atividades</h1>
                  <p>
                    Eventos persistidos de coletas, análises e candidaturas.
                  </p>
                </div>
              </div>
              <section className="panel activity-panel">
                {activities.length ? (
                  activities.map((item) => (
                    <div className="activity-row" key={item.id}>
                      <span className="activity-dot" />
                      <div>
                        <strong>{eventLabel[item.event] || item.event}</strong>
                        <p>{item.detail || "Operação registrada"}</p>
                        <small>{dateTime(item.created_at)}</small>
                      </div>
                    </div>
                  ))
                ) : (
                  <Empty
                    title="Sem eventos"
                    text="As operações serão registradas automaticamente."
                  />
                )}
              </section>
            </>
          )}

          {page === "profile" && profile && (
            <ProfilePage
              profile={profile}
              onSave={(body) =>
                action(
                  () => api("/api/profile", "PUT", body),
                  "Perfil atualizado.",
                )
              }
              onExperience={(body) =>
                action(
                  () => api("/api/profile/experiences", "POST", body),
                  "Experiência registrada.",
                )
              }
              busy={busy}
            />
          )}
          {page === "resumes" && (
            <ResumesPage
              resumes={resumes}
              onUpload={(body) =>
                action(
                  () => api("/api/resumes", "POST", body),
                  "Currículo adicionado.",
                )
              }
              onDownload={(resume) =>
                void action(() => downloadResume(resume), "Download iniciado.")
              }
              busy={busy}
            />
          )}
          {page === "settings" && settings && (
            <SettingsPage
              settings={settings}
              onSave={(body) =>
                action(
                  () => api("/api/settings", "PUT", body),
                  "Configurações salvas.",
                )
              }
              busy={busy}
            />
          )}
          {page === "integrations" && (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">FONTES</p>
                  <h1>Integrações</h1>
                  <p>Estado real de cada plataforma planejada.</p>
                </div>
              </div>
              <div className="integration-grid">
                {integrations.map((item) => (
                  <section className="panel integration" key={item.source}>
                    <div className="integration-icon">
                      {item.source.slice(0, 1).toUpperCase()}
                    </div>
                    <h2>
                      {item.source === "gupy"
                        ? "Gupy"
                        : item.source === "linkedin"
                          ? "LinkedIn"
                          : item.source === "indeed"
                            ? "Indeed"
                            : item.source === "infojobs"
                              ? "InfoJobs"
                              : "ProgramaThor"}
                    </h2>
                    <p>
                      {item.collection === "available"
                        ? "Coleta via MCP oficial para candidatos."
                        : "Coleta ainda não implementada."}
                    </p>
                    <span
                      className={`status ${item.collection === "available" ? "submitted" : ""}`}
                    >
                      {item.collection === "available"
                        ? "Coleta disponível"
                        : "Pendente"}
                    </span>
                    <small>Envio: conclusão manual</small>
                  </section>
                ))}
              </div>
            </>
          )}
        </main>
      </div>

      {(selectedJob || selectedApplication) && (
        <div
          className="drawer-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedJob(null);
              setSelectedApplication(null);
            }
          }}
        >
          <aside
            className="drawer"
            aria-label="Detalhes"
            role="dialog"
            aria-modal="true"
          >
            <div className="drawer-head">
              <span>DETALHES</span>
              <button
                className="icon-button"
                aria-label="Fechar detalhes"
                onClick={() => {
                  setSelectedJob(null);
                  setSelectedApplication(null);
                }}
              >
                <X size={20} />
              </button>
            </div>
            {selectedJob && (
              <JobDetails
                job={selectedJob}
                busy={busy}
                onAnalyze={() =>
                  void action(
                    () => api(`/api/jobs/${selectedJob.id}/analyze`, "POST"),
                    "Vaga analisada.",
                  )
                }
                onPrepare={() =>
                  void action(
                    () =>
                      api(
                        `/api/jobs/${selectedJob.id}/prepare-application`,
                        "POST",
                      ),
                    "Candidatura preparada para conclusão manual.",
                  )
                }
                onDiscard={() =>
                  void action(
                    () => api(`/api/jobs/${selectedJob.id}/discard`, "POST"),
                    "Vaga descartada.",
                  )
                }
              />
            )}
            {selectedApplication && (
              <ApplicationDetails
                application={selectedApplication}
                answers={answers}
                logs={applicationLogs}
                busy={busy}
                onStatus={(status, evidence) =>
                  void action(
                    () =>
                      api(
                        `/api/applications/${selectedApplication.id}/status`,
                        "PATCH",
                        { status, evidence },
                      ),
                    "Status atualizado.",
                  )
                }
                onAnswer={(question) =>
                  void action(
                    () =>
                      api(
                        `/api/applications/${selectedApplication.id}/answers`,
                        "POST",
                        { question },
                      ),
                    "Pergunta registrada. Veja a resposta ou pendência nos detalhes.",
                  )
                }
                onDownload={(resume) =>
                  void action(
                    () => downloadResume(resume),
                    "Download iniciado.",
                  )
                }
              />
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

function JobDetails({
  job,
  busy,
  onAnalyze,
  onPrepare,
  onDiscard,
}: {
  job: Job;
  busy: boolean;
  onAnalyze: () => void;
  onPrepare: () => void;
  onDiscard: () => void;
}) {
  return (
    <div className="drawer-body">
      <p className="eyebrow">
        {job.source.toUpperCase()} ·{" "}
        {job.modality === "remote"
          ? "REMOTO"
          : job.modality === "hybrid"
            ? "HÍBRIDO"
            : job.modality === "on-site"
              ? "PRESENCIAL"
              : "MODALIDADE NÃO INFORMADA"}
      </p>
      <h2>{job.title}</h2>
      <p className="drawer-subtitle">
        {job.company} · {job.location || "Local não informado"}
      </p>
      <div className="detail-actions">
        <a
          className="button secondary"
          href={job.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Abrir vaga <ArrowUpRight size={16} />
        </a>
        {!job.discarded && !job.match && (
          <Button onClick={onAnalyze} disabled={busy}>
            Analisar com IA
          </Button>
        )}
        {!job.discarded && job.match && !job.application_id && (
          <Button onClick={onPrepare} disabled={busy}>
            Preparar candidatura
          </Button>
        )}
      </div>
      <div className="detail-block">
        <h3>Remuneração</h3>
        <p>{job.salary_label}</p>
      </div>
      {job.match && (
        <div className="detail-block">
          <h3>
            Compatibilidade <Score score={job.match.score} />
          </h3>
          <p>{job.match.explanation}</p>
          <div className="skill-group">
            <strong>Requisitos encontrados</strong>
            <div>
              {job.match.found.length ? (
                job.match.found.map((skill) => (
                  <span className="skill found" key={skill}>
                    {skill}
                  </span>
                ))
              ) : (
                <span className="muted">Nenhum identificado</span>
              )}
            </div>
          </div>
          <div className="skill-group">
            <strong>Requisitos ausentes</strong>
            <div>
              {job.match.missing.length ? (
                job.match.missing.map((skill) => (
                  <span className="skill missing" key={skill}>
                    {skill}
                  </span>
                ))
              ) : (
                <span className="muted">Nenhum identificado</span>
              )}
            </div>
          </div>
        </div>
      )}
      <div className="detail-block">
        <h3>Descrição da vaga</h3>
        <p className="job-description">{job.description}</p>
      </div>
      {!job.discarded && (
        <button
          className="text-link danger"
          onClick={onDiscard}
          disabled={busy}
        >
          Descartar vaga
        </button>
      )}
    </div>
  );
}

function ApplicationDetails({
  application,
  answers,
  logs,
  busy,
  onStatus,
  onAnswer,
  onDownload,
}: {
  application: Application;
  answers: Answer[];
  logs: ApplicationLog[];
  busy: boolean;
  onStatus: (status: string, evidence?: string) => void;
  onAnswer: (question: string) => void;
  onDownload: (resume: Resume) => void;
}) {
  const [evidence, setEvidence] = useState("");
  const [question, setQuestion] = useState("");
  return (
    <div className="drawer-body">
      <p className="eyebrow">CANDIDATURA #{application.id}</p>
      <h2>{application.job.title}</h2>
      <p className="drawer-subtitle">{application.job.company}</p>
      <div className="detail-block">
        <h3>Situação</h3>
        <span
          className={`status ${application.status === "submitted" ? "submitted" : ""}`}
        >
          {statusLabel[application.status] || application.status}
        </span>
        <p>Preparada em {dateTime(application.created_at)}</p>
        {application.submitted_at && (
          <p>Enviada em {dateTime(application.submitted_at)}</p>
        )}
        {application.confirmation_evidence && (
          <p>
            <strong>Evidência:</strong> {application.confirmation_evidence}
          </p>
        )}
      </div>
      <div className="detail-block">
        <h3>Currículo selecionado</h3>
        <p>
          {application.resume?.filename || "Nenhum"} · versão{" "}
          {application.resume?.version || "—"}
        </p>
        {application.resume && (
          <Button
            variant="secondary"
            onClick={() => onDownload(application.resume!)}
            disabled={busy}
          >
            Baixar currículo
          </Button>
        )}
      </div>
      <div className="detail-block">
        <h3>Respostas do formulário</h3>
        <p>
          Perguntas sobre salário, disponibilidade e competências usam apenas
          dados cadastrados. As demais ficam pendentes.
        </p>
        <label htmlFor="question">Pergunta da plataforma</label>
        <textarea
          id="question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Cole aqui a pergunta do formulário"
        />
        <Button
          variant="secondary"
          onClick={() => {
            onAnswer(question);
            setQuestion("");
          }}
          disabled={busy || question.trim().length < 5}
        >
          Preparar resposta
        </Button>
        {answers.map((item, index) => (
          <div className="answer-row" key={`${item.question}-${index}`}>
            <strong>{item.question}</strong>
            <p>
              {item.answer || "Pendente: informação não cadastrada no perfil."}
            </p>
            <span className={`status ${item.verified ? "submitted" : ""}`}>
              {item.verified ? "Baseada no perfil" : "Pendente"}
            </span>
          </div>
        ))}
      </div>
      <div className="detail-block">
        <h3>Conclusão na plataforma</h3>
        <p>
          O envio automático não está habilitado para esta fonte. Abra a vaga,
          conclua a candidatura e registre a confirmação recebida.
        </p>
        <a
          className="button secondary"
          href={application.job.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Abrir vaga <ArrowUpRight size={16} />
        </a>
        {application.status === "manual_action_required" && (
          <>
            <label htmlFor="evidence">Evidência do recebimento</label>
            <textarea
              id="evidence"
              value={evidence}
              onChange={(event) => setEvidence(event.target.value)}
              placeholder="Ex.: e-mail de confirmação ou número do protocolo"
            />
            <Button
              onClick={() => onStatus("submitted", evidence)}
              disabled={busy || evidence.trim().length < 12}
            >
              Registrar envio confirmado
            </Button>
          </>
        )}
      </div>
      {application.status === "submitted" && (
        <div className="detail-block">
          <h3>Atualizar resultado</h3>
          <div className="detail-actions">
            <Button
              variant="secondary"
              onClick={() => onStatus("interview")}
              disabled={busy}
            >
              Entrevista
            </Button>
            <Button
              variant="secondary"
              onClick={() => onStatus("rejected_by_company")}
              disabled={busy}
            >
              Não selecionada
            </Button>
          </div>
        </div>
      )}
      <div className="detail-block">
        <h3>Histórico</h3>
        {logs.length ? (
          logs.map((item, index) => (
            <div className="history-row" key={`${item.created_at}-${index}`}>
              <strong>{eventLabel[item.event] || item.event}</strong>
              <small>{dateTime(item.created_at)}</small>
              <p>{item.detail}</p>
            </div>
          ))
        ) : (
          <p>Sem eventos vinculados.</p>
        )}
      </div>
    </div>
  );
}

function ProfilePage({
  profile,
  onSave,
  onExperience,
  busy,
}: {
  profile: Profile;
  onSave: (body: Profile) => void;
  onExperience: (body: unknown) => void;
  busy: boolean;
}) {
  const [form, setForm] = useState(profile);
  const [experience, setExperience] = useState({
    company: "",
    role: "",
    started_at: "",
    ended_at: "",
    description: "",
    technologies: "",
  });
  useEffect(() => setForm(profile), [profile]);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">DADOS VERIFICADOS</p>
          <h1>Meu perfil</h1>
          <p>
            Somente informações cadastradas entram nas análises e respostas.
          </p>
        </div>
      </div>
      <div className="form-grid">
        <section className="panel form-panel">
          <h2>Preferências profissionais</h2>
          <label htmlFor="name">Nome</label>
          <input
            id="name"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
          <label htmlFor="roles">
            Cargos desejados <small>um por linha</small>
          </label>
          <textarea
            id="roles"
            rows={4}
            value={form.desired_roles.join("\n")}
            onChange={(event) =>
              setForm({
                ...form,
                desired_roles: event.target.value
                  .split("\n")
                  .map((x) => x.trim())
                  .filter(Boolean),
              })
            }
          />
          <div className="two-cols">
            <div>
              <label htmlFor="clt">Mínimo CLT mensal (R$)</label>
              <input
                id="clt"
                type="number"
                min="0"
                value={form.min_salary_clt}
                onChange={(event) =>
                  setForm({
                    ...form,
                    min_salary_clt: Number(event.target.value),
                  })
                }
              />
            </div>
            <div>
              <label htmlFor="pj">Mínimo PJ mensal (R$)</label>
              <input
                id="pj"
                type="number"
                min="0"
                value={form.min_salary_pj ?? ""}
                onChange={(event) =>
                  setForm({
                    ...form,
                    min_salary_pj: event.target.value
                      ? Number(event.target.value)
                      : null,
                  })
                }
                placeholder="Não definido"
              />
            </div>
          </div>
          <label>Modalidades aceitas</label>
          <div className="modality-options">
            {(
              [
                ["remote", "Remoto"],
                ["hybrid", "Híbrido"],
                ["on-site", "Presencial"],
              ] as const
            ).map(([value, label]) => (
              <label className="check-label" key={value}>
                <input
                  type="checkbox"
                  checked={form.modalities.includes(value)}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      modalities: event.target.checked
                        ? [...form.modalities, value]
                        : form.modalities.filter((item) => item !== value),
                    })
                  }
                />{" "}
                {label}
              </label>
            ))}
          </div>
          <label htmlFor="locations">
            Localizações preferidas <small>uma por linha</small>
          </label>
          <textarea
            id="locations"
            rows={3}
            value={form.locations.join("\n")}
            onChange={(event) =>
              setForm({
                ...form,
                locations: event.target.value
                  .split("\n")
                  .map((x) => x.trim())
                  .filter(Boolean),
              })
            }
          />
          <label htmlFor="availability">Disponibilidade</label>
          <input
            id="availability"
            value={form.availability ?? ""}
            onChange={(event) =>
              setForm({ ...form, availability: event.target.value || null })
            }
            placeholder="Não informada"
          />
          <label htmlFor="skills">
            Competências <small>uma por linha</small>
          </label>
          <textarea
            id="skills"
            rows={8}
            value={form.skills.join("\n")}
            onChange={(event) =>
              setForm({
                ...form,
                skills: event.target.value
                  .split("\n")
                  .map((x) => x.trim())
                  .filter(Boolean),
              })
            }
          />
          <Button onClick={() => onSave(form)} disabled={busy}>
            Salvar perfil
          </Button>
        </section>
        <section className="panel form-panel">
          <h2>Experiências</h2>
          {profile.experiences.length ? (
            profile.experiences.map((item) => (
              <div className="experience" key={item.id}>
                <strong>{item.role}</strong>
                <p>
                  {item.company} · {item.started_at} até{" "}
                  {item.ended_at || "atual"}
                </p>
                <small>{item.description}</small>
              </div>
            ))
          ) : (
            <p className="muted">
              Nenhuma experiência cadastrada. O sistema não vai presumir tempo
              de atuação.
            </p>
          )}
          <h3>Adicionar experiência</h3>
          <label htmlFor="company">Empresa</label>
          <input
            id="company"
            value={experience.company}
            onChange={(event) =>
              setExperience({ ...experience, company: event.target.value })
            }
          />
          <label htmlFor="role">Cargo</label>
          <input
            id="role"
            value={experience.role}
            onChange={(event) =>
              setExperience({ ...experience, role: event.target.value })
            }
          />
          <div className="two-cols">
            <div>
              <label htmlFor="started">Início</label>
              <input
                id="started"
                type="date"
                value={experience.started_at}
                onChange={(event) =>
                  setExperience({
                    ...experience,
                    started_at: event.target.value,
                  })
                }
              />
            </div>
            <div>
              <label htmlFor="ended">Término</label>
              <input
                id="ended"
                type="date"
                value={experience.ended_at}
                onChange={(event) =>
                  setExperience({ ...experience, ended_at: event.target.value })
                }
              />
            </div>
          </div>
          <label htmlFor="description">Atividades</label>
          <textarea
            id="description"
            rows={4}
            value={experience.description}
            onChange={(event) =>
              setExperience({ ...experience, description: event.target.value })
            }
          />
          <Button
            variant="secondary"
            onClick={() => {
              onExperience({
                ...experience,
                ended_at: experience.ended_at || null,
                technologies: experience.technologies
                  .split(",")
                  .map((x) => x.trim())
                  .filter(Boolean),
              });
              setExperience({
                company: "",
                role: "",
                started_at: "",
                ended_at: "",
                description: "",
                technologies: "",
              });
            }}
            disabled={
              busy ||
              !experience.company ||
              !experience.role ||
              !experience.started_at
            }
          >
            Adicionar experiência
          </Button>
        </section>
      </div>
    </>
  );
}

function ResumesPage({
  resumes,
  onUpload,
  onDownload,
  busy,
}: {
  resumes: Resume[];
  onUpload: (body: FormData) => void;
  onDownload: (resume: Resume) => void;
  busy: boolean;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [version, setVersion] = useState("1");
  const [roles, setRoles] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">DOCUMENTOS</p>
          <h1>Currículos</h1>
          <p>
            Os PDFs originais são preservados. Cadastre cada versão
            separadamente.
          </p>
        </div>
      </div>
      <div className="form-grid">
        <section className="panel form-panel">
          <h2>Adicionar currículo</h2>
          <label htmlFor="resume-file">Arquivo PDF</label>
          <input
            id="resume-file"
            type="file"
            accept="application/pdf,.pdf"
            onChange={(event) => setFile(event.target.files?.[0] || null)}
          />
          <label htmlFor="resume-version">Versão</label>
          <input
            id="resume-version"
            value={version}
            onChange={(event) => setVersion(event.target.value)}
          />
          <label htmlFor="resume-roles">
            Cargos associados <small>separados por vírgula</small>
          </label>
          <input
            id="resume-roles"
            value={roles}
            onChange={(event) => setRoles(event.target.value)}
            placeholder="Backend, Python"
          />
          <label className="check-label">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(event) => setIsDefault(event.target.checked)}
            />{" "}
            Definir como padrão
          </label>
          <Button
            onClick={() => {
              if (!file) return;
              const data = new FormData();
              data.append("file", file);
              data.append("version", version);
              data.append("roles", roles);
              data.append("is_default", String(isDefault));
              onUpload(data);
            }}
            disabled={busy || !file}
          >
            Salvar currículo
          </Button>
        </section>
        <section className="panel form-panel">
          <h2>Versões cadastradas</h2>
          {resumes.length ? (
            resumes.map((resume) => (
              <div className="resume-row" key={resume.id}>
                <FileText size={22} />
                <div>
                  <strong>{resume.filename}</strong>
                  <small>
                    Versão {resume.version} · {dateTime(resume.created_at)}
                  </small>
                  {resume.is_default && (
                    <span className="status submitted">Padrão</span>
                  )}
                  <button
                    className="text-link"
                    onClick={() => onDownload(resume)}
                    disabled={busy}
                  >
                    Baixar PDF
                  </button>
                </div>
              </div>
            ))
          ) : (
            <Empty
              title="Nenhum currículo"
              text="Adicione um PDF para preparar candidaturas."
            />
          )}
        </section>
      </div>
    </>
  );
}

function SettingsPage({
  settings,
  onSave,
  busy,
}: {
  settings: Settings;
  onSave: (body: Settings) => void;
  busy: boolean;
}) {
  const [form, setForm] = useState(settings);
  useEffect(() => setForm(settings), [settings]);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">AUTOMAÇÃO</p>
          <h1>Configurações</h1>
          <p>Controle as coletas e os pesos da análise.</p>
        </div>
      </div>
      <section className="panel form-panel settings-panel">
        <label className="check-label">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(event) =>
              setForm({ ...form, enabled: event.target.checked })
            }
          />{" "}
          Coletas programadas ativas
        </label>
        <label htmlFor="times">
          Horários <small>HH:MM, um por linha · fuso America/Fortaleza</small>
        </label>
        <textarea
          id="times"
          rows={3}
          value={form.times.join("\n")}
          onChange={(event) =>
            setForm({
              ...form,
              times: event.target.value
                .split("\n")
                .map((x) => x.trim())
                .filter(Boolean),
            })
          }
        />
        <label htmlFor="terms">
          Termos de busca <small>um por linha</small>
        </label>
        <textarea
          id="terms"
          rows={4}
          value={form.search_terms.join("\n")}
          onChange={(event) =>
            setForm({
              ...form,
              search_terms: event.target.value
                .split("\n")
                .map((x) => x.trim())
                .filter(Boolean),
            })
          }
        />
        <div className="two-cols">
          <div>
            <label htmlFor="max-jobs">Vagas por termo</label>
            <input
              id="max-jobs"
              type="number"
              min="1"
              max="100"
              value={form.max_jobs_per_term}
              onChange={(event) =>
                setForm({
                  ...form,
                  max_jobs_per_term: Number(event.target.value),
                })
              }
            />
          </div>
          <div>
            <label htmlFor="min-score">Pontuação mínima (%)</label>
            <input
              id="min-score"
              type="number"
              min="0"
              max="100"
              value={form.min_match_score}
              onChange={(event) =>
                setForm({
                  ...form,
                  min_match_score: Number(event.target.value),
                })
              }
            />
          </div>
        </div>
        <h2>Pesos da compatibilidade</h2>
        <div className="weight-grid">
          {Object.entries({
            technical: "Tecnologias",
            seniority: "Senioridade",
            experience: "Experiência",
            salary: "Remuneração",
            modality: "Modalidade",
          }).map(([key, label]) => (
            <div key={key}>
              <label htmlFor={`weight-${key}`}>{label}</label>
              <input
                id={`weight-${key}`}
                type="number"
                min="0"
                max="100"
                value={form.weights[key]}
                onChange={(event) =>
                  setForm({
                    ...form,
                    weights: {
                      ...form.weights,
                      [key]: Number(event.target.value),
                    },
                  })
                }
              />
            </div>
          ))}
        </div>
        <p className="muted">
          Soma: {Object.values(form.weights).reduce((sum, n) => sum + n, 0)}%
          (deve ser 100%)
        </p>
        <Button
          onClick={() => onSave(form)}
          disabled={
            busy ||
            Object.values(form.weights).reduce((sum, n) => sum + n, 0) !== 100
          }
        >
          Salvar configurações
        </Button>
      </section>
    </>
  );
}
