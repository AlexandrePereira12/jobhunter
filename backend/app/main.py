import hmac
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.db import SessionLocal, get_db
from app.models import Activity, Application, ApplicationAnswer, Experience, Job, Match, Profile, Resume, SchedulerRun, Skill, SystemSetting
from app.services import bootstrap, draft_answer, extract_requirements, log, prepare_application, save_resume, score_job


@asynccontextmanager
async def lifespan(app: FastAPI):
    if len(settings.app_token) < 24:
        raise RuntimeError("APP_TOKEN deve ter pelo menos 24 caracteres")
    with SessionLocal() as db:
        bootstrap(db)
    yield


app = FastAPI(title="JobHunter AI", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"], allow_credentials=False, allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Authorization", "Content-Type"])
bearer = HTTPBearer()


def auth(credentials: HTTPAuthorizationCredentials = Depends(bearer)):
    if not hmac.compare_digest(credentials.credentials, settings.app_token):
        raise HTTPException(401, "Token local inválido")


class ProfileInput(BaseModel):
    name: str = Field(max_length=200)
    desired_roles: list[str]
    min_salary_clt: int = Field(ge=0)
    min_salary_pj: int | None = Field(default=None, ge=0)
    modalities: list[str]
    locations: list[str]
    availability: str | None = Field(default=None, max_length=200)
    skills: list[str]

    @model_validator(mode="after")
    def valid(self):
        if not self.desired_roles or not self.modalities or any(value not in {"remote", "hybrid", "on-site"} for value in self.modalities):
            raise ValueError("Informe cargos e modalidades válidos")
        if any(not name.strip() or len(name) > 100 for name in self.skills) or any(not role.strip() or len(role) > 200 for role in self.desired_roles):
            raise ValueError("Cargo ou competência inválida")
        return self


class ExperienceInput(BaseModel):
    company: str = Field(min_length=1, max_length=200)
    role: str = Field(min_length=1, max_length=200)
    started_at: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    ended_at: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    description: str = ""
    technologies: list[str] = []

    @model_validator(mode="after")
    def valid(self):
        if self.ended_at and self.ended_at < self.started_at:
            raise ValueError("Término anterior ao início")
        return self


class SettingInput(BaseModel):
    enabled: bool
    times: list[str]
    search_terms: list[str]
    max_jobs_per_term: int = Field(ge=1, le=100)
    min_match_score: int = Field(ge=0, le=100)
    weights: dict[str, int]

    @model_validator(mode="after")
    def valid(self):
        if any(len(value) != 5 or value[2] != ":" or not value[:2].isdigit() or not value[3:].isdigit() or int(value[:2]) > 23 or int(value[3:]) > 59 for value in self.times):
            raise ValueError("Horário inválido; use HH:MM")
        if set(self.weights) != {"technical", "seniority", "experience", "salary", "modality"} or sum(self.weights.values()) != 100 or any(weight < 0 for weight in self.weights.values()):
            raise ValueError("Pesos devem ser não negativos e somar 100")
        if not self.search_terms or any(not term.strip() for term in self.search_terms):
            raise ValueError("Informe ao menos um termo de busca")
        return self


class StatusInput(BaseModel):
    status: str
    evidence: str | None = None


class AnswerQuestion(BaseModel):
    question: str = Field(min_length=5, max_length=1000)

    @model_validator(mode="after")
    def valid(self):
        if len(self.question.strip()) < 5:
            raise ValueError("Informe uma pergunta válida")
        return self


def job_out(db: Session, job: Job):
    match = db.scalar(select(Match).where(Match.job_id == job.id))
    application = db.scalar(select(Application).where(Application.job_id == job.id))
    return {"id": job.id, "source": job.source, "external_id": job.external_id, "url": job.url, "title": job.title, "company": job.company, "description": job.description, "location": job.location, "modality": job.modality, "salary_status": job.salary_status, "salary_label": job.salary_label, "salary_min": job.salary_min, "salary_max": job.salary_max, "contract_type": job.contract_type, "published_at": job.published_at, "discovered_at": job.discovered_at, "discarded": job.discarded, "match": match_out(match) if match else None, "application_id": application.id if application else None}


def match_out(match: Match):
    return {"score": match.score, "breakdown": match.breakdown, "required": match.required, "desired": match.desired, "found": match.found, "missing": match.missing, "explanation": match.explanation, "analyzed_at": match.analyzed_at}


def resume_out(resume: Resume):
    return {"id": resume.id, "filename": resume.filename, "version": resume.version, "roles": resume.roles, "skills": resume.skills, "is_default": resume.is_default, "created_at": resume.created_at}


def application_out(db: Session, application: Application):
    job = db.get(Job, application.job_id)
    resume = db.get(Resume, application.resume_id) if application.resume_id else None
    return {"id": application.id, "job": job_out(db, job), "resume": resume_out(resume) if resume else None, "status": application.status, "confirmation_evidence": application.confirmation_evidence, "created_at": application.created_at, "submitted_at": application.submitted_at}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/api/profile", dependencies=[Depends(auth)])
def get_profile(db: Session = Depends(get_db)):
    profile = db.get(Profile, 1)
    return {"name": profile.name, "desired_roles": profile.desired_roles, "min_salary_clt": profile.min_salary_clt, "min_salary_pj": profile.min_salary_pj, "modalities": profile.modalities, "locations": profile.locations, "availability": profile.availability, "skills": [skill.name for skill in db.scalars(select(Skill).where(Skill.profile_id == 1).order_by(Skill.name))], "experiences": [{"id": row.id, "company": row.company, "role": row.role, "started_at": row.started_at, "ended_at": row.ended_at, "description": row.description, "technologies": row.technologies} for row in db.scalars(select(Experience).where(Experience.profile_id == 1))]}


@app.put("/api/profile", dependencies=[Depends(auth)])
def put_profile(body: ProfileInput, db: Session = Depends(get_db)):
    profile = db.get(Profile, 1)
    for field in ("name", "desired_roles", "min_salary_clt", "min_salary_pj", "modalities", "locations", "availability"):
        setattr(profile, field, getattr(body, field))
    existing = {skill.name.casefold(): skill for skill in db.scalars(select(Skill).where(Skill.profile_id == 1))}
    wanted = {name.strip().casefold(): name.strip() for name in body.skills if name.strip()}
    for key, skill in existing.items():
        if key not in wanted:
            db.delete(skill)
    for key, name in wanted.items():
        if key not in existing:
            db.add(Skill(profile_id=1, name=name))
    log(db, "profile_updated")
    db.commit()
    return get_profile(db)


@app.post("/api/profile/experiences", dependencies=[Depends(auth)])
def add_experience(body: ExperienceInput, db: Session = Depends(get_db)):
    experience = Experience(profile_id=1, **body.model_dump())
    db.add(experience)
    log(db, "experience_added", body.role)
    db.commit()
    return {"id": experience.id}


@app.get("/api/jobs", dependencies=[Depends(auth)])
def list_jobs(limit: int = 100, db: Session = Depends(get_db)):
    limit = max(1, min(limit, 500))
    return [job_out(db, job) for job in db.scalars(select(Job).order_by(Job.discovered_at.desc(), Job.id.desc()).limit(limit))]


@app.get("/api/jobs/{job_id}", dependencies=[Depends(auth)])
def get_job(job_id: int, db: Session = Depends(get_db)):
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(404, "Vaga não encontrada")
    return job_out(db, job)


@app.post("/api/jobs/{job_id}/analyze", dependencies=[Depends(auth)])
def analyze_job(job_id: int, db: Session = Depends(get_db)):
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(404, "Vaga não encontrada")
    extracted = extract_requirements(job)
    score_job(job, extracted, db)
    return job_out(db, job)


@app.post("/api/jobs/{job_id}/discard", dependencies=[Depends(auth)])
def discard_job(job_id: int, db: Session = Depends(get_db)):
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(404, "Vaga não encontrada")
    job.discarded = True
    log(db, "job_discarded", job.title, job_id=job.id)
    db.commit()
    return job_out(db, job)


@app.post("/api/jobs/{job_id}/prepare-application", dependencies=[Depends(auth)])
def prepare(job_id: int, db: Session = Depends(get_db)):
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(404, "Vaga não encontrada")
    if job.discarded:
        raise HTTPException(409, "Vaga descartada")
    return application_out(db, prepare_application(db, job))


@app.get("/api/applications", dependencies=[Depends(auth)])
def list_applications(db: Session = Depends(get_db)):
    return [application_out(db, row) for row in db.scalars(select(Application).order_by(Application.created_at.desc(), Application.id.desc()))]


@app.get("/api/applications/{application_id}", dependencies=[Depends(auth)])
def get_application(application_id: int, db: Session = Depends(get_db)):
    row = db.get(Application, application_id)
    if not row:
        raise HTTPException(404, "Candidatura não encontrada")
    return application_out(db, row)


@app.get("/api/applications/{application_id}/logs", dependencies=[Depends(auth)])
def application_logs(application_id: int, db: Session = Depends(get_db)):
    if not db.get(Application, application_id):
        raise HTTPException(404, "Candidatura não encontrada")
    return [{"event": row.event, "detail": row.detail, "created_at": row.created_at} for row in db.scalars(select(Activity).where(Activity.application_id == application_id).order_by(Activity.created_at.desc()))]


@app.get("/api/applications/{application_id}/answers", dependencies=[Depends(auth)])
def application_answers(application_id: int, db: Session = Depends(get_db)):
    if not db.get(Application, application_id):
        raise HTTPException(404, "Candidatura não encontrada")
    return [{"question": row.question, "answer": row.answer, "verified": row.verified} for row in db.scalars(select(ApplicationAnswer).where(ApplicationAnswer.application_id == application_id))]


@app.post("/api/applications/{application_id}/answers", dependencies=[Depends(auth)])
def prepare_answer(application_id: int, body: AnswerQuestion, db: Session = Depends(get_db)):
    application = db.get(Application, application_id)
    if not application:
        raise HTTPException(404, "Candidatura não encontrada")
    row = draft_answer(db, application, body.question.strip())
    return {"question": row.question, "answer": row.answer, "verified": row.verified}


@app.patch("/api/applications/{application_id}/status", dependencies=[Depends(auth)])
def update_status(application_id: int, body: StatusInput, db: Session = Depends(get_db)):
    row = db.get(Application, application_id)
    if not row:
        raise HTTPException(404, "Candidatura não encontrada")
    allowed = {"manual_action_required", "interview", "rejected_by_company", "hired", "withdrawn", "submitted"}
    if body.status not in allowed:
        raise HTTPException(400, "Transição não permitida")
    if row.status in {"submitted", "interview", "rejected_by_company", "hired", "withdrawn"} and body.status in {"manual_action_required", "submitted"}:
        raise HTTPException(409, "Candidatura já concluída ou encerrada")
    if row.status == "withdrawn" and body.status != "withdrawn":
        raise HTTPException(409, "Candidatura retirada")
    if body.status == "submitted":
        if not body.evidence or len(body.evidence.strip()) < 12:
            raise HTTPException(400, "Informe evidência verificável do recebimento")
        row.confirmation_evidence = body.evidence.strip()
        row.submitted_at = datetime.now(timezone.utc)
    elif row.status != "submitted" and body.status in {"interview", "rejected_by_company", "hired"}:
        raise HTTPException(409, "Registre o envio confirmado antes desse status")
    row.status = body.status
    log(db, "application_status_changed", body.status, job_id=row.job_id, application_id=row.id)
    db.commit()
    return application_out(db, row)


@app.get("/api/resumes", dependencies=[Depends(auth)])
def list_resumes(db: Session = Depends(get_db)):
    return [resume_out(row) for row in db.scalars(select(Resume).order_by(Resume.created_at.desc()))]


@app.post("/api/resumes", dependencies=[Depends(auth)])
async def upload_resume(file: UploadFile = File(...), version: str = Form("1"), roles: str = Form(""), skills: str = Form(""), is_default: bool = Form(False), db: Session = Depends(get_db)):
    data = await file.read(10 * 1024 * 1024 + 1)
    resume = save_resume(db, file.filename or "curriculo.pdf", data, version[:50], [x.strip() for x in roles.split(",") if x.strip()], [x.strip() for x in skills.split(",") if x.strip()], is_default)
    return resume_out(resume)


@app.get("/api/resumes/{resume_id}", dependencies=[Depends(auth)])
def get_resume(resume_id: int, db: Session = Depends(get_db)):
    row = db.get(Resume, resume_id)
    if not row:
        raise HTTPException(404, "Currículo não encontrado")
    return resume_out(row)


@app.get("/api/resumes/{resume_id}/download", dependencies=[Depends(auth)])
def download_resume(resume_id: int, db: Session = Depends(get_db)):
    row = db.get(Resume, resume_id)
    if not row:
        raise HTTPException(404, "Currículo não encontrado")
    return FileResponse(row.path, media_type="application/pdf", filename=row.filename)


@app.get("/api/settings", dependencies=[Depends(auth)])
def get_settings(db: Session = Depends(get_db)):
    row = db.get(SystemSetting, 1)
    return {"enabled": row.enabled, "times": row.times, "search_terms": row.search_terms, "max_jobs_per_term": row.max_jobs_per_term, "min_match_score": row.min_match_score, "weights": row.weights}


@app.put("/api/settings", dependencies=[Depends(auth)])
def put_settings(body: SettingInput, db: Session = Depends(get_db)):
    row = db.get(SystemSetting, 1)
    for field, value in body.model_dump().items():
        setattr(row, field, value)
    log(db, "settings_updated")
    db.commit()
    return get_settings(db)


@app.get("/api/dashboard/overview", dependencies=[Depends(auth)])
def overview(db: Session = Depends(get_db)):
    def count(model, *filters):
        return db.scalar(select(func.count()).select_from(model).where(*filters)) or 0
    return {"jobs": count(Job), "analyzed": count(Match), "qualified": count(Match, Match.score >= db.get(SystemSetting, 1).min_match_score), "prepared": count(Application), "submitted": count(Application, Application.submitted_at.is_not(None)), "failed": count(Application, Application.status == "failed"), "manual_pending": count(Application, Application.status == "manual_action_required"), "interviews": count(Application, Application.status == "interview")}


@app.get("/api/dashboard/activity", dependencies=[Depends(auth)])
def activity(limit: int = 50, db: Session = Depends(get_db)):
    return [{"id": row.id, "event": row.event, "detail": row.detail, "job_id": row.job_id, "application_id": row.application_id, "created_at": row.created_at} for row in db.scalars(select(Activity).order_by(Activity.created_at.desc(), Activity.id.desc()).limit(max(1, min(limit, 200))))]


@app.get("/api/dashboard/statistics", dependencies=[Depends(auth)])
def statistics(db: Session = Depends(get_db)):
    return {"by_source": dict(db.execute(select(Job.source, func.count()).group_by(Job.source)).all()), "by_status": dict(db.execute(select(Application.status, func.count()).group_by(Application.status)).all())}


@app.get("/api/scheduler/status", dependencies=[Depends(auth)])
def scheduler_status(db: Session = Depends(get_db)):
    setting = db.get(SystemSetting, 1)
    return {"enabled": setting.enabled, "times": setting.times, "runs": [{"id": row.id, "status": row.status, "found_count": row.found_count, "error": row.error, "created_at": row.created_at, "finished_at": row.finished_at} for row in db.scalars(select(SchedulerRun).order_by(SchedulerRun.created_at.desc()).limit(10))]}


@app.post("/api/scheduler/start", dependencies=[Depends(auth)])
def scheduler_start(db: Session = Depends(get_db)):
    db.get(SystemSetting, 1).enabled = True
    db.commit()
    return {"enabled": True}


@app.post("/api/scheduler/stop", dependencies=[Depends(auth)])
def scheduler_stop(db: Session = Depends(get_db)):
    db.get(SystemSetting, 1).enabled = False
    db.commit()
    return {"enabled": False}


@app.post("/api/scheduler/run-now", dependencies=[Depends(auth)])
def scheduler_run_now(db: Session = Depends(get_db)):
    row = SchedulerRun(run_key=f"manual:{uuid4()}")
    db.add(row)
    log(db, "run_queued", "Coleta manual solicitada")
    db.commit()
    return {"id": row.id, "status": row.status}


@app.get("/api/integrations", dependencies=[Depends(auth)])
def integrations():
    return [{"source": source, "collection": "available" if source == "gupy" else "not_supported", "submission": "manual_only"} for source in ("gupy", "linkedin", "indeed", "infojobs", "programathor")]
