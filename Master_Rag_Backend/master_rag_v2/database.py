"""
MongoDB database connection manager.
"""

from pymongo import MongoClient
from pymongo.errors import ConnectionFailure
from fastapi import HTTPException, status

from config import MONGO_URI, MONGO_DB, MONGO_COLLECTION
from utils import debug_print


class MongoDBManager:
    """MongoDB connection manager"""
    
    def __init__(self):
        self.client = None
        self.db = None
        self.collection = None
        self._connect()
    
    def _connect(self):
        """Establish MongoDB connection"""
        try:
            self.client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000)
            # Test connection
            self.client.admin.command('ping')
            self.db = self.client[MONGO_DB]
            self.collection = self.db[MONGO_COLLECTION]
            # Create unique index on username
            self.collection.create_index("username", unique=True)
            debug_print("MONGO", f"Connected to MongoDB: {MONGO_DB}/{MONGO_COLLECTION}")
        except ConnectionFailure as e:
            debug_print("MONGO", f"Connection failed: {e}")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database connection failed"
            )
    
    def get_collection(self):
        """Get the users collection"""
        if self.collection is None:
            self._connect()
        return self.collection


# Initialize MongoDB manager (singleton)
mongo_manager = MongoDBManager()
