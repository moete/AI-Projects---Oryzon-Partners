"""
Configuration settings loaded from environment variables.
"""

import os
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# =============================================================================
# MONGODB CONFIGURATION
# =============================================================================

MONGO_URI = os.getenv(
    "MONGO_URI",
    "mongodb+srv://fedy_db_user:L86y7uoxNC5JGcH1@clusterauth.tuzgk0g.mongodb.net/?appName=Clusterauth"
)
MONGO_DB = os.getenv("MONGO_DB", "admin_db")
MONGO_COLLECTION = os.getenv("MONGO_COLLECTION", "oryzon")

# Drive Mapping MongoDB Configuration
DRIVE_MAPPING_MONGO_URI = os.getenv("DRIVE_MAPPING_MONGO_URI", "mongodb://localhost:27017")
DRIVE_MAPPING_DB = os.getenv("DRIVE_MAPPING_DB", "oryzon_dashboard")
DRIVE_MAPPING_COLLECTION = os.getenv("DRIVE_MAPPING_COLLECTION", "drive_mapping")

# =============================================================================
# QDRANT CONFIGURATION
# =============================================================================

QDRANT_COLLECTION_NAME = os.getenv("QDRANT_COLLECTION_NAME", "amazon_rag")
QDRANT_URL = os.getenv("QDRANT_URL")
QDRANT_API_KEY = os.getenv("QDRANT_API_KEY")

# Collection mapping for different source types
QDRANT_COLLECTIONS = {
    "wiki": "wiki_agency_docs",
    "amazon": "amazon_seller_docs",
}

# =============================================================================
# MISTRAL API CONFIGURATION
# =============================================================================

MISTRAL_API_KEY = os.getenv("MISTRAL_API_KEY")
MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions"

# =============================================================================
# APPLICATION SETTINGS
# =============================================================================

DEBUG = os.getenv("DEBUG", "true").lower() == "true"

# Authentication
SECRET_KEY = os.getenv("SECRET_KEY", "7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7  # 7 days


