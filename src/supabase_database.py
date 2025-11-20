"""
═══════════════════════════════════════════════════════════════
SUPABASE DATABASE MANAGER
Replaces SQLite with Supabase PostgreSQL
Stores only markdown extracted content (no PDFs)
═══════════════════════════════════════════════════════════════
"""

import os
from typing import Dict, List, Any, Optional
from datetime import datetime, date
import json
import pandas as pd
import numpy as np
from dotenv import load_dotenv
from supabase import create_client, Client

# Load environment variables
load_dotenv()

def sanitize_for_json(obj):
    """Convert numpy/pandas types to native Python types for JSON serialization"""
    if isinstance(obj, dict):
        return {k: sanitize_for_json(v) for k, v in obj.items()}
    elif isinstance(obj, list):
        return [sanitize_for_json(item) for item in obj]
    elif isinstance(obj, (np.integer, np.int64, np.int32)):
        return int(obj)
    elif isinstance(obj, (np.floating, np.float64, np.float32)):
        if np.isnan(obj) or np.isinf(obj):
            return None
        return float(obj)
    elif isinstance(obj, np.ndarray):
        return sanitize_for_json(obj.tolist())
    elif pd.isna(obj):
        return None
    return obj

class SupabaseManager:
    """Manage all database operations with Supabase"""
    
    def __init__(self):
        """Initialize Supabase client"""
        self.supabase_url = os.getenv("SUPABASE_URL")
        self.supabase_key = os.getenv("SUPABASE_SERVICE_KEY")
        
        if not self.supabase_url or not self.supabase_key:
            raise ValueError(
                "Missing Supabase credentials! "
                "Please set SUPABASE_URL and SUPABASE_SERVICE_KEY in .env file"
            )
        
        self.client: Client = create_client(self.supabase_url, self.supabase_key)
        print("✅ Supabase connection established!")
    
    # ═══════════════════════════════════════════════════════════════
    # PATIENT OPERATIONS
    # ═══════════════════════════════════════════════════════════════
    
    def create_patient(self, name: str, age: int, gender: str, contact: str = None) -> int:
        """Create a new patient or return existing if matches"""
        try:
            # Check for existing patient first to prevent duplicates
            # Match on name, age, and gender (strict match for safety)
            query = self.client.table("patients").select("patient_id").eq("name", name)
            
            if gender:
                query = query.eq("gender", gender)
            
            if age:
                query = query.eq("age", age)
                
            existing = query.execute()
            
            if existing.data:
                existing_id = existing.data[0]["patient_id"]
                print(f"✅ Found existing patient: {name} (ID: {existing_id})")
                return existing_id

            # If not found, create new
            data = sanitize_for_json({
                "name": name,
                "age": age,
                "gender": gender,
                "contact": contact
            })
            result = self.client.table("patients").insert(data).execute()
            patient_id = result.data[0]["patient_id"]
            print(f"✅ Patient created: ID {patient_id}")
            return patient_id
        except Exception as e:
            print(f"❌ Error creating/finding patient: {e}")
            raise
    
    def get_patient(self, patient_id: int) -> Optional[Dict]:
        """Get patient by ID"""
        try:
            result = self.client.table("patients")\
                .select("*")\
                .eq("patient_id", patient_id)\
                .execute()
            return result.data[0] if result.data else None
        except Exception as e:
            print(f"❌ Error getting patient: {e}")
            return None
    
    def get_all_patients(self) -> pd.DataFrame:
        """Get all patients as DataFrame"""
        try:
            result = self.client.table("patients")\
                .select("*")\
                .order("created_at", desc=True)\
                .execute()
            return pd.DataFrame(result.data)
        except Exception as e:
            print(f"❌ Error getting patients: {e}")
            return pd.DataFrame()
    
    def search_patients(self, search_term: str) -> pd.DataFrame:
        """Search patients by name"""
        try:
            result = self.client.table("patients")\
                .select("*")\
                .ilike("name", f"%{search_term}%")\
                .execute()
            return pd.DataFrame(result.data)
        except Exception as e:
            print(f"❌ Error searching patients: {e}")
            return pd.DataFrame()
    
    # Compatibility aliases for SQLite interface
    def insert_patient(self, name: str, age: int, gender: str, contact: str = None) -> int:
        """Alias for create_patient (SQLite compatibility)"""
        return self.create_patient(name, age, gender, contact)
    
    def get_patient_by_code(self, patient_code: str) -> Optional[Dict]:
        """Get patient by patient code/ID (e.g., P026 or 26)"""
        try:
            print(f"🔍 [DB] Looking up patient by code/ID: {patient_code}")
            
            # Try to extract numeric ID from code (e.g., P026 -> 26)
            if patient_code.upper().startswith('P'):
                try:
                    numeric_id = int(patient_code[1:])  # Remove 'P' and convert to int
                    print(f"🔍 [DB] Extracted numeric ID: {numeric_id}")
                    
                    result = self.client.table("patients")\
                        .select("*")\
                        .eq("patient_id", numeric_id)\
                        .execute()
                    
                    if result.data:
                        print(f"✅ [DB] Found patient: {result.data[0].get('name')} (ID: {result.data[0].get('patient_id')})")
                        return result.data[0]
                except ValueError:
                    print(f"⚠️ [DB] Could not extract numeric ID from: {patient_code}")
            
            # If not P-format or extraction failed, try as direct numeric ID
            try:
                numeric_id = int(patient_code)
                result = self.client.table("patients")\
                    .select("*")\
                    .eq("patient_id", numeric_id)\
                    .execute()
                
                if result.data:
                    print(f"✅ [DB] Found patient: {result.data[0].get('name')} (ID: {result.data[0].get('patient_id')})")
                    return result.data[0]
            except ValueError:
                pass
            
            print(f"❌ [DB] No patient found with code/ID: {patient_code}")
            return None
        except Exception as e:
            print(f"❌ [DB] Error getting patient by code: {e}")
            import traceback
            traceback.print_exc()
            return None
    
    def get_patient_by_name(self, name: str) -> Optional[Dict]:
        """Get patient by exact name"""
        try:
            result = self.client.table("patients")\
                .select("*")\
                .eq("name", name)\
                .execute()
            return result.data[0] if result.data else None
        except Exception as e:
            print(f"❌ Error getting patient by name: {e}")
            return None
    
    def get_all_tests(self) -> pd.DataFrame:
        """Get all blood tests"""
        try:
            result = self.client.table("blood_tests")\
                .select("*")\
                .order("test_date", desc=True)\
                .execute()
            return pd.DataFrame(result.data)
        except Exception as e:
            print(f"❌ Error getting all tests: {e}")
            return pd.DataFrame()
    
    def get_unique_parameter_count(self) -> int:
        """Get count of unique parameters"""
        try:
            result = self.client.table("test_parameters")\
                .select("normalized_name", count="exact")\
                .execute()
            # Get unique count by fetching all and counting unique
            params = pd.DataFrame(result.data)
            return params['normalized_name'].nunique() if not params.empty else 0
        except Exception as e:
            print(f"❌ Error getting parameter count: {e}")
            return 0
    
    def get_available_parameters_list(self) -> List[Dict]:
        """Get list of all available parameters with metadata"""
        try:
            result = self.client.table("test_parameters")\
                .select("normalized_name, parameter_name, unit, category")\
                .execute()
            
            # Get unique parameters
            df = pd.DataFrame(result.data)
            if df.empty:
                return []
            
            unique_params = df.drop_duplicates(subset=['normalized_name'])
            return unique_params.to_dict('records')
        except Exception as e:
            print(f"❌ Error getting available parameters: {e}")
            return []
    
    # ═══════════════════════════════════════════════════════════════
    # BLOOD TEST OPERATIONS
    # ═══════════════════════════════════════════════════════════════
    
    def create_blood_test(self, patient_id: int, test_date: date, 
                         test_data: Dict[str, Any]) -> int:
        """Create a new blood test record"""
        try:
            data = {
                "patient_id": int(patient_id),
                "test_date": test_date.isoformat() if isinstance(test_date, date) else test_date,
                **sanitize_for_json(test_data)
            }
            result = self.client.table("blood_tests").insert(data).execute()
            test_id = result.data[0]["test_id"]
            print(f"✅ Blood test recorded: ID {test_id}")
            return test_id
        except Exception as e:
            print(f"❌ Error creating blood test: {e}")
            raise
    
    def get_patient_tests(self, patient_id: int) -> pd.DataFrame:
        """Get all tests for a patient"""
        try:
            result = self.client.table("blood_tests")\
                .select("*")\
                .eq("patient_id", patient_id)\
                .order("test_date", desc=True)\
                .execute()
            return pd.DataFrame(result.data)
        except Exception as e:
            print(f"❌ Error getting patient tests: {e}")
            return pd.DataFrame()
    
    # Compatibility alias for SQLite interface
    def insert_blood_test(self, patient_id: int, test_data: Dict[str, Any]) -> int:
        """Alias for create_blood_test (SQLite compatibility)"""
        # Extract test_date
        test_date = test_data.pop('test_date', date.today())
        
        # Define standard blood_tests table columns
        standard_columns = {
            'hemoglobin', 'wbc_count', 'rbc_count', 'platelet_count',
            'glucose', 'cholesterol', 'triglycerides', 'creatinine',
            'alt_sgpt', 'ast_sgot', 'uploaded_file', 'raw_data'
        }
        
        # Helper function to extract numeric value from string
        def extract_numeric(value):
            if value is None:
                return None
            if isinstance(value, (int, float)):
                return value
            if isinstance(value, str):
                # Try to extract just the number part
                import re
                match = re.search(r'[-+]?\d*\.?\d+', value)
                if match:
                    try:
                        return float(match.group())
                    except:
                        return None
            return None
        
        # Separate standard fields from dynamic parameters
        standard_data = {}
        dynamic_params = []
        
        for key, value in test_data.items():
            if key in standard_columns:
                # Extract numeric value for standard columns
                numeric_value = extract_numeric(value)
                if numeric_value is not None:
                    standard_data[key] = numeric_value
            else:
                # Store as dynamic parameter with both numeric and text
                numeric_value = extract_numeric(value)
                dynamic_params.append({
                    'parameter_name': key,
                    'normalized_name': key.lower().replace(' ', '_'),
                    'value': numeric_value,
                    'value_text': str(value) if value is not None else None
                })
        
        # Create blood test with standard fields only
        test_id = self.create_blood_test(patient_id, test_date, standard_data)
        
        # Save dynamic parameters if any
        if dynamic_params:
            self.save_test_parameters(test_id, dynamic_params)
        
        return test_id
    
    # ═══════════════════════════════════════════════════════════════
    # DOCUMENT OPERATIONS (Markdown only)
    # ═══════════════════════════════════════════════════════════════
    
    def save_document_markdown(self, patient_id: int, file_name: str, 
                              markdown_content: str, file_type: str = "pdf") -> int:
        """Save document markdown content (no PDF storage)"""
        try:
            data = {
                "patient_id": int(patient_id),
                "file_name": str(file_name),
                "file_type": str(file_type),
                "markdown_content": str(markdown_content),
                "processed_text": str(markdown_content)  # For backward compatibility
            }
            result = self.client.table("documents").insert(data).execute()
            doc_id = result.data[0]["doc_id"]
            print(f"✅ Document markdown saved: ID {doc_id}")
            return doc_id
        except Exception as e:
            print(f"❌ Error saving document: {e}")
            raise
    
    def save_document_sections(self, doc_id: int, sections: List[Dict]) -> None:
        """Save document sections (markdown structure)"""
        try:
            for idx, section in enumerate(sections):
                data = {
                    "doc_id": doc_id,
                    "section_type": section.get("type", "paragraph"),
                    "section_level": section.get("level", 0),
                    "section_title": section.get("title", ""),
                    "markdown_content": section.get("content", ""),
                    "section_order": idx
                }
                self.client.table("document_sections").insert(data).execute()
            print(f"✅ {len(sections)} document sections saved")
        except Exception as e:
            print(f"❌ Error saving document sections: {e}")
    
    def get_document_markdown(self, doc_id: int) -> Optional[str]:
        """Get document markdown content"""
        try:
            result = self.client.table("documents")\
                .select("markdown_content")\
                .eq("doc_id", doc_id)\
                .execute()
            return result.data[0]["markdown_content"] if result.data else None
        except Exception as e:
            print(f"❌ Error getting document: {e}")
            return None
    
    def get_latest_patient_document(self, patient_id: int) -> Optional[Dict]:
        """Get latest document for a patient"""
        try:
            result = self.client.table("documents")\
                .select("processed_text, file_name, markdown_content")\
                .eq("patient_id", patient_id)\
                .order("uploaded_at", desc=True)\
                .limit(1)\
                .execute()
            return result.data[0] if result.data else None
        except Exception as e:
            print(f"❌ Error getting latest document: {e}")
            return None
    
    # Compatibility aliases for SQLite interface
    def insert_document(self, patient_id: int, file_name: str, file_type: str, 
                       file_path: str, processed_text: str) -> int:
        """Alias for save_document_markdown (SQLite compatibility)"""
        # Convert processed_text to markdown format
        return self.save_document_markdown(patient_id, file_name, processed_text, file_type)
    
    def bulk_insert_document_sections(self, doc_id: int, sections: List[Dict]) -> None:
        """Alias for save_document_sections (SQLite compatibility)"""
        return self.save_document_sections(doc_id, sections)
    
    # ═══════════════════════════════════════════════════════════════
    # TEST PARAMETERS (Dynamic key-value storage)
    # ═══════════════════════════════════════════════════════════════
    
    def save_test_parameters(self, test_id: int, parameters: List[Dict]) -> None:
        """Save test parameters"""
        try:
            data_list = []
            for param in parameters:
                data = {
                    "test_id": int(test_id),
                    "parameter_name": param.get("parameter_name"),
                    "normalized_name": param.get("normalized_name"),
                    "value": param.get("value"),
                    "value_text": param.get("value_text"),
                    "unit": param.get("unit"),
                    "ref_min": param.get("ref_min"),
                    "ref_max": param.get("ref_max"),
                    "category": param.get("category"),
                    "raw_name": param.get("raw_name")
                }
                # Sanitize the entire data dict
                data_list.append(sanitize_for_json(data))
            
            if data_list:
                self.client.table("test_parameters").insert(data_list).execute()
                print(f"✅ {len(data_list)} parameters saved")
        except Exception as e:
            print(f"❌ Error saving parameters: {e}")
    
    def get_test_parameters(self, test_id: int) -> pd.DataFrame:
        """Get all parameters for a test"""
        try:
            result = self.client.table("test_parameters")\
                .select("*")\
                .eq("test_id", test_id)\
                .execute()
            return pd.DataFrame(result.data)
        except Exception as e:
            print(f"❌ Error getting parameters: {e}")
            return pd.DataFrame()
    
    # Compatibility alias for SQLite interface
    def bulk_insert_test_parameters(self, test_id: int, parameters: List[Dict]) -> None:
        """Alias for save_test_parameters (SQLite compatibility)"""
        return self.save_test_parameters(test_id, parameters)
    
    def get_patient_parameters_long(self, patient_id: int) -> pd.DataFrame:
        """Alias for get_patient_parameters (SQLite compatibility)"""
        return self.get_patient_parameters(patient_id)
    
    def get_patient_parameters(self, patient_id: int) -> pd.DataFrame:
        """Get all parameters for a patient across all tests"""
        try:
            # Direct join logic (RPC function likely missing in DB)
            tests = self.get_patient_tests(patient_id)
            if tests.empty:
                return pd.DataFrame()
            
            all_params = []
            for _, test in tests.iterrows():
                test_id = test['test_id']
                test_date = test['test_date']
                params = self.get_test_parameters(test_id)
                if not params.empty:
                    # Add test_date to each parameter row
                    params['test_date'] = test_date
                    params['test_id'] = test_id
                    params['patient_id'] = patient_id
                    all_params.append(params)
            
            return pd.concat(all_params, ignore_index=True) if all_params else pd.DataFrame()
        except Exception as e:
            print(f"❌ Error getting patient parameters: {e}")
            return pd.DataFrame()
    
    # ═══════════════════════════════════════════════════════════════
    # STUDY OPERATIONS
    # ═══════════════════════════════════════════════════════════════
    
    def create_study(self, study_data: Dict = None, **kwargs) -> int:
        """Create a new study (accepts dict or kwargs for SQLite compatibility)"""
        try:
            # Handle both dict and kwargs
            if study_data is None:
                study_data = kwargs
            
            # Convert empty strings to None for date fields
            if 'start_date' in study_data and study_data['start_date'] == '':
                study_data['start_date'] = None
            if 'end_date' in study_data and study_data['end_date'] == '':
                study_data['end_date'] = None
            
            sanitized_data = sanitize_for_json(study_data)
            result = self.client.table("studies").insert(sanitized_data).execute()
            study_id = result.data[0]["study_id"]
            print(f"✅ Study created: ID {study_id}")
            return study_id
        except Exception as e:
            print(f"❌ Error creating study: {e}")
            raise
    
    def get_study(self, study_id: int) -> Optional[Dict]:
        """Get study by ID"""
        try:
            result = self.client.table("studies")\
                .select("*")\
                .eq("study_id", study_id)\
                .execute()
            return result.data[0] if result.data else None
        except Exception as e:
            print(f"❌ Error getting study: {e}")
            return None
    
    def get_all_studies(self) -> pd.DataFrame:
        """Get all studies as DataFrame with patient counts"""
        try:
            # Use study_summary view which includes patient_count and group_count
            result = self.client.table("study_summary")\
                .select("*")\
                .order("created_at", desc=True)\
                .execute()
            return pd.DataFrame(result.data)
        except Exception as e:
            print(f"❌ Error getting studies: {e}")
            # Fallback to basic studies table
            try:
                result = self.client.table("studies")\
                    .select("*")\
                    .order("created_at", desc=True)\
                    .execute()
                return pd.DataFrame(result.data)
            except:
                return pd.DataFrame()
    
    def update_study(self, study_id: int, updates: Dict) -> bool:
        """Update study"""
        try:
            self.client.table("studies")\
                .update(updates)\
                .eq("study_id", study_id)\
                .execute()
            return True
        except Exception as e:
            print(f"❌ Error updating study: {e}")
            return False
    
    def add_study_file(self, study_id: int, file_name: str, file_type: str) -> int:
        """Track file upload for a study (file stored locally, metadata in DB)"""
        try:
            # For now, just return a dummy file_id since we're not storing files in Supabase
            # The actual file is stored locally and linked via patient/document records
            print(f"📝 File tracked: {file_name} for study {study_id}")
            return study_id  # Return study_id as file_id for simplicity
        except Exception as e:
            print(f"❌ Error tracking file: {e}")
            return 0
    
    def mark_file_processed(self, file_id: int) -> bool:
        """Mark file as processed (stub for compatibility)"""
        try:
            print(f"✅ File {file_id} marked as processed")
            return True
        except Exception as e:
            print(f"❌ Error marking file as processed: {e}")
            return False
    
    def delete_study(self, study_id: int) -> bool:
        """Delete study (cascade deletes related data)"""
        try:
            self.client.table("studies")\
                .delete()\
                .eq("study_id", study_id)\
                .execute()
            return True
        except Exception as e:
            print(f"❌ Error deleting study: {e}")
            return False
    
    # ═══════════════════════════════════════════════════════════════
    # STUDY GROUPS
    # ═══════════════════════════════════════════════════════════════
    
    def create_study_group(self, study_id: int, group_name: str, 
                          description: str = "", color: str = "#3B82F6") -> int:
        """Create a study group"""
        try:
            data = {
                "study_id": study_id,
                "group_name": group_name,
                "description": description,
                "color": color
            }
            result = self.client.table("study_groups").insert(data).execute()
            return result.data[0]["group_id"]
        except Exception as e:
            print(f"❌ Error creating group: {e}")
            raise
    
    # Compatibility alias
    def create_group(self, study_id: int, group_name: str, 
                    description: str = "", color: str = "#3B82F6") -> int:
        """Alias for create_study_group (SQLite compatibility)"""
        return self.create_study_group(study_id, group_name, description, color)
    
    def get_study_groups(self, study_id: int) -> List[Dict]:
        """Get all groups for a study with patient counts"""
        try:
            print(f"🔍 [GROUPS] Getting groups for study {study_id}")
            
            # Get all groups
            result = self.client.table("study_groups")\
                .select("*")\
                .eq("study_id", study_id)\
                .execute()
            
            groups = result.data
            print(f"🔍 [GROUPS] Found {len(groups)} groups")
            
            # Add patient count to each group
            for group in groups:
                # Count patients in this group
                patient_count = self.client.table("study_patients")\
                    .select("patient_id", count="exact")\
                    .eq("group_id", group['group_id'])\
                    .execute()
                
                group['patient_count'] = patient_count.count if hasattr(patient_count, 'count') else 0
                print(f"🔍 [GROUPS] Group '{group['group_name']}' has {group['patient_count']} patients")
            
            return groups
        except Exception as e:
            print(f"❌ [GROUPS] Error getting groups: {e}")
            import traceback
            traceback.print_exc()
            return []
    
    # ═══════════════════════════════════════════════════════════════
    # STUDY PATIENTS
    # ═══════════════════════════════════════════════════════════════
    
    def add_patient_to_study(self, study_id: int, patient_id: int, 
                            group_id: int = None) -> bool:
        """Add patient to study"""
        try:
            data = {
                "study_id": study_id,
                "patient_id": patient_id,
                "group_id": group_id
            }
            self.client.table("study_patients").insert(data).execute()
            return True
        except Exception as e:
            print(f"❌ Error adding patient to study: {e}")
            return False
    
    def add_patients_to_group(self, group_id: int, patient_ids: List[int]) -> int:
        """Add multiple patients to a group"""
        try:
            count = 0
            for patient_id in patient_ids:
                # Update the group_id for this patient in study_patients
                self.client.table("study_patients")\
                    .update({"group_id": group_id})\
                    .eq("patient_id", patient_id)\
                    .execute()
                count += 1
            print(f"✅ Added {count} patients to group {group_id}")
            return count
        except Exception as e:
            print(f"❌ Error adding patients to group: {e}")
            return 0
    
    def get_study_patients(self, study_id: int, group_id: int = None) -> pd.DataFrame:
        """Get all patients in a study"""
        try:
            print(f"🔍 [PATIENTS] Getting patients for study {study_id}, group {group_id}")
            
            query = self.client.table("study_patients")\
                .select("*, patients(*), study_groups(*)")\
                .eq("study_id", study_id)
            
            if group_id:
                query = query.eq("group_id", group_id)
            
            result = query.execute()
            print(f"🔍 [PATIENTS] Found {len(result.data)} patient records")
            
            # Flatten the nested structure
            flattened = []
            for row in result.data:
                patient_data = row.get('patients', {})
                group_data = row.get('study_groups', {})
                
                # Debug first patient
                if len(flattened) == 0:
                    print(f"🔍 [PATIENTS] Sample patient data: {patient_data}")
                
                flattened.append({
                    'patient_id': patient_data.get('patient_id'),
                    'name': patient_data.get('name'),
                    'age': patient_data.get('age'),
                    'gender': patient_data.get('gender'),  # This should come from patients table
                    'group_id': row.get('group_id'),
                    'group_name': group_data.get('group_name') if group_data else None,
                    'added_at': row.get('added_at')
                })
            
            df = pd.DataFrame(flattened)
            if not df.empty:
                print(f"🔍 [PATIENTS] DataFrame columns: {list(df.columns)}")
                print(f"🔍 [PATIENTS] Sample row: {df.iloc[0].to_dict()}")
            
            return df
        except Exception as e:
            print(f"❌ [PATIENTS] Error getting study patients: {e}")
            import traceback
            traceback.print_exc()
            return pd.DataFrame()
    
    def get_available_parameters(self, study_id: int) -> List[Dict]:
        """Get all unique parameters from study patients"""
        try:
            # This requires a custom SQL function or RPC call
            # For now, we'll do it in Python
            patients_df = self.get_study_patients(study_id)
            if patients_df.empty:
                return []
            
            patient_ids = patients_df['patient_id'].tolist()
            
            # First get test_ids for these patients
            tests_result = self.client.table("blood_tests")\
                .select("test_id")\
                .in_("patient_id", patient_ids)\
                .execute()
            
            test_ids = [t['test_id'] for t in tests_result.data]
            
            if not test_ids:
                return []
            
            # Get all parameters for these tests
            result = self.client.table("test_parameters")\
                .select("parameter_name, normalized_name, unit, category")\
                .in_("test_id", test_ids)\
                .execute()
            
            # Get unique parameters
            params_dict = {}
            for param in result.data:
                norm_name = param['normalized_name']
                if norm_name and norm_name not in params_dict:
                    params_dict[norm_name] = param
            
            return list(params_dict.values())
        except Exception as e:
            print(f"❌ Error getting parameters: {e}")
            return []
    
    def get_selected_parameters(self, study_id: int) -> List[str]:
        """Get selected parameters for a study (stub - returns empty for now)"""
        # In SQLite, this would query a study_parameters table
        # For now, return empty list as parameters are selected on-the-fly
        return []
    
    def select_parameters(self, study_id: int, parameters: List[str]) -> int:
        """Select parameters for a study (stub - returns count)"""
        # In SQLite, this would insert into study_parameters table
        # For now, just return the count as parameters are selected on-the-fly
        return len(parameters)
    
    def get_study_files(self, study_id: int) -> List[Dict]:
        """Get files for a study (stub - returns empty)"""
        # Files are stored locally, not in Supabase
        return []
    
    def get_analytics(self, study_id: int) -> List[Dict]:
        """Get analytics results for a study"""
        return self.get_analytics_results(study_id)
    
    def get_study_data_matrix(self, study_id: int, parameters: List[str] = None) -> pd.DataFrame:
        """Get data matrix for analytics (compatibility method for study_analytics.py)"""
        try:
            # Get all patients in the study
            patients_df = self.get_study_patients(study_id)
            if patients_df.empty:
                return pd.DataFrame()
            
            patient_ids = patients_df['patient_id'].tolist()
            
            # Get all blood tests for these patients
            tests_result = self.client.table("blood_tests")\
                .select("test_id, patient_id, test_date")\
                .in_("patient_id", patient_ids)\
                .execute()
            
            if not tests_result.data:
                return pd.DataFrame()
            
            test_ids = [t['test_id'] for t in tests_result.data]
            
            # Get test parameters
            query = self.client.table("test_parameters")\
                .select("test_id, normalized_name, value, value_text")
            
            if parameters:
                query = query.in_("normalized_name", parameters)
            
            params_result = query.in_("test_id", test_ids).execute()
            
            if not params_result.data:
                return pd.DataFrame()
            
            # Combine the data
            tests_df = pd.DataFrame(tests_result.data)
            params_df = pd.DataFrame(params_result.data)
            
            # Merge tests with parameters
            merged = params_df.merge(tests_df, on='test_id')
            
            # Add patient info
            patient_info = patients_df[['patient_id', 'age', 'gender']].drop_duplicates()
            result = merged.merge(patient_info, on='patient_id', how='left')
            
            return result
        except Exception as e:
            print(f"❌ Error getting study data matrix: {e}")
            return pd.DataFrame()
    
    # ═══════════════════════════════════════════════════════════════
    # STUDY ANALYTICS
    # ═══════════════════════════════════════════════════════════════
    
    def save_analytics_result(self, study_id: int, analysis_type: str,
                             parameters: List[str], results: Dict,
                             visualization_data: str = None) -> int:
        """Save analytics results"""
        try:
            data = {
                "study_id": study_id,
                "analysis_type": analysis_type,
                "parameters": json.dumps(parameters),
                "results": json.dumps(results),
                "visualization_data": visualization_data
            }
            result = self.client.table("study_analytics").insert(data).execute()
            return result.data[0]["analytics_id"]
        except Exception as e:
            print(f"❌ Error saving analytics: {e}")
            return None
    
    # Compatibility alias
    def save_analytics(self, study_id: int, analysis_type: str,
                      parameters: List[str], results: Dict,
                      visualization_data: str = None) -> int:
        """Alias for save_analytics_result (SQLite compatibility)"""
        return self.save_analytics_result(study_id, analysis_type, parameters, results, visualization_data)
    
    def get_analytics_results(self, study_id: int, 
                             analysis_type: str = None) -> List[Dict]:
        """Get analytics results for a study"""
        try:
            query = self.client.table("study_analytics")\
                .select("*")\
                .eq("study_id", study_id)
            
            if analysis_type:
                query = query.eq("analysis_type", analysis_type)
            
            result = query.order("created_at", desc=True).execute()
            return result.data
        except Exception as e:
            print(f"❌ Error getting analytics: {e}")
            return []
    
    # ═══════════════════════════════════════════════════════════════
    # STUDY FINDINGS
    # ═══════════════════════════════════════════════════════════════
    
    def save_finding(self, study_id: int, finding_type: str, title: str, content: str) -> int:
        """Save a study finding (AI insights, manual notes, etc.)"""
        try:
            print(f"💾 [DB] Saving finding for study {study_id}: {title}")
            
            # For now, store findings in study_analytics table with special type
            data = {
                "study_id": study_id,
                "analysis_type": f"finding_{finding_type}",
                "parameters": json.dumps([]),
                "results": json.dumps({
                    "title": title,
                    "content": content,
                    "finding_type": finding_type
                })
            }
            
            result = self.client.table("study_analytics").insert(data).execute()
            print(f"✅ [DB] Finding saved with ID: {result.data[0]['analytics_id']}")
            return result.data[0]["analytics_id"]
        except Exception as e:
            print(f"❌ [DB] Error saving finding: {e}")
            import traceback
            traceback.print_exc()
            return None
    
    def get_study_findings(self, study_id: int) -> List[Dict]:
        """Get all findings for a study"""
        try:
            print(f"📋 [DB] Getting findings for study {study_id}")
            
            # Get all analytics with finding_ prefix
            result = self.client.table("study_analytics")\
                .select("*")\
                .eq("study_id", study_id)\
                .like("analysis_type", "finding_%")\
                .order("created_at", desc=True)\
                .execute()
            
            findings = []
            for item in result.data:
                # Parse results JSON
                results = item.get('results', {})
                if isinstance(results, str):
                    try:
                        results = json.loads(results)
                    except:
                        results = {}
                
                findings.append({
                    "finding_id": item.get("analytics_id"),
                    "study_id": study_id,
                    "finding_type": results.get("finding_type", "unknown"),
                    "title": results.get("title", "Untitled"),
                    "content": results.get("content", ""),
                    "created_at": item.get("created_at")
                })
            
            print(f"✅ [DB] Found {len(findings)} findings")
            return findings
        except Exception as e:
            print(f"❌ [DB] Error getting findings: {e}")
            import traceback
            traceback.print_exc()
            return []
    
    # ═══════════════════════════════════════════════════════════════
    # UTILITY FUNCTIONS
    # ═══════════════════════════════════════════════════════════════
    
    def get_system_stats(self) -> Dict:
        """Get system statistics"""
        try:
            patient_count = len(self.client.table("patients").select("patient_id").execute().data)
            test_count = len(self.client.table("blood_tests").select("test_id").execute().data)
            study_count = len(self.client.table("studies").select("study_id").execute().data)
            
            return {
                "total_patients": patient_count,
                "total_tests": test_count,
                "total_studies": study_count
            }
        except Exception as e:
            print(f"❌ Error getting stats: {e}")
            return {}


# ═══════════════════════════════════════════════════════════════
# SINGLETON INSTANCE
# ═══════════════════════════════════════════════════════════════

_supabase_instance = None

def get_supabase_db() -> SupabaseManager:
    """Get singleton Supabase database instance"""
    global _supabase_instance
    if _supabase_instance is None:
        _supabase_instance = SupabaseManager()
    return _supabase_instance
