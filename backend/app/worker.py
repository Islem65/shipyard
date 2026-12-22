"""Le "cuisinier" de Shipyard : il exécute les déploiements en arrière-plan.

Lancé par Docker Compose avec :
    celery -A app.worker.celery_app worker --loglevel=info
"""
import os
import time
from datetime import datetime, timezone

from celery import Celery

from .database import SessionLocal
from .models import Deployment, Project

# Adresse de Redis (le service "redis" de docker-compose.yml)
REDIS_URL = os.environ.get("REDIS_URL", "redis://redis:6379/0")

celery_app = Celery("shipyard", broker=REDIS_URL)
celery_app.conf.broker_connection_retry_on_startup = True

# Pause entre deux étapes simulées (en secondes). Sera supprimée à l'étape 3.
STEP_SECONDS = float(os.environ.get("SIM_STEP_SECONDS", "2"))


@celery_app.task(name="deploy_project")
def deploy_project(deployment_id: int) -> None:
    """Déploie un projet. Pour l'instant, le travail est SIMULÉ."""
    db = SessionLocal()
    try:
        deployment = db.get(Deployment, deployment_id)
        if deployment is None:
            return  # le projet a été supprimé entre-temps
        project = db.get(Project, deployment.project_id)
        if project is None:
            return

        def log(message: str) -> None:
            hour = datetime.now(timezone.utc).strftime("%H:%M:%S")
            deployment.logs += f"[{hour}] {message}\n"
            db.commit()

        try:
            deployment.status = "building"
            project.status = "building"
            log(f"Déploiement de « {project.name} » démarré")

            log(f"Clonage de {project.repo_url}")
            time.sleep(STEP_SECONDS)

            log("Détection du type de projet")
            time.sleep(STEP_SECONDS)

            # Pour tester un échec : créez un projet dont le nom commence par "fail"
            if project.name.startswith("fail"):
                raise RuntimeError("Échec simulé (le nom du projet commence par « fail »)")

            log("Construction de l'image Docker")
            time.sleep(STEP_SECONDS)

            log("Démarrage du conteneur")
            time.sleep(STEP_SECONDS)

            deployment.status = "success"
            project.status = "online"
            deployment.finished_at = datetime.now(timezone.utc)
            log("Terminé : le site est en ligne")
        except Exception as error:
            # Le projet a pu être supprimé pendant le travail : on ne plante pas
            db.rollback()
            try:
                deployment.status = "failed"
                project.status = "failed"
                deployment.finished_at = datetime.now(timezone.utc)
                log(f"Erreur : {error}")
            except Exception:
                db.rollback()
    finally:
        db.close()
