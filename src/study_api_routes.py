"""
═══════════════════════════════════════════════════════════════
STUDY MANAGEMENT API ROUTES
REST API endpoints for case study management system
═══════════════════════════════════════════════════════════════
"""

from fastapi import APIRouter, File, UploadFile, HTTPException, Form
from fastapi.responses import JSONResponse, FileResponse
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
import tempfile
import os
from datetime import datetime
import io
import json
import pandas as pd
import numpy as np
import sqlite3

from src.study_analytics import StudyAnalytics, run_full_analysis
from src.medical_document_processor import MedicalProcessingPipeline
from src.config import GEMINI_API_KEY, USE_SUPABASE, SQLITE_DB_PATH
from src.database_factory import get_database, get_study_database

# Initialize router
router = APIRouter(prefix="/api/studies", tags=["studies"])

# Initialize managers (singleton pattern)
study_db = None
analytics_engine = None
pipeline = None

def get_study_db():
    global study_db
    if study_db is None:
        study_db = get_study_database()
    return study_db

def get_analytics():
    global analytics_engine
    if analytics_engine is None:
        db = get_study_db()
        analytics_engine = StudyAnalytics(db, GEMINI_API_KEY)
    return analytics_engine

def get_pipeline():
    global pipeline
    if pipeline is None:
        if USE_SUPABASE:
            pipeline = MedicalProcessingPipeline(GEMINI_API_KEY, db_path=None, use_supabase=True)
        else:
            pipeline = MedicalProcessingPipeline(GEMINI_API_KEY, db_path=SQLITE_DB_PATH)
    return pipeline


# ═══════════════════════════════════════════════════════════════
# PYDANTIC MODELS
# ═══════════════════════════════════════════════════════════════

class StudyCreate(BaseModel):
    study_name: str
    description: Optional[str] = None
    disease_type: Optional[str] = None
    tags: Optional[List[str]] = None
    hospital: Optional[str] = None
    doctor_name: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None

class StudyUpdate(BaseModel):
    study_name: Optional[str] = None
    description: Optional[str] = None
    disease_type: Optional[str] = None
    tags: Optional[List[str]] = None
    hospital: Optional[str] = None
    doctor_name: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    status: Optional[str] = None

class GroupCreate(BaseModel):
    group_name: str
    description: Optional[str] = None
    color: Optional[str] = None

class AddPatientsToGroup(BaseModel):
    patient_ids: List[int]

class SelectParameters(BaseModel):
    parameters: List[Dict[str, Any]]

class AnalyticsRequest(BaseModel):
    parameters: List[str]
    method: Optional[str] = 'pearson'
    viz_type: Optional[str] = 'scatter_matrix'
    group_ids: Optional[List[int]] = []

class GroupComparisonRequest(BaseModel):
    group_ids: List[int]
    parameters: List[str]
    test_type: Optional[str] = 'auto'

class AddPatientRequest(BaseModel):
    patient_code: str
    group_id: Optional[int] = None


# ═══════════════════════════════════════════════════════════════
# STUDY CRUD ENDPOINTS
# ═══════════════════════════════════════════════════════════════

@router.post("/create")
async def create_study(study: StudyCreate):
    """Create a new case study"""
    try:
        db = get_study_db()
        study_id = db.create_study(
            study_name=study.study_name,
            description=study.description,
            disease_type=study.disease_type,
            tags=study.tags,
            hospital=study.hospital,
            doctor_name=study.doctor_name,
            start_date=study.start_date,
            end_date=study.end_date
        )
        
        return {
            "success": True,
            "study_id": study_id,
            "study_name": study.study_name,
            "message": "Study created successfully"
        }
    
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to create study: {str(e)}")


@router.get("")
async def get_all_studies():
    """Get all studies (gallery view)"""
    try:
        db = get_study_db()
        studies_df = db.get_all_studies()
        
        if studies_df.empty:
            return []
        
        # Convert to list of dicts
        studies = studies_df.to_dict('records')
        
        # Parse tags JSON
        for study in studies:
            if study.get('tags'):
                import json
                try:
                    study['tags'] = json.loads(study['tags'])
                except:
                    study['tags'] = []
        
        return studies
    
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to retrieve studies: {str(e)}")


@router.get("/{study_id}")
async def get_study(study_id: int):
    """Get study details"""
    try:
        db = get_study_db()
        study = db.get_study(study_id)
        
        if not study:
            raise HTTPException(status_code=404, detail="Study not found")
        
        return study
    
    except HTTPException:
        raise
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to retrieve study: {str(e)}")


@router.put("/{study_id}")
async def update_study(study_id: int, study: StudyUpdate):
    """Update study details"""
    try:
        db = get_study_db()
        
        # Build update dict (only non-None values)
        update_data = {k: v for k, v in study.dict().items() if v is not None}
        
        if not update_data:
            raise HTTPException(status_code=400, detail="No fields to update")
        
        success = db.update_study(study_id, **update_data)
        
        if not success:
            raise HTTPException(status_code=404, detail="Study not found")
        
        return {
            "success": True,
            "message": "Study updated successfully"
        }
    
    except HTTPException:
        raise
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to update study: {str(e)}")


@router.delete("/{study_id}")
async def delete_study(study_id: int):
    """Delete study (archive)"""
    try:
        db = get_study_db()
        success = db.delete_study(study_id)
        
        if not success:
            raise HTTPException(status_code=404, detail="Study not found")
        
        return {
            "success": True,
            "message": "Study deleted successfully"
        }
    
    except HTTPException:
        raise
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to delete study: {str(e)}")


# ═══════════════════════════════════════════════════════════════
# FILE UPLOAD ENDPOINTS
# ═══════════════════════════════════════════════════════════════

@router.post("/{study_id}/upload")
async def upload_to_study(study_id: int, file: UploadFile = File(...), group_id: Optional[int] = None):
    """Upload and process document for a study"""
    import traceback
    import logging
    logger = logging.getLogger(__name__)
    
    print(f"\n{'='*70}")
    print(f"📤 [UPLOAD] Starting upload for study {study_id}")
    print(f"📄 [UPLOAD] File: {file.filename}")
    print(f"👥 [UPLOAD] Group ID: {group_id}")
    print(f"{'='*70}\n")
    
    try:
        db = get_study_db()
        pipe = get_pipeline()
        
        # Verify study exists
        study = db.get_study(study_id)
        if not study:
            print(f"❌ [UPLOAD] Study {study_id} not found")
            raise HTTPException(status_code=404, detail="Study not found")
        
        print(f"✅ [UPLOAD] Study '{study.get('study_name', study_id)}' found")
        
        # Save uploaded file temporarily
        with tempfile.NamedTemporaryFile(delete=False, suffix=os.path.splitext(file.filename)[1]) as tmp:
            content = await file.read()
            tmp.write(content)
            tmp_path = tmp.name
        
        print(f"💾 [UPLOAD] File saved to temp: {tmp_path}")
        
        try:
            # Track file in database
            file_type = os.path.splitext(file.filename)[1].lower()
            file_id = db.add_study_file(
                study_id=study_id,
                file_name=file.filename,
                file_type=file_type
            )
            
            print(f"📝 [UPLOAD] File tracked in DB with ID: {file_id}")
            
            # Process with existing pipeline
            print(f"🔄 [UPLOAD] Processing document with pipeline...")
            patient_id = pipe.process_single_document(tmp_path, show_dashboard=False)
            print(f"📊 [UPLOAD] Processing complete, patient_id: {patient_id}")
            
            # Get patient details (works with both SQLite and Supabase)
            if patient_id:
                print(f"👤 [UPLOAD] Getting patient details for ID: {patient_id}")
                patient = db.get_patient(patient_id) if hasattr(db, 'get_patient') else None
                
                if isinstance(patient, dict):
                    patient_name = patient.get('name')
                    print(f"👤 [UPLOAD] Patient name (dict): {patient_name}")
                elif patient:
                    patient_name = patient[1]  # SQLite tuple
                    print(f"👤 [UPLOAD] Patient name (tuple): {patient_name}")
                else:
                    patient_name = None
                    print(f"⚠️ [UPLOAD] No patient data found")
                
                # Get parameter count
                params_df = db.get_patient_parameters(patient_id) if hasattr(db, 'get_patient_parameters') else pd.DataFrame()
                param_count = len(params_df) if not params_df.empty else 0
                print(f"📊 [UPLOAD] Parameter count: {param_count}")
                
                result = {
                    'success': True,
                    'patient_id': patient_id,
                    'patient_name': patient_name,
                    'parameter_count': param_count
                }
            else:
                print(f"❌ [UPLOAD] No patient_id returned from processing")
                result = {
                    'success': False,
                    'error': 'Failed to process document'
                }
            
            print(f"📊 [UPLOAD] Result: {result}")
            
            if result.get('success'):
                # Mark file as processed
                print(f"✅ [UPLOAD] Marking file as processed...")
                db.mark_file_processed(file_id)
                
                # Add patient to study
                patient_id = result.get('patient_id')
                if patient_id:
                    print(f"👥 [UPLOAD] Adding patient {patient_id} to study {study_id}...")
                    success = db.add_patient_to_study(study_id, patient_id, group_id)
                    print(f"� [UPLOAD] Add patient result: {success}")
                
                response = {
                    "success": True,
                    "file_id": file_id,
                    "patient_id": int(patient_id) if patient_id else None,
                    "patient_name": result.get('patient_name'),
                    "parameter_count": result.get('parameter_count', 0),
                    "message": "Document processed successfully"
                }
                print(f"\n{'='*70}")
                print(f"✅ [UPLOAD] SUCCESS! Returning response:")
                print(f"   Patient ID: {response['patient_id']}")
                print(f"   Patient Name: {response['patient_name']}")
                print(f"   Parameters: {response['parameter_count']}")
                print(f"{'='*70}\n")
                return response
            else:
                error_msg = result.get('error', 'Processing failed')
                print(f"❌ [UPLOAD] Processing failed: {error_msg}")
                return {
                    "success": False,
                    "error": error_msg
                }
        
        finally:
            # Clean up temp file
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
                print(f"🗑️ [UPLOAD] Temp file cleaned up")
    
    except HTTPException:
        raise
    except Exception as e:
        print(f"\n{'='*70}")
        print(f"❌ [UPLOAD] EXCEPTION OCCURRED:")
        print(f"   Error: {str(e)}")
        print(f"   Type: {type(e).__name__}")
        print(f"{'='*70}")
        print(traceback.format_exc())
        print(f"{'='*70}\n")
        raise HTTPException(status_code=500, detail=f"Upload failed: {str(e)}")


@router.post("/{study_id}/upload-batch")
async def upload_batch_to_study(study_id: int, files: List[UploadFile] = File(...)):
    """Upload multiple documents to a study"""
    try:
        db = get_study_db()
        
        # Verify study exists
        study = db.get_study(study_id)
        if not study:
            raise HTTPException(status_code=404, detail="Study not found")
        
        results = []
        
        for file in files:
            try:
                # Process each file
                result = await upload_to_study(study_id, file)
                results.append({
                    "filename": file.filename,
                    **result
                })
            except Exception as e:
                results.append({
                    "filename": file.filename,
                    "success": False,
                    "error": str(e)
                })
        
        successful = sum(1 for r in results if r.get('success'))
        
        return {
            "total": len(files),
            "successful": successful,
            "failed": len(files) - successful,
            "results": results
        }
    
    except HTTPException:
        raise
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to upload batch: {str(e)}")


@router.post("/{study_id}/patients/{patient_id}/process-images")
async def process_images_for_patient(
    study_id: int, 
    patient_id: int,
    files: List[UploadFile] = File(...)
):
    """Process medical images for a specific patient using Hugging Face Vision Models"""
    from PIL import Image
    import io
    import json
    import torch
    from transformers import AutoProcessor, AutoModel, BlipProcessor, Blip2ForConditionalGeneration
    
    try:
        print(f"\n{'='*60}")
        print(f"[IMAGE PROCESSING] Processing {len(files)} images for patient {patient_id}")
        print(f"{'='*60}")
        
        db = get_study_db()
        
        # Verify study and patient exist
        study = db.get_study(study_id)
        if not study:
            raise HTTPException(status_code=404, detail="Study not found")
        
        # Verify patient exists
        conn = db.get_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT name FROM patients WHERE patient_id = ?", (patient_id,))
        patient = cursor.fetchone()
        if not patient:
            raise HTTPException(status_code=404, detail="Patient not found")
        
        patient_name = patient[0]
        print(f"[IMAGE PROCESSING] Patient: {patient_name} (ID: {patient_id})")
        
        # Load BLIP-2 model for medical image analysis
        print("[IMAGE PROCESSING] Loading vision model...")
        device = "cuda" if torch.cuda.is_available() else "cpu"
        processor = BlipProcessor.from_pretrained("Salesforce/blip-image-captioning-large")
        model = Blip2ForConditionalGeneration.from_pretrained(
            "Salesforce/blip2-opt-2.7b",
            torch_dtype=torch.float16 if device == "cuda" else torch.float32
        ).to(device)
        print(f"[IMAGE PROCESSING] Model loaded on {device}")
        
        results = []
        
        for idx, file in enumerate(files, 1):
            try:
                print(f"\n[IMAGE {idx}/{len(files)}] Processing: {file.filename}")
                
                # Read image
                contents = await file.read()
                image = Image.open(io.BytesIO(contents)).convert('RGB')
                
                # Generate multiple analyses with different prompts
                print(f"[IMAGE {idx}] Analyzing with vision model...")
                
                # 1. General description
                inputs = processor(image, return_tensors="pt").to(device, torch.float16 if device == "cuda" else torch.float32)
                generated_ids = model.generate(**inputs, max_new_tokens=100)
                general_desc = processor.batch_decode(generated_ids, skip_special_tokens=True)[0].strip()
                
                # 2. Medical-specific questions
                questions = [
                    "What type of medical scan or image is this?",
                    "What body part or organ is shown?",
                    "Describe any visible abnormalities or findings",
                    "What is the overall impression?"
                ]
                
                answers = {}
                for question in questions:
                    prompt = f"Question: {question} Answer:"
                    inputs = processor(image, prompt, return_tensors="pt").to(device, torch.float16 if device == "cuda" else torch.float32)
                    generated_ids = model.generate(**inputs, max_new_tokens=50)
                    answer = processor.batch_decode(generated_ids, skip_special_tokens=True)[0].strip()
                    answers[question] = answer
                
                # Construct structured analysis
                analysis_json = {
                    "image_type": answers.get(questions[0], "Medical Image"),
                    "body_part": answers.get(questions[1], "Unknown"),
                    "view": "Standard view",
                    "findings": {
                        "normal": [],
                        "abnormal": [answers.get(questions[2], general_desc)]
                    },
                    "measurements": {},
                    "impression": answers.get(questions[3], general_desc),
                    "severity": "unknown",
                    "recommendations": ["Consult with radiologist for detailed analysis"],
                    "confidence": 0.75,
                    "general_description": general_desc
                }
                
                print(f"[IMAGE {idx}] Analysis complete: {analysis_json.get('image_type', 'Unknown')}")
                
                # Save image file
                upload_dir = "uploads/images"
                os.makedirs(upload_dir, exist_ok=True)
                
                file_path = os.path.join(upload_dir, f"{patient_id}_{int(datetime.now().timestamp())}_{file.filename}")
                with open(file_path, 'wb') as f:
                    f.write(contents)
                
                # Store in study_files table
                cursor.execute("""
                    INSERT INTO study_files (study_id, patient_id, file_path, file_type, analysis_result, uploaded_at)
                    VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                """, (study_id, patient_id, file_path, file.content_type, json.dumps(analysis_json)))
                
                file_id = cursor.lastrowid
                
                # Store findings in study_findings table
                finding_text = f"{analysis_json.get('image_type', 'Medical Image')}: {analysis_json.get('impression', 'See detailed analysis')}"
                severity = analysis_json.get('severity', 'unknown')
                confidence = analysis_json.get('confidence', 0.8)
                
                cursor.execute("""
                    INSERT INTO study_findings (study_id, patient_id, finding_type, finding_text, severity, confidence_score, source_file, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                """, (study_id, patient_id, 'radiology', finding_text, severity, confidence, file.filename))
                
                conn.commit()
                
                print(f"[IMAGE {idx}] ✅ Stored in database (file_id: {file_id})")
                
                results.append({
                    "filename": file.filename,
                    "success": True,
                    "file_id": file_id,
                    "analysis": analysis_json,
                    "patient_id": patient_id,
                    "patient_name": patient_name
                })
                
            except Exception as e:
                print(f"[IMAGE {idx}] ❌ Error: {str(e)}")
                import traceback
                traceback.print_exc()
                results.append({
                    "filename": file.filename,
                    "success": False,
                    "error": str(e)
                })
        
        successful = sum(1 for r in results if r.get('success'))
        
        print(f"\n{'='*60}")
        print(f"[IMAGE PROCESSING] Complete: {successful}/{len(files)} successful")
        print(f"{'='*60}\n")
        
        return {
            "total": len(files),
            "successful": successful,
            "failed": len(files) - successful,
            "patient_id": patient_id,
            "patient_name": patient_name,
            "results": results
        }
    
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


# ═══════════════════════════════════════════════════════════════
# GROUP MANAGEMENT ENDPOINTS
# ═══════════════════════════════════════════════════════════════

@router.post("/{study_id}/groups/create")
async def create_group(study_id: int, group: GroupCreate):
    """Create a group within a study"""
    try:
        db = get_study_db()
        
        # Verify study exists
        study = db.get_study(study_id)
        if not study:
            raise HTTPException(status_code=404, detail="Study not found")
        
        group_id = db.create_group(
            study_id=study_id,
            group_name=group.group_name,
            description=group.description,
            color=group.color
        )
        
        return {
            "success": True,
            "group_id": group_id,
            "group_name": group.group_name,
            "message": "Group created successfully"
        }
    
    except HTTPException:
        raise
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to create group: {str(e)}")


@router.get("/{study_id}/groups")
async def get_study_groups(study_id: int):
    """Get all groups for a study"""
    try:
        db = get_study_db()
        groups = db.get_study_groups(study_id)
        return groups
    
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to retrieve groups: {str(e)}")


@router.post("/{study_id}/groups/{group_id}/add-patients")
async def add_patients_to_group(study_id: int, group_id: int, data: AddPatientsToGroup):
    """Add patients to a group"""
    try:
        db = get_study_db()
        
        count = db.add_patients_to_group(group_id, data.patient_ids)
        
        return {
            "success": True,
            "added_count": count,
            "message": f"Added {count} patients to group"
        }
    
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to add patients to group: {str(e)}")


@router.delete("/{study_id}/groups/{group_id}/patients/{patient_id}")
async def remove_patient_from_group(study_id: int, group_id: int, patient_id: int):
    """Remove patient from group"""
    try:
        db = get_study_db()
        success = db.remove_patient_from_group(patient_id, group_id)
        
        return {
            "success": success,
            "message": "Patient removed from group" if success else "Failed to remove patient"
        }
    
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to remove patient from group: {str(e)}")


# ═══════════════════════════════════════════════════════════════
# PATIENT MANAGEMENT ENDPOINTS
# ═══════════════════════════════════════════════════════════════

@router.get("/{study_id}/patients/debug")
async def debug_study_patients(study_id: int):
    """Debug endpoint to check patient data"""
    try:
        db = get_study_db()
        conn = db.get_connection()
        cursor = conn.cursor()
        
        # Check study_patients table
        cursor.execute("SELECT COUNT(*) FROM study_patients WHERE study_id = ?", (study_id,))
        sp_count = cursor.fetchone()[0]
        
        # Check patients table
        cursor.execute("SELECT COUNT(*) FROM patients")
        p_count = cursor.fetchone()[0]
        
        # Check join result
        cursor.execute("""
            SELECT p.patient_id, p.name, sp.study_id
            FROM patients p
            INNER JOIN study_patients sp ON p.patient_id = sp.patient_id
            WHERE sp.study_id = ?
        """, (study_id,))
        joined = cursor.fetchall()
        
        return {
            "study_id": study_id,
            "study_patients_count": sp_count,
            "total_patients_count": p_count,
            "joined_count": len(joined),
            "joined_sample": [{"patient_id": r[0], "name": r[1], "study_id": r[2]} for r in joined[:3]]
        }
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        return {"error": str(e)}

@router.get("/{study_id}/patients")
async def get_study_patients(study_id: int, group_id: Optional[int] = None):
    """Get patients in a study, optionally filtered by group"""
    try:
        print(f"\n{'='*60}")
        print(f"[DEBUG] GET /api/studies/{study_id}/patients")
        print(f"{'='*60}")
        
        # Step 1: Get DB
        print("[STEP 1] Getting database...")
        db = get_study_db()
        print(f"[STEP 1] DB type: {type(db).__name__}")
        
        # Get patients (works with both SQLite and Supabase)
        print("\n[STEP 2] Calling get_study_patients()...")
        patients_df = db.get_study_patients(study_id, group_id)
        print(f"[STEP 2] DataFrame shape: {patients_df.shape}")
        
        if patients_df.empty:
            print("[STEP 4] EMPTY - returning []")
            return []
        
        print(f"[STEP 4] Columns: {list(patients_df.columns)}")
        
        # Step 5: Clean data
        print("\n[STEP 5] Cleaning data...")
        # Replace infinity values
        patients_df = patients_df.replace([np.inf, -np.inf], None)
        # Replace NaN with None
        patients_df = patients_df.where(pd.notna(patients_df), None)
        
        # Convert to dict first, then clean each record
        print("\n[STEP 6] Converting to dict...")
        result = patients_df.to_dict('records')
        
        # Clean each record to ensure JSON compliance
        print("[STEP 6] Cleaning individual records...")
        for record in result:
            for key, value in list(record.items()):
                # Check for NaN or Infinity
                if isinstance(value, float):
                    if np.isnan(value) or np.isinf(value):
                        record[key] = None
                    # Convert float integers to int (e.g., 3.0 -> 3)
                    elif value.is_integer():
                        record[key] = int(value)
        print(f"[STEP 6] Converted {len(result)} patients")
        
        if len(result) > 0:
            print(f"[STEP 6] Sample: {result[0]}")
        
        print(f"\n{'='*60}")
        print(f"[SUCCESS] Returning {len(result)} patients")
        print(f"{'='*60}\n")
        
        return result
    
    except Exception as e:
        print(f"\n{'='*60}")
        print(f"[ERROR] {type(e).__name__}: {str(e)}")
        print(f"{'='*60}\n")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Error: {str(e)}")


@router.post("/{study_id}/patients/add")
async def add_patient_to_study_by_code(study_id: int, request: AddPatientRequest):
    """Add existing patient to study by patient code (e.g., P026)"""
    try:
        print(f"\n{'='*70}")
        print(f"👥 [ADD-PATIENT] Adding patient to study {study_id}")
        print(f"🔖 [ADD-PATIENT] Patient code: {request.patient_code}")
        print(f"👥 [ADD-PATIENT] Group ID: {request.group_id}")
        print(f"{'='*70}\n")
        
        db = get_study_db()
        
        # Look up patient by code
        print(f"🔍 [ADD-PATIENT] Looking up patient by code...")
        patient = db.get_patient_by_code(request.patient_code) if hasattr(db, 'get_patient_by_code') else None
        
        if not patient:
            print(f"❌ [ADD-PATIENT] Patient with code '{request.patient_code}' not found")
            raise HTTPException(status_code=404, detail=f"Patient with code '{request.patient_code}' not found")
        
        patient_id = patient.get('patient_id') if isinstance(patient, dict) else patient[0]
        patient_name = patient.get('name') if isinstance(patient, dict) else patient[1]
        print(f"✅ [ADD-PATIENT] Found patient: {patient_name} (ID: {patient_id})")
        
        # Check if already in study
        existing = db.client.table("study_patients")\
            .select("*")\
            .eq("study_id", study_id)\
            .eq("patient_id", patient_id)\
            .execute()
        
        if existing.data:
            print(f"⚠️ [ADD-PATIENT] Patient already in study")
            return {
                "success": False,
                "patient_id": patient_id,
                "message": "Patient is already in this study"
            }
        
        # Add to study
        print(f"👥 [ADD-PATIENT] Adding patient {patient_id} to study {study_id}...")
        success = db.add_patient_to_study(study_id, patient_id, request.group_id)
        print(f"✅ [ADD-PATIENT] Result: {success}")
        
        return {
            "success": success,
            "patient_id": patient_id,
            "patient_name": patient_name,
            "message": "Patient added to study successfully" if success else "Failed to add patient"
        }
    
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ [ADD-PATIENT] Error: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to add patient to study: {str(e)}")


@router.post("/{study_id}/patients/{patient_id}/add")
async def add_patient_to_study(study_id: int, patient_id: int, group_id: Optional[int] = None):
    """Add existing patient to study by patient ID"""
    try:
        print(f"\n{'='*70}")
        print(f"👥 [ADD-PATIENT] Adding patient {patient_id} to study {study_id}")
        print(f"👥 [ADD-PATIENT] Group ID: {group_id}")
        print(f"{'='*70}\n")
        
        db = get_study_db()
        success = db.add_patient_to_study(study_id, patient_id, group_id)
        
        print(f"✅ [ADD-PATIENT] Result: {success}")
        
        return {
            "success": success,
            "message": "Patient added to study" if success else "Patient already in study"
        }
    
    except Exception as e:
        print(f"❌ [ADD-PATIENT] Error: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to add patient to study: {str(e)}")


@router.delete("/{study_id}/patients/{patient_id}")
async def remove_patient_from_study(study_id: int, patient_id: int):
    """Remove patient from study"""
    try:
        db = get_study_db()
        success = db.remove_patient_from_study(study_id, patient_id)
        
        return {
            "success": success,
            "message": "Patient removed from study" if success else "Patient not found in study"
        }
    
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to remove patient from study: {str(e)}")


# ═══════════════════════════════════════════════════════════════
# PARAMETER SELECTION ENDPOINTS
# ═══════════════════════════════════════════════════════════════

@router.get("/{study_id}/available-parameters")
async def get_available_parameters(study_id: int):
    """Get all available parameters from study patients"""
    try:
        db = get_study_db()
        parameters = db.get_available_parameters(study_id)
        
        # Ensure we always return an array
        if parameters is None:
            return []
        if not isinstance(parameters, list):
            return []
        
        return parameters
    
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        # Return empty array instead of raising error to prevent frontend crash
        return []


@router.post("/{study_id}/select-parameters")
async def select_parameters(study_id: int, data: SelectParameters):
    """Select parameters for analysis"""
    try:
        db = get_study_db()
        count = db.select_parameters(study_id, data.parameters)
        
        return {
            "success": True,
            "selected_count": count,
            "message": f"Selected {count} parameters for analysis"
        }
    
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to select parameters: {str(e)}")


@router.get("/{study_id}/selected-parameters")
async def get_selected_parameters(study_id: int):
    """Get selected parameters for a study"""
    try:
        db = get_study_db()
        parameters = db.get_selected_parameters(study_id)
        
        # Ensure we always return an array
        if parameters is None:
            return []
        if not isinstance(parameters, list):
            return []
        
        return parameters
    
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        # Return empty array instead of raising error
        return []


# ═══════════════════════════════════════════════════════════════
# ANALYTICS ENDPOINTS
# ═══════════════════════════════════════════════════════════════

@router.post("/{study_id}/analytics/correlation")
async def run_correlation_analysis(study_id: int, request: AnalyticsRequest):
    """Run correlation analysis"""
    try:
        db = get_study_db()
        analytics = get_analytics()
        
        # Run analysis
        results = analytics.calculate_correlations(
            study_id=study_id,
            parameters=request.parameters,
            method=request.method
        )
        
        # Generate heatmap
        if 'correlation_matrix' in results:
            heatmap = analytics.create_correlation_heatmap(results['correlation_matrix'])
            results['heatmap_image'] = heatmap
        
        # Save to cache (try but don't fail if cache fails)
        try:
            db.save_analytics(study_id, 'correlation', request.parameters, results)
        except Exception as cache_err:
            import logging
            logging.getLogger(__name__).warning(f"Failed to cache analytics: {cache_err}")
        
        return results
    
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to run correlation analysis: {str(e)}")


@router.post("/{study_id}/analytics/group-comparison")
async def run_group_comparison(study_id: int, request: GroupComparisonRequest):
    """Run group comparison analysis"""
    try:
        db = get_study_db()
        analytics = get_analytics()
        
        # Run analysis
        results = analytics.compare_groups(
            study_id=study_id,
            group_ids=request.group_ids,
            parameters=request.parameters,
            test_type=request.test_type
        )
        
        # Save to cache
        db.save_analytics(study_id, 'group_comparison', request.parameters, results)
        
        return results
    
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to run group comparison: {str(e)}")


@router.post("/{study_id}/analytics/trends")
async def run_trend_analysis(study_id: int, request: AnalyticsRequest):
    """Run trend analysis"""
    try:
        db = get_study_db()
        analytics = get_analytics()
        
        # Run analysis
        results = analytics.analyze_trends(study_id, request.parameters)
        
        # Save to cache
        db.save_analytics(study_id, 'trends', request.parameters, results)
        
        return results
    
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to run trend analysis: {str(e)}")


@router.get("/{study_id}/analytics/outliers/{parameter}")
async def detect_outliers(study_id: int, parameter: str, method: str = 'iqr'):
    """Detect outliers for a parameter"""
    try:
        analytics = get_analytics()
        results = analytics.detect_outliers(study_id, parameter, method)
        return results
    
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to detect outliers: {str(e)}")


@router.post("/{study_id}/analytics/full")
async def run_full_analysis_endpoint(study_id: int, request: AnalyticsRequest):
    """Run complete analysis pipeline"""
    try:
        db = get_study_db()
        
        # Get group IDs
        groups = db.get_study_groups(study_id)
        group_ids = [g['group_id'] for g in groups] if groups else None
        
        # Run full analysis
        results = run_full_analysis(
            study_id=study_id,
            db_connection=db,
            parameters=request.parameters,
            group_ids=group_ids,
            gemini_api_key=GEMINI_API_KEY
        )
        
        return results
    
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to run full analysis: {str(e)}")


# ═══════════════════════════════════════════════════════════════
# FINDINGS ENDPOINTS
# ═══════════════════════════════════════════════════════════════

@router.get("/{study_id}/findings")
async def get_study_findings(study_id: int):
    """Get AI-generated findings for a study"""
    try:
        print(f"\n{'='*70}")
        print(f"🔍 [FINDINGS] Getting findings for study {study_id}")
        print(f"{'='*70}\n")
        
        db = get_study_db()
        analytics = get_analytics()
        
        # Get cached analytics
        print(f"📊 [FINDINGS] Fetching cached analytics...")
        cached_analytics = db.get_analytics(study_id)
        print(f"📊 [FINDINGS] Found {len(cached_analytics)} analytics results")
        
        if not cached_analytics:
            print(f"⚠️ [FINDINGS] No analytics available")
            return {
                "message": "No analytics available. Please run analysis first.",
                "findings": []
            }
        
        # Debug: Print first analytics result structure
        if cached_analytics:
            print(f"🔍 [FINDINGS] Sample analytics keys: {list(cached_analytics[0].keys())}")
        
        # Combine all analytics results
        combined_results = {}
        for i, analytics_result in enumerate(cached_analytics):
            # Handle both 'analytics_type' and 'analysis_type' (schema uses analysis_type)
            analysis_type = analytics_result.get('analytics_type') or analytics_result.get('analysis_type', 'unknown')
            print(f"📊 [FINDINGS] Analytics {i+1}: type={analysis_type}")
            
            # Parse results if it's a JSON string
            results = analytics_result.get('results', {})
            if isinstance(results, str):
                try:
                    results = json.loads(results)
                except:
                    pass
            
            combined_results[analysis_type] = results
        
        # Generate insights
        print(f"🤖 [FINDINGS] Generating AI insights...")
        insights = analytics.generate_insights(study_id, combined_results)
        print(f"✅ [FINDINGS] Insights generated: {len(insights)} characters")
        
        # Save finding
        print(f"💾 [FINDINGS] Saving finding to database...")
        db.save_finding(
            study_id=study_id,
            finding_type='ai_generated',
            title='AI-Generated Study Insights',
            content=insights
        )
        
        # Get all findings
        print(f"📋 [FINDINGS] Fetching all findings...")
        findings = db.get_study_findings(study_id)
        print(f"📋 [FINDINGS] Total findings: {len(findings)}")
        
        print(f"\n{'='*70}")
        print(f"✅ [FINDINGS] Success!")
        print(f"{'='*70}\n")
        
        return {
            "findings": findings,
            "latest_insight": insights
        }
    
    except Exception as e:
        print(f"\n{'='*70}")
        print(f"❌ [FINDINGS] ERROR: {str(e)}")
        print(f"{'='*70}")
        import traceback
        traceback.print_exc()
        print(f"{'='*70}\n")
        raise HTTPException(status_code=500, detail=f"Failed to retrieve findings: {str(e)}")


@router.post("/{study_id}/analytics/advanced-viz")
async def run_advanced_visualization(study_id: int, request: AnalyticsRequest):
    """Generate advanced visualizations"""
    try:
        db = get_study_db()
        analytics = get_analytics()
        
        # Validate study exists
        study = db.get_study(study_id)
        if not study:
            raise HTTPException(status_code=404, detail="Study not found")
        
        # Get visualization type and parameters from request
        viz_type = request.viz_type
        parameters = request.parameters
        group_ids = request.group_ids
        
        print(f"\n[ADVANCED VIZ] Study: {study_id}, Type: {viz_type}, Params: {parameters}")
        
        # Generate visualization
        result = analytics.create_advanced_visualization(
            study_id=study_id,
            viz_type=viz_type,
            parameters=parameters,
            group_ids=group_ids
        )
        
        print(f"[ADVANCED VIZ] Result: {result.get('description', 'No description')}")
        
        return result
    
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to generate advanced visualization: {str(e)}")


@router.get("/{study_id}/files")
async def get_study_files(study_id: int):
    """Get all files uploaded to a study"""
    try:
        db = get_study_db()
        files = db.get_study_files(study_id)
        return files
    
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to retrieve files: {str(e)}")


# ═══════════════════════════════════════════════════════════════
# STATISTICS ENDPOINT
# ═══════════════════════════════════════════════════════════════

@router.get("/{study_id}/stats")
async def get_study_stats(study_id: int):
    """Get study statistics"""
    try:
        db = get_study_db()
        
        study = db.get_study(study_id)
        if not study:
            raise HTTPException(status_code=404, detail="Study not found")
        
        # Get patients
        patients_df = db.get_study_patients(study_id)
        
        # Get groups
        groups = db.get_study_groups(study_id)
        
        # Get parameters
        parameters = db.get_available_parameters(study_id)
        
        # Get files
        files = db.get_study_files(study_id)
        
        return {
            "study_id": study_id,
            "study_name": study['study_name'],
            "patient_count": len(patients_df),
            "group_count": len(groups),
            "parameter_count": len(parameters),
            "file_count": len(files),
            "processed_files": sum(1 for f in files if f.get('processed')),
            "created_at": study['created_at'],
            "status": study['status']
        }
    
    except HTTPException:
        raise
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to retrieve study statistics: {str(e)}")


# ═══════════════════════════════════════════════════════════════
# EXPORT ENDPOINTS
# ═══════════════════════════════════════════════════════════════

@router.get("/{study_id}/export/preview")
async def preview_export_data(study_id: int):
    """Preview export data before downloading"""
    try:
        print(f"👁️ [EXPORT] Previewing export data for study {study_id}...")
        db = get_study_db()

        study = db.get_study(study_id)
        if not study:
            raise HTTPException(status_code=404, detail="Study not found")

        # Get all data
        patients_df = db.get_study_patients(study_id)
        groups = db.get_study_groups(study_id)
        available_params = db.get_available_parameters(study_id)
        files = db.get_study_files(study_id)

        # Convert to preview format (first 10 rows of each)
        preview = {
            "study": study,
            "patients": {
                "total": len(patients_df),
                "preview": patients_df.head(10).to_dict('records') if not patients_df.empty else [],
                "columns": list(patients_df.columns) if not patients_df.empty else []
            },
            "groups": {
                "total": len(groups),
                "preview": groups[:10] if groups else [],
            },
            "parameters": {
                "total": len(available_params),
                "preview": available_params[:10] if available_params else [],
            },
            "files": {
                "total": len(files),
                "preview": files[:10] if files else [],
            }
        }

        print(f"✅ [EXPORT] Preview generated: {len(patients_df)} patients, {len(groups)} groups")
        return preview
    except HTTPException:
        raise
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to preview export data: {str(e)}")


@router.get("/{study_id}/export/json")
async def export_study_json(study_id: int):
    """Export study data as structured JSON"""
    try:
        db = get_study_db()

        study = db.get_study(study_id)
        if not study:
            raise HTTPException(status_code=404, detail="Study not found")

        patients = db.get_study_patients(study_id).to_dict('records')
        groups = db.get_study_groups(study_id)
        available_params = db.get_available_parameters(study_id)
        selected_params = db.get_selected_parameters(study_id)
        files = db.get_study_files(study_id)
        analytics_cache = db.get_analytics(study_id) or []

        data = {
            "study": study,
            "patients": patients,
            "groups": groups,
            "available_parameters": available_params,
            "selected_parameters": selected_params,
            "files": files,
            "analytics": analytics_cache,
        }

        return JSONResponse(content=data)
    except HTTPException:
        raise
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to export study data: {str(e)}")


@router.get("/{study_id}/export/excel")
async def export_study_excel(study_id: int):
    """Export study data as an Excel workbook with multiple sheets"""
    try:
        print(f"📊 [EXPORT] Exporting study {study_id} to Excel...")
        db = get_study_db()

        study = db.get_study(study_id)
        if not study:
            raise HTTPException(status_code=404, detail="Study not found")

        # Collect dataframes
        patients_df = db.get_study_patients(study_id)
        groups = db.get_study_groups(study_id)
        available_params = db.get_available_parameters(study_id)
        selected_params = db.get_selected_parameters(study_id)
        files = db.get_study_files(study_id)

        # Convert lists/dicts to DataFrames safely
        groups_df = pd.DataFrame(groups) if groups else pd.DataFrame()
        avail_df = pd.DataFrame(available_params) if available_params else pd.DataFrame()
        selected_df = pd.DataFrame(selected_params) if selected_params else pd.DataFrame()
        files_df = pd.DataFrame(files) if files else pd.DataFrame()

        # Write to in-memory BytesIO
        output = io.BytesIO()
        with pd.ExcelWriter(output, engine='openpyxl') as writer:
            meta_df = pd.DataFrame([study])
            meta_df.to_excel(writer, index=False, sheet_name='Study')
            (patients_df if not patients_df.empty else pd.DataFrame()).to_excel(writer, index=False, sheet_name='Patients')
            (groups_df if not groups_df.empty else pd.DataFrame()).to_excel(writer, index=False, sheet_name='Groups')
            (avail_df if not avail_df.empty else pd.DataFrame()).to_excel(writer, index=False, sheet_name='AvailableParameters')
            (selected_df if not selected_df.empty else pd.DataFrame()).to_excel(writer, index=False, sheet_name='SelectedParameters')
            (files_df if not files_df.empty else pd.DataFrame()).to_excel(writer, index=False, sheet_name='Files')
        
        output.seek(0)
        filename = f"study_{study_id}_export.xlsx"
        
        print(f"✅ [EXPORT] Excel file generated: {filename}")
        
        return StreamingResponse(
            output,
            media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            headers={'Content-Disposition': f'attachment; filename="{filename}"'}
        )
    except HTTPException:
        raise
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to export study data to Excel: {str(e)}")


@router.get("/{study_id}/export/csv")
async def export_study_csv(study_id: int):
    """Export study patients as CSV"""
    try:
        print(f" [EXPORT] Exporting study {study_id} to CSV...")
        db = get_study_db()

        patients_df = db.get_study_patients(study_id)
        if patients_df.empty:
            raise HTTPException(status_code=404, detail="No patients found")

        output = io.StringIO()
        patients_df.to_csv(output, index=False)
        output.seek(0)
        
        filename = f"study_{study_id}_patients.csv"
        print(f" [EXPORT] CSV file generated: {filename}")

        return StreamingResponse(
            iter([output.getvalue()]),
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename={filename}"}
        )
    except HTTPException:
        raise
    except Exception as e:
        print(f"[API ERROR] {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to export study patients to CSV: {str(e)}")

if __name__ == "__main__":
    print("✅ Study API Routes loaded!")
