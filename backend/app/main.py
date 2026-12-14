from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from .database import get_db
from .routers import admin, auth, projects

# Les tables ne sont plus créées ici : c'est Alembic qui s'en charge
# (commande : alembic -c app/alembic.ini upgrade head).
app = FastAPI(title="Shipyard")

# Autorise le frontend (port 5173) à appeler le backend (port 8000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(projects.router)


@app.get("/")
def root():
    return {"message": "La plateforme fonctionne"}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/health/db")
def health_db(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"database": "ok"}
