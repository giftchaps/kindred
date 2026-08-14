from functools import lru_cache
from typing import Any

from pydantic import BaseModel
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "kindred-api"
    environment: str = "development"
    supabase_url: str = "https://example.supabase.co"
    supabase_anon_key: str = "anon-key"
    supabase_service_role_key: str = "service-role-key"
    jwt_issuer: str = "https://example.supabase.co/auth/v1"
    jwt_audience: str = "authenticated"
    backend_cors_origins: str = "http://localhost:3000"
    allowed_frontend_origins: list[str] = ["http://localhost:3000"]

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    def allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.backend_cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
