from functools import lru_cache
from typing import Any

from pydantic import BaseModel, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "kindred-api"
    environment: str = "development"
    
    # Supabase Configuration
    supabase_url: str = Field(default="", alias="SUPABASE_URL")
    supabase_publishable_key: str = Field(default="", alias="SUPABASE_PUBLISHABLE_KEY")
    supabase_secret_key: str = Field(default="", alias="SUPABASE_SECRET_KEY")
    
    # Frontend Configuration (for CORS)
    frontend_url: str = Field(default="http://localhost:3000", alias="FRONTEND_URL")
    
    # JWT Configuration
    jwt_issuer: str = ""
    jwt_audience: str = "authenticated"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,  # Allow both field name and alias
    )

    def allowed_origins(self) -> list[str]:
        """Return list of allowed CORS origins from frontend URL."""
        return [self.frontend_url]

    def __post_init__(self):
        """Set JWT issuer from Supabase URL if not explicitly set."""
        if self.supabase_url and not self.jwt_issuer:
            self.jwt_issuer = f"{self.supabase_url}/auth/v1"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
