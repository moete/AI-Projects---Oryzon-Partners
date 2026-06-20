"""
Utility functions.
"""

from config import DEBUG


def debug_print(step: str, message: str):
    """Print debug messages if DEBUG is enabled"""
    if DEBUG:
        print(f"\n[DEBUG][{step}] {message}")
