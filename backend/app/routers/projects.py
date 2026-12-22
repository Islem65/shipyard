from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import Deployment, Project, User
from ..schemas import ProjectCreate, ProjectOut
from ..worker import deploy_project

router = APIRouter(prefix="/projects", tags=["projects"])


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
def create_project(
    data: ProjectCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    already = db.scalar(select(Project).where(Project.user_id == user.id, Project.name == data.name))
    if already:
        raise HTTPException(status.HTTP_409_CONFLICT, "Vous avez déjà un projet avec ce nom.")
    project = Project(user_id=user.id, name=data.name, repo_url=data.repo_url)
    db.add(project)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Vous avez déjà un projet avec ce nom.")

    # On note la tentative de déploiement, puis on la confie au worker
    deployment = Deployment(project_id=project.id)
    db.add(deployment)
    db.commit()
    try:
        deploy_project.delay(deployment.id)  # répond tout de suite, le worker fait le travail
    except Exception:
        # Redis ou le worker indisponible : le projet reste, mais en échec
        deployment.status = "failed"
        deployment.logs = "Impossible d'envoyer le déploiement : le service de tâches est indisponible.\n"
        project.status = "failed"
        db.commit()

    db.refresh(project)
    return project


@router.get("", response_model=list[ProjectOut])
def my_projects(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Les projets de l'utilisateur connecté (et seulement les siens)."""
    return db.scalars(
        select(Project).where(Project.user_id == user.id).order_by(Project.created_at.desc())
    ).all()


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    project = db.get(Project, project_id)
    # Même message si le projet n'existe pas ou appartient à quelqu'un d'autre
    if project is None or project.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Projet introuvable.")
    db.delete(project)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
