from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    # Nom d'utilisateur optionnel (en minuscules), utilisable à la place de l'email pour se connecter
    username: Mapped[str | None] = mapped_column(String(30), unique=True, index=True, default=None)
    password_hash: Mapped[str] = mapped_column(String(255))
    # "user" (par défaut) ou "admin". Jamais choisi par le visiteur à l'inscription.
    role: Mapped[str] = mapped_column(String(20), default="user", server_default="user")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class Project(Base):
    """Un site partagé (déployé) par un utilisateur."""

    __tablename__ = "projects"
    __table_args__ = (UniqueConstraint("user_id", "name", name="uq_project_user_name"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    # Si l'utilisateur est supprimé, ses projets le sont aussi (ON DELETE CASCADE)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(40))
    repo_url: Mapped[str] = mapped_column(String(300))
    # pending (en attente) | building (build en cours) | online (en ligne) | failed (échec)
    status: Mapped[str] = mapped_column(String(20), default="pending", server_default="pending")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class Deployment(Base):
    """Une tentative de déploiement d'un projet (son historique et ses logs)."""

    __tablename__ = "deployments"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Si le projet est supprimé, son historique de déploiements l'est aussi
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    # pending (en attente) | building (en cours) | success (réussi) | failed (échoué)
    status: Mapped[str] = mapped_column(String(20), default="pending", server_default="pending")
    # Messages du déploiement (clonage, build, démarrage), ajoutés au fil de l'eau
    logs: Mapped[str] = mapped_column(Text, default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
