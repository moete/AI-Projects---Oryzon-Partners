"""
Authentication utilities: password hashing and token management.
"""

from datetime import datetime, timedelta
from typing import Optional

import bcrypt
from jose import jwt
from fastapi import HTTPException, status
from pymongo.errors import PyMongoError

from database import mongo_manager
from config import SECRET_KEY, ALGORITHM, ACCESS_TOKEN_EXPIRE_MINUTES


def verify_password(password: str, hashed: str) -> bool:
    """Verify a password against its hash using bcrypt."""
    try:
        return bcrypt.checkpw(password.encode('utf-8'), hashed.encode('utf-8'))
    except Exception:
        return False


def user_exists(username: str):
    """Check if the user exists in the database."""
    try:
        collection = mongo_manager.get_collection()
        return collection.find_one({"username": username})
    except PyMongoError:
        return None


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """Create an access token"""
    to_encode = data.copy()
    expire = datetime.utcnow() + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


async def get_current_user_from_token(token: str) -> dict:
    """Decode token and return current user."""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: str = payload.get("sub")
        if username is None:
            raise credentials_exception
    except Exception:
        raise credentials_exception
    
    # Get user from database
    user = user_exists(username)
    if user is None:
        raise credentials_exception
    
    return user
