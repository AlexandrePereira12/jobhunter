import time
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import select, update

from app.db import SessionLocal
from app.config import settings
from app.models import Job, Match, SchedulerRun, SystemSetting
from app.services import bootstrap, collect_gupy, extract_requirements, log, prepare_application, score_job, choose_resume


ZONE = ZoneInfo("America/Fortaleza")


def recover_interrupted_runs(db):
    db.execute(update(SchedulerRun).where(SchedulerRun.status == "running").values(status="queued"))
    db.commit()


def tick():
    with SessionLocal() as db:
        bootstrap(db)
        setting = db.get(SystemSetting, 1)
        local = datetime.now(ZONE)
        if setting.enabled:
            for slot in setting.times:
                if local.strftime("%H:%M") >= slot:
                    key = f"scheduled:{local.date()}:{slot}"
                    if not db.scalar(select(SchedulerRun.id).where(SchedulerRun.run_key == key)):
                        db.add(SchedulerRun(run_key=key))
                        db.commit()
        run = db.scalar(select(SchedulerRun).where(SchedulerRun.status == "queued").order_by(SchedulerRun.created_at).with_for_update(skip_locked=True).limit(1))
        if not run:
            return
        run.status = "running"
        log(db, "run_started", run.run_key)
        db.commit()
        try:
            run.found_count = collect_gupy(db)
            if settings.openai_api_key:
                unprocessed = db.scalars(select(Job).outerjoin(Match, Match.job_id == Job.id).where(Match.id.is_(None), Job.discarded.is_(False)).order_by(Job.discovered_at).limit(10)).all()
                for job in unprocessed:
                    try:
                        match = score_job(job, extract_requirements(job), db)
                        if match.score >= setting.min_match_score and choose_resume(db, job):
                            prepare_application(db, job)
                    except Exception as exc:
                        db.rollback()
                        log(db, "job_analysis_failed", type(exc).__name__, job_id=job.id)
                        db.commit()
            run.status = "completed"
            log(db, "run_completed", f"{run.found_count} vagas novas")
        except Exception as exc:
            db.rollback()
            run = db.get(SchedulerRun, run.id)
            run.status = "failed"
            run.error = type(exc).__name__
            log(db, "run_failed", type(exc).__name__)
        run.finished_at = datetime.now(timezone.utc)
        db.commit()


if __name__ == "__main__":
    with SessionLocal() as db:
        # Uma coleta interrompida é retomada; IDs de vagas e candidaturas são únicos.
        recover_interrupted_runs(db)
    while True:
        tick()
        time.sleep(30)
