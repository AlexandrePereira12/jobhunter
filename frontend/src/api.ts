export type Match = {
  score: number;
  breakdown: Record<string, number>;
  required: string[];
  desired: string[];
  found: string[];
  missing: string[];
  explanation: string;
  analyzed_at: string;
};
export type Job = {
  id: number;
  source: string;
  title: string;
  company: string;
  description: string;
  url: string;
  location: string;
  modality: string;
  salary_label: string;
  discovered_at: string;
  match: Match | null;
  application_id: number | null;
  discarded: boolean;
};
export type Resume = {
  id: number;
  filename: string;
  version: string;
  roles: string[];
  skills: string[];
  is_default: boolean;
  created_at: string;
};
export type Application = {
  id: number;
  job: Job;
  resume: Resume | null;
  status: string;
  confirmation_evidence: string | null;
  created_at: string;
  submitted_at: string | null;
};
export type Answer = {
  question: string;
  answer: string | null;
  verified: boolean;
};
export type ApplicationLog = {
  event: string;
  detail: string;
  created_at: string;
};
export type Activity = {
  id: number;
  event: string;
  detail: string;
  job_id: number | null;
  application_id: number | null;
  created_at: string;
};
export type Overview = {
  jobs: number;
  analyzed: number;
  qualified: number;
  prepared: number;
  submitted: number;
  failed: number;
  manual_pending: number;
  interviews: number;
};
export type Profile = {
  name: string;
  desired_roles: string[];
  min_salary_clt: number;
  min_salary_pj: number | null;
  modalities: string[];
  locations: string[];
  availability: string | null;
  skills: string[];
  experiences: {
    id: number;
    company: string;
    role: string;
    started_at: string;
    ended_at: string | null;
    description: string;
    technologies: string[];
  }[];
};
export type Settings = {
  enabled: boolean;
  times: string[];
  search_terms: string[];
  max_jobs_per_term: number;
  min_match_score: number;
  weights: Record<string, number>;
};

const base = `${location.protocol}//${location.hostname}:8000`;

export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const token = sessionStorage.getItem("jobhunter_token") || "";
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (body !== undefined && !(body instanceof FormData))
    headers["Content-Type"] = "application/json";
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body:
      body instanceof FormData
        ? body
        : body === undefined
          ? undefined
          : JSON.stringify(body),
  });
  if (response.status === 401 || response.status === 403)
    sessionStorage.removeItem("jobhunter_token");
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : `Erro HTTP ${response.status}`,
    );
  }
  return response.json();
}

export function dateTime(value: string | null): string {
  return value
    ? new Intl.DateTimeFormat("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(value))
    : "—";
}

export async function downloadResume(resume: Resume): Promise<void> {
  const token = sessionStorage.getItem("jobhunter_token") || "";
  const response = await fetch(`${base}/api/resumes/${resume.id}/download`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error("Não foi possível baixar o currículo");
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = resume.filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
