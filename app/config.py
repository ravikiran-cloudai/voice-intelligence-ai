from pathlib import Path
from typing import Literal
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import SecretStr

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent

# Copy .env into os.environ, so libraries that read the environment
# directly (like LangSmith) can see their settings too.
load_dotenv(BASE_DIR / ".env")

class Settings(BaseSettings):
    app_name: str = Field()
    app_version: str = Field(default="dev")   # set inside the image by the release workflow
    app_env: Literal["development", "testing", "production"] = "development"
    max_upload_mb: int = Field(default=25, gt=0)
    # Websites allowed to call this API from the browser (comma-separated)
    cors_origins: str = Field(default="http://localhost:3000")

    model_config = SettingsConfigDict(env_file=BASE_DIR / ".env", env_file_encoding="utf-8", extra="ignore", hide_input_in_errors=True)

    azure_speech_endpoint: str = Field()
    azure_speech_key: SecretStr | None = Field(default=None, validation_alias="AZURE_SPEECH_KEY")
    azure_speech_model: str = Field()
    azure_speech_api_version: str = Field()

    google_api_key: SecretStr | None = Field(default=None, validation_alias="GOOGLE_API_KEY")
    gemini_model: str = Field()

    # Prompt settings
    summary_prompt_version: Literal["v1", "v2", "v3"] = "v3"
    analysis_prompt_version: Literal["v1", "v2", "v3"] = "v3"
    max_reports_per_recording: int = Field(default=3, ge=1)

    #MongoDB configuration
    mongodb_uri: SecretStr = SecretStr("mongodb://127.0.0.1:27017")
    mongodb_database: str = "voice_intelligence_ai"

    #Pinecone configuration
    pinecone_api_key: SecretStr | None = Field(default=None, validation_alias="PINECONE_API_KEY")
    pinecone_index: str = Field(validation_alias="PINECONE_INDEX_NAME")



settings = Settings()

