from datetime import date
import json

import httpx
import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db import Base
from app.main import StatusInput, update_status
from app.models import Application, Experience, Job, Resume, SchedulerRun
from app import services
from app.worker import recover_interrupted_runs


@pytest.fixture
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    with Session(engine, expire_on_commit=False) as session:
        services.bootstrap(session)
        yield session
    engine.dispose()


def job(db):
    row = Job(source="gupy", external_id="123", url="https://example.gupy.io/job/123", title="Backend Python Pleno", company="Empresa", description="Python e SQL", modality="remote", salary_label="R$ 5.000", salary_min=5000, contract_type="vacancy_type_effective")
    db.add(row)
    db.commit()
    return row


def test_collection_is_idempotent(db, monkeypatch):
    item = {"id": 123, "jobUrl": "https://example.gupy.io/job/123?tracking=foo", "name": "Backend Python", "careerPageName": "Empresa", "description": "Python", "workplaceType": "remote", "salary": {"status": "not_disclosed", "label": "Não informado"}}
    monkeypatch.setattr(services, "public_mcp_call", lambda *_: {"data": {"data": [item]}})
    assert services.collect_gupy(db) == 1
    assert services.collect_gupy(db) == 0
    stored = db.scalar(select(Job))
    assert stored.url == "https://example.gupy.io/job/123"
    assert stored.salary_status == "not_disclosed"
    with pytest.raises(ValueError):
        services.normalize_url("https://evilgupy.io/job/123")


def test_scoring_uses_verified_experience_and_preserves_one_application(db):
    row = job(db)
    today = date.today()
    db.add(Experience(profile_id=1, company="Empresa real", role="Desenvolvedor", started_at=f"{today.year - 3}-01-01", ended_at=None, description="Atuação verificada"))
    db.add(Resume(filename="backend.pdf", path="/tmp/backend.pdf", sha256="a" * 64, roles=["Backend"], skills=["Python"], is_default=True))
    db.commit()
    extracted = {"required_skills": ["Python", "SQL", "Kubernetes"], "desired_skills": ["Docker"], "seniority": "mid", "min_experience_years": 2, "summary": "Requisitos extraídos"}
    match = services.score_job(row, extracted, db)
    assert match.breakdown["experience"] == 100.0
    assert match.missing == ["Kubernetes"]
    first = services.prepare_application(db, row)
    second = services.prepare_application(db, row)
    assert first.id == second.id
    assert db.scalar(select(Application).where(Application.job_id == row.id)).status == "manual_action_required"


def test_submitted_requires_evidence(db):
    row = job(db)
    db.add(Resume(filename="backend.pdf", path="/tmp/backend.pdf", sha256="a" * 64))
    db.flush()
    application = Application(job_id=row.id, resume_id=1)
    db.add(application)
    db.commit()
    with pytest.raises(HTTPException) as error:
        update_status(application.id, StatusInput(status="submitted", evidence=""), db)
    assert error.value.status_code == 400
    assert db.get(Application, application.id).submitted_at is None
    result = update_status(application.id, StatusInput(status="submitted", evidence="Confirmação Gupy #ABC123"), db)
    assert result["submitted_at"] is not None
    assert result["confirmation_evidence"] == "Confirmação Gupy #ABC123"


def test_unknown_answer_stays_pending(db):
    row = job(db)
    application = Application(job_id=row.id)
    db.add(application)
    db.commit()
    unknown = services.draft_answer(db, application, "Qual é o seu número de CPF?")
    assert unknown.answer is None
    assert not unknown.verified
    salary = services.draft_answer(db, application, "Qual é sua pretensão salarial CLT?")
    assert salary.verified
    assert "R$ 4.000,00" in salary.answer


def test_interrupted_run_is_queued_again(db):
    row = SchedulerRun(run_key="scheduled:2026-12-09:08:00", status="running")
    db.add(row)
    db.commit()
    recover_interrupted_runs(db)
    assert db.get(SchedulerRun, row.id).status == "queued"


def test_ai_extraction_uses_structured_output_without_storing_request(db, monkeypatch):
    row = job(db)
    original_client = httpx.Client
    observed = {}

    def handler(request):
        observed.update(json.loads(request.content))
        extracted = {"required_skills": ["Python"], "desired_skills": [], "seniority": "mid", "min_experience_years": None, "summary": "Python exigido"}
        return httpx.Response(200, json={"status": "completed", "output": [{"type": "message", "content": [{"type": "output_text", "text": json.dumps(extracted)}]}]})

    monkeypatch.setattr(services.settings, "openai_api_key", "test-key")
    monkeypatch.setattr(services.httpx, "Client", lambda **kwargs: original_client(transport=httpx.MockTransport(handler), timeout=kwargs.get("timeout")))
    result = services.extract_requirements(row)
    assert result["required_skills"] == ["Python"]
    assert observed["store"] is False
    assert observed["text"]["format"]["strict"] is True


def test_resume_versions_keep_separate_original_files(db, monkeypatch, tmp_path):
    monkeypatch.setattr(services.settings, "resume_dir", str(tmp_path))
    data = b"%PDF-1.4\n%%EOF\n"
    first = services.save_resume(db, "backend.pdf", data, "1", ["Backend"], [], True)
    second = services.save_resume(db, "backend.pdf", data, "2", ["Backend"], [], False)
    assert first.id != second.id
    assert first.path != second.path
    assert first.sha256 == second.sha256
    assert first.is_default
