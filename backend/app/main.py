from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.config import get_settings
from app.database import Base, engine
from app.routers import (
    auth,
    catalog_import,
    company,
    finance,
    insights,
    inventory,
    pos,
    procurement,
    returns,
    sales,
    stock_takes,
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        Base.metadata.create_all(bind=engine)
    except Exception as exc:
        # Log warning instead of crashing import if DB isn't configured yet
        print(f"[startup] Database schema check skipped or failed: {exc}")
    yield


settings = get_settings()

app = FastAPI(
    title="Murumba Company Ltd API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(company.router)
app.include_router(catalog_import.router)
app.include_router(pos.router)
app.include_router(inventory.router)
app.include_router(procurement.router)
app.include_router(sales.router)
app.include_router(finance.router)
app.include_router(returns.router)
app.include_router(stock_takes.router)
app.include_router(insights.router)


@app.get("/api/health")
def healthcheck():
    db_ok = False
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False
    return {"status": "ok", "database": "connected" if db_ok else "disconnected"}
