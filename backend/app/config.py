from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = "postgresql+psycopg://jobhunter:jobhunter@localhost/jobhunter"
    app_token: str = ""
    openai_api_key: str = ""
    openai_model: str = "gpt-6.2-sol"
    resume_dir: str = "/storage/resumes"
    gupy_mcp_url: str = "https://candidates.mcp.api.gupy.io/mcp"
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
