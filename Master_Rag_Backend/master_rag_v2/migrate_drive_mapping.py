"""
Migration script to load drive_file_mapping.json into MongoDB.
Run this script once to migrate your existing drive mapping to MongoDB.
"""

import json
from pymongo import MongoClient
from config import DRIVE_MAPPING_MONGO_URI, DRIVE_MAPPING_DB, DRIVE_MAPPING_COLLECTION


def migrate_drive_mapping():
    """Migrate drive_file_mapping.json to MongoDB"""
    
    # Connect to MongoDB
    print(f"Connecting to MongoDB...")
    print(f"URI: {DRIVE_MAPPING_MONGO_URI}")
    print(f"Database: {DRIVE_MAPPING_DB}")
    print(f"Collection: {DRIVE_MAPPING_COLLECTION}")
    
    client = MongoClient(DRIVE_MAPPING_MONGO_URI)
    db = client[DRIVE_MAPPING_DB]
    drive_mapping = db[DRIVE_MAPPING_COLLECTION]
    
    # Load JSON file
    print("\nLoading drive_file_mapping.json...")
    try:
        with open('drive_file_mapping.json', 'r', encoding='utf-8') as f:
            mapping = json.load(f)
    except FileNotFoundError:
        print("❌ Error: drive_file_mapping.json not found!")
        return
    except Exception as e:
        print(f"❌ Error loading JSON file: {e}")
        return
    
    # Migrate to MongoDB
    print(f"\nMigrating {len(mapping)} entries to MongoDB...")
    count = 0
    for rel_path, meta in mapping.items():
        drive_mapping.update_one(
            {"_id": rel_path},
            {"$set": {
                "file_id": meta.get("file_id"),
                "drive_link": meta.get("drive_link")
            }},
            upsert=True
        )
        count += 1
        if count % 100 == 0:
            print(f"  Migrated {count} entries...")
    
    print(f"\n✓ Successfully migrated {count} entries to MongoDB!")
    print(f"  Database: {DRIVE_MAPPING_DB}")
    print(f"  Collection: {DRIVE_MAPPING_COLLECTION}")
    
    # Verify
    total_docs = drive_mapping.count_documents({})
    print(f"  Total documents in collection: {total_docs}")
    
    # Show sample
    sample = drive_mapping.find_one()
    if sample:
        print(f"\nSample document:")
        print(f"  Path: {sample.get('_id')}")
        print(f"  Drive Link: {sample.get('drive_link')}")
    
    client.close()
    print("\n✓ Migration complete!")


if __name__ == "__main__":
    migrate_drive_mapping()
