"""
REST API Routes for Node.js Frontend Integration
Provides endpoints for patient management, document processing, and data export
"""

from fastapi import APIRouter, File, UploadFile, HTTPException, BackgroundTasks, Form
from fastapi.responses import StreamingResponse, FileResponse
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
import tempfile
import os
import json
import pandas as pd
import numpy as np
from datetime import datetime
import io

from src.medical_document_processor import MedicalProcessingPipeline
from src.config import GEMINI_API_KEY, USE_SUPABASE, SQLITE_DB_PATH
from src.database_factory import get_database

# Initialize router
router = APIRouter(prefix="/api", tags=["medical"])

# Initialize pipeline (singleton)
pipeline = None

def get_pipeline():
    global pipeline
    if pipeline is None:
        if USE_SUPABASE:
            # Use Supabase database
            pipeline = MedicalProcessingPipeline(GEMINI_API_KEY, db_path=None, use_supabase=True)
        else:
            # Use SQLite database
            pipeline = MedicalProcessingPipeline(GEMINI_API_KEY, db_path=SQLITE_DB_PATH)
    return pipeline

def sanitize_dataframe_for_json(df: pd.DataFrame) -> pd.DataFrame:
    """Replace NaN, Inf, and -Inf values with None for JSON serialization"""
    df = df.copy()
    # Replace NaN, Inf, -Inf with None
    df = df.replace([np.nan, np.inf, -np.inf], None)
    return df


def sanitize_value_for_json(value):
    """Recursively sanitize a value for JSON serialization"""
    if isinstance(value, dict):
        return {k: sanitize_value_for_json(v) for k, v in value.items()}
    elif isinstance(value, list):
        return [sanitize_value_for_json(v) for v in value]
    elif isinstance(value, float):
        if np.isnan(value) or np.isinf(value):
            return None
        return value
    elif pd.isna(value):
        return None
    return value


# Pydantic Models
class SystemStats(BaseModel):
    totalPatients: int
    totalTests: int
    avgAge: float
    processed: int
    uniqueParameters: int


class PatientInfo(BaseModel):
    id: str
    name: str
    age: int
    gender: str
    tests: int
    lastTest: str
    parameters: int


class ProcessingStatus(BaseModel):
    file_id: str
    status: str
    progress: int
    extractedParams: List[Dict[str, Any]]


# ============================================
# SYSTEM & STATS ENDPOINTS
# ============================================

@router.get("/stats", response_model=SystemStats)
async def get_system_stats():
    """Get system statistics"""
    pipe = get_pipeline()
    patients = pipe.db.get_all_patients()
    tests = pipe.db.get_all_tests()
    
    # Get unique parameters count (works with both SQLite and Supabase)
    try:
        unique_params = pipe.db.get_unique_parameter_count()
    except AttributeError:
        # Fallback for SQLite
        conn = pipe.db.get_connection()
        unique_params = conn.execute("""
            SELECT COUNT(DISTINCT normalized_name) FROM test_parameters
        """).fetchone()[0]
    
    avg_age = patients['age'].mean() if not patients.empty else 0
    
    return SystemStats(
        totalPatients=len(patients),
        totalTests=len(tests),
        avgAge=round(avg_age, 1),
        processed=98,  # Success rate placeholder
        uniqueParameters=unique_params or 0
    )


@router.get("/parameters/available")
async def get_available_parameters():
    """Get list of all available parameters across all tests"""
    pipe = get_pipeline()
    
    # Try Supabase method first, fallback to SQLite
    try:
        params_list = pipe.db.get_available_parameters_list()
        return [
            {
                "name": p.get('normalized_name'),
                "display_name": p.get('parameter_name'),
                "unit": p.get('unit'),
                "category": p.get('category', 'General')
            }
            for p in params_list
            if p.get('normalized_name')
        ]
    except AttributeError:
        # Fallback for SQLite
        conn = pipe.db.get_connection()
        params = conn.execute("""
            SELECT DISTINCT normalized_name, parameter_name, unit, category
            FROM test_parameters
            WHERE normalized_name IS NOT NULL AND normalized_name != ''
            ORDER BY parameter_name
        """).fetchall()
        
        return [
            {
                "name": p[0],
                "display_name": p[1],
            "unit": p[2],
            "category": p[3]
        }
        for p in params
    ]


# ============================================
# PATIENT ENDPOINTS
# ============================================

@router.get("/patients", response_model=List[PatientInfo])
async def get_all_patients():
    """Get all patients with their test counts"""
    try:
        pipe = get_pipeline()
        patients = pipe.db.get_all_patients()
        
        if patients.empty:
            return []
        
        result = []
        for _, patient in patients.iterrows():
            try:
                patient_id = patient['patient_id']
                tests = pipe.db.get_patient_tests(patient_id)
                
                # Get parameter count for this patient
                try:
                    # Try getting parameters and counting unique
                    params = pipe.db.get_patient_parameters(patient_id)
                    param_count = params['normalized_name'].nunique() if not params.empty else 0
                except:
                    # Fallback for SQLite
                    conn = pipe.db.get_connection()
                    param_count = conn.execute("""
                        SELECT COUNT(DISTINCT tp.normalized_name)
                        FROM test_parameters tp
                        JOIN blood_tests bt ON bt.test_id = tp.test_id
                        WHERE bt.patient_id = ?
                    """, (patient_id,)).fetchone()[0]
                
                last_test = tests['test_date'].max() if not tests.empty else "N/A"
                
                # Handle NaN values in age
                age_value = patient['age']
                if pd.isna(age_value) or age_value is None:
                    age_value = 0
                else:
                    age_value = int(float(age_value))
                
                result.append(PatientInfo(
                    id=f"P{patient_id:03d}",
                    name=str(patient['name']) if patient['name'] else "Unknown",
                    age=age_value,
                    gender=str(patient['gender']) if patient['gender'] else "Unknown",
                    tests=len(tests),
                    lastTest=str(last_test) if not pd.isna(last_test) else "N/A",
                    parameters=int(param_count) if param_count else 0
                ))
            except Exception as e:
                print(f"Error processing patient {patient_id}: {e}")
                continue
        
        return result
    except Exception as e:
        print(f"Error in get_all_patients: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to fetch patients: {str(e)}")


@router.get("/patients/{patient_id}")
async def get_patient_details(patient_id: str):
    """Get detailed information for a specific patient"""
    try:
        pid = int(patient_id[1:]) if patient_id.upper().startswith('P') else int(patient_id)
    except ValueError:
        raise HTTPException(status_code=422, detail="Invalid patient ID")

    pipe = get_pipeline()
    
    patient = pipe.db.get_patient(pid)
    
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    
    tests = pipe.db.get_patient_tests(pid)
    
    # Try to get parameters
    try:
        params_long = pipe.db.get_patient_parameters_long(pid)
    except AttributeError:
        params_long = pipe.db.get_patient_parameters(pid)
    
    # Handle patient data (dict from Supabase or tuple from SQLite)
    if isinstance(patient, dict):
        patient_data = {
            "patient_id": patient.get('patient_id'),
            "name": patient.get('name'),
            "age": patient.get('age'),
            "gender": patient.get('gender'),
            "contact": patient.get('contact'),
            "created_at": patient.get('created_at'),
        }
    else:
        patient_data = {
            "patient_id": patient[0],
            "name": patient[1],
            "age": patient[2],
            "gender": patient[3],
            "contact": patient[4],
            "created_at": patient[5],
        }
    
    # Sanitize DataFrames before conversion
    if not tests.empty:
        tests = sanitize_dataframe_for_json(tests)
    
    if not params_long.empty:
        params_long = sanitize_dataframe_for_json(params_long)
    
    patient_data["tests"] = tests.to_dict('records') if not tests.empty else []
    patient_data["parameters"] = params_long.to_dict('records') if not params_long.empty else []
    
    return patient_data


@router.get("/patients/{patient_id}/tests")
async def get_patient_tests(patient_id: str):
    """Get all tests for a patient"""
    try:
        pid = int(patient_id[1:]) if patient_id.upper().startswith('P') else int(patient_id)
    except ValueError:
        raise HTTPException(status_code=422, detail="Invalid patient ID")

    pipe = get_pipeline()
    tests = pipe.db.get_patient_tests(pid)
    
    if tests.empty:
        return []
    
    # Sanitize NaN/Inf values
    tests = sanitize_dataframe_for_json(tests)
    
    return tests.to_dict('records')


@router.get("/patients/{patient_id}/parameters")
async def get_patient_parameters(patient_id: str):
    """Get all parameters for a patient (long format)"""
    try:
        pid = int(patient_id[1:]) if patient_id.upper().startswith('P') else int(patient_id)
    except ValueError:
        raise HTTPException(status_code=422, detail="Invalid patient ID")

    pipe = get_pipeline()
    params = pipe.db.get_patient_parameters_long(pid)
    
    if params.empty:
        return []
    
    # Sanitize NaN/Inf values before JSON serialization
    params = sanitize_dataframe_for_json(params)
    return params.to_dict('records')


@router.get("/patients/{patient_id}/chart-data")
async def get_patient_chart_data(patient_id: str):
    """Get formatted data for charts"""
    try:
        pid = int(patient_id[1:]) if patient_id.upper().startswith('P') else int(patient_id)
    except ValueError:
        raise HTTPException(status_code=422, detail="Invalid patient ID")

    pipe = get_pipeline()
    params_long = pipe.db.get_patient_parameters_long(pid)
    
    if params_long.empty:
        return {"data": [], "parameters": []}
    
    # Pivot to wide format for time series
    pivot = params_long.pivot_table(
        index='test_date',
        columns='normalized_name',
        values='value',
        aggfunc='last'
    ).reset_index()
    
    # Rename test_date to date for frontend compatibility
    if 'test_date' in pivot.columns:
        pivot = pivot.rename(columns={'test_date': 'date'})
    
    # Sanitize NaN/Inf values before JSON serialization
    pivot = sanitize_dataframe_for_json(pivot)
    
    # Convert to list of dicts and ensure date is string
    chart_data = pivot.to_dict('records')
    for item in chart_data:
        if 'date' in item:
            item['date'] = str(item['date'])
    
    # Get unique parameters
    parameters = params_long['normalized_name'].unique().tolist()
    
    return {
        "data": chart_data,
        "parameters": parameters
    }


# ============================================
# DOCUMENT PROCESSING ENDPOINTS
# ============================================

@router.post("/process-document")
async def process_document(
    file: UploadFile = File(...),
    patient_id: Optional[str] = Form(None)
):
    """Process a single medical document"""
    pipe = get_pipeline()
    
    # Convert patient_id to int if provided and not empty
    parsed_patient_id = None
    if patient_id and patient_id.strip():
        try:
            parsed_patient_id = int(patient_id)
        except ValueError:
            pass
    
    # Save uploaded file temporarily
    with tempfile.NamedTemporaryFile(delete=False, suffix=os.path.splitext(file.filename)[1]) as tmp_file:
        content = await file.read()
        tmp_file.write(content)
        tmp_path = tmp_file.name
    
    try:
        # Process document
        processed_patient_id = pipe.process_single_document(
            tmp_path, 
            show_dashboard=False,
            patient_id=parsed_patient_id
        )
        
        if not processed_patient_id:
            raise HTTPException(status_code=500, detail="Failed to process document")
        
        # Get extracted data (works with both SQLite and Supabase)
        patient = pipe.db.get_patient(processed_patient_id)
        
        tests = pipe.db.get_patient_tests(processed_patient_id)
        
        # Ensure sorted by date (ascending) so iloc[-1] is the latest
        if not tests.empty and 'test_date' in tests.columns:
            tests['test_date'] = pd.to_datetime(tests['test_date'])
            tests = tests.sort_values('test_date')
        
        # Get parameters (try long format first, fallback to regular)
        try:
            params = pipe.db.get_patient_parameters_long(processed_patient_id)
        except AttributeError:
            # Supabase doesn't have get_patient_parameters_long, use get_patient_parameters
            params = pipe.db.get_patient_parameters(processed_patient_id)
        
        latest_test = tests.iloc[-1] if not tests.empty else None
        
        # Clean parameters data for JSON serialization
        if not params.empty:
            import numpy as np
            # Replace NaN and Infinity with None
            params = params.replace([np.inf, -np.inf], None)
            params = params.where(pd.notna(params), None)
            
            # Convert float integers to actual integers
            for col in params.select_dtypes(include=['float64']).columns:
                # Check if column has only integer-like values
                if params[col].notna().any():
                    if all(params[col].dropna().apply(lambda x: x == int(x) if pd.notna(x) else True)):
                        params[col] = params[col].apply(lambda x: int(x) if pd.notna(x) else None)
            
            extracted_params = params.to_dict('records')
            # Deep sanitize to catch any remaining NaN/Inf values
            extracted_params = sanitize_value_for_json(extracted_params)
        else:
            extracted_params = []
        
        # Handle patient data (dict from Supabase or tuple from SQLite)
        if isinstance(patient, dict):
            # Supabase returns dict
            patient_name = patient.get('name', 'Unknown')
            patient_age = patient.get('age')
            patient_gender = patient.get('gender', 'Unknown')
        else:
            # SQLite returns tuple
            patient_name = patient[1] if patient[1] else "Unknown"
            patient_age = patient[2]
            patient_gender = patient[3] if patient[3] else "Unknown"
        
        # Sanitize patient age to handle NaN/Inf
        if pd.isna(patient_age) or np.isinf(patient_age):
            patient_age = None
        else:
            patient_age = int(patient_age)
        
        response_data = {
            "success": True,
            "patient_id": processed_patient_id,
            "patient_name": str(patient_name),
            "patient_age": patient_age,
            "patient_gender": str(patient_gender),
            "test_id": int(latest_test.name) if latest_test is not None else None,
            "test_date": str(latest_test['test_date']) if latest_test is not None else None,
            "extracted_parameters": extracted_params,
            "parameter_count": len(params) if not params.empty else 0
        }
        
        # Final sanitization pass on entire response
        return sanitize_value_for_json(response_data)
    
    finally:
        # Clean up temp file
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)


@router.post("/process-documents-batch")
async def process_documents_batch(files: List[UploadFile] = File(...)):
    """Process multiple documents in batch"""
    pipe = get_pipeline()
    results = []
    
    for file in files:
        # Save uploaded file temporarily
        with tempfile.NamedTemporaryFile(delete=False, suffix=os.path.splitext(file.filename)[1]) as tmp_file:
            content = await file.read()
            tmp_file.write(content)
            tmp_path = tmp_file.name
        
        try:
            patient_id = pipe.process_single_document(tmp_path, show_dashboard=False)
            
            if patient_id:
                params = pipe.db.get_patient_parameters_long(patient_id)
                results.append({
                    "filename": file.filename,
                    "success": True,
                    "patient_id": patient_id,
                    "parameter_count": len(params) if not params.empty else 0
                })
            else:
                results.append({
                    "filename": file.filename,
                    "success": False,
                    "error": "Processing failed"
                })
        
        except Exception as e:
            results.append({
                "filename": file.filename,
                "success": False,
                "error": str(e)
            })
        
        finally:
            if os.path.exists(tmp_path):
                os.unlink(tmp_path)
    
    return {"results": results, "total": len(files), "successful": sum(1 for r in results if r['success'])}


# ============================================
# EXPORT ENDPOINTS
# ============================================

@router.get("/export/excel")
async def export_excel():
    """Export all data to Excel"""
    pipe = get_pipeline()
    
    output = io.BytesIO()
    with pd.ExcelWriter(output, engine='openpyxl') as writer:
        pipe.db.get_all_patients().to_excel(writer, sheet_name='Patients', index=False)
        pipe.db.get_all_tests().to_excel(writer, sheet_name='Blood Tests', index=False)
        
        # Export dynamic parameters (SQLite only for now)
        try:
            if hasattr(pipe.db, 'get_connection'):
                conn = pipe.db.get_connection()
                long_df = pd.read_sql_query("""
                    SELECT bt.test_id, bt.patient_id, bt.test_date,
                           tp.parameter_name, tp.normalized_name, tp.value, tp.value_text, tp.unit,
                           tp.ref_min, tp.ref_max, tp.category
                    FROM test_parameters tp
                    JOIN blood_tests bt ON bt.test_id = tp.test_id
                    ORDER BY bt.patient_id, bt.test_date
                """, conn)
            else:
                # Supabase: Skip complex joins for now
                long_df = pd.DataFrame()
            
            if not long_df.empty:
                long_df.to_excel(writer, sheet_name='Parameters_Long', index=False)
                
                # Pivoted wide
                wide = long_df.pivot_table(
                    index=['test_id','patient_id','test_date'],
                    columns='normalized_name',
                    values='value',
                    aggfunc='last'
                ).reset_index()
                wide.columns.name = None
                wide.to_excel(writer, sheet_name='Parameters_Wide', index=False)
        except Exception:
            pass
    
    output.seek(0)
    
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename=medical_export_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx"}
    )


@router.get("/export/patient/{patient_id}/excel")
async def export_patient_excel(patient_id: str):
    """Export single patient data to Excel"""
    try:
        pid = int(patient_id[1:]) if patient_id.upper().startswith('P') else int(patient_id)
    except ValueError:
        raise HTTPException(status_code=422, detail="Invalid patient ID")

    pipe = get_pipeline()
    
    # Get patient data
    patient = pipe.db.get_patient(pid)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    
    # Handle dict or tuple
    if isinstance(patient, dict):
        patient_tuple = (
            patient.get('patient_id'),
            patient.get('name'),
            patient.get('age'),
            patient.get('gender'),
            patient.get('contact')
        )
    else:
        patient_tuple = patient
    
    output = io.BytesIO()
    with pd.ExcelWriter(output, engine='openpyxl') as writer:
        # Patient info
        patient_df = pd.DataFrame([{
            'Patient ID': patient_tuple[0],
            'Name': patient_tuple[1],
            'Age': patient_tuple[2],
            'Gender': patient_tuple[3],
            'Contact': patient_tuple[4]
        }])
        patient_df.to_excel(writer, sheet_name='Patient Info', index=False)
        
        # Tests
        tests = pipe.db.get_patient_tests(pid)
        if not tests.empty:
            tests.to_excel(writer, sheet_name='Tests', index=False)
        
        # Parameters
        params = pipe.db.get_patient_parameters_long(pid)
        if not params.empty:
            params.to_excel(writer, sheet_name='Parameters', index=False)
    
    output.seek(0)
    
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename=patient_{patient_id}_export.xlsx"}
    )


@router.get("/export/patient/{patient_id}/markdown")
async def export_patient_markdown(patient_id: str):
    """Export patient's latest document markdown"""
    try:
        pid = int(patient_id[1:]) if patient_id.upper().startswith('P') else int(patient_id)
    except ValueError:
        raise HTTPException(status_code=422, detail="Invalid patient ID")

    pipe = get_pipeline()
    
    # Try Supabase method first
    try:
        doc = pipe.db.get_latest_patient_document(pid)
        if not doc:
            raise HTTPException(status_code=404, detail="No markdown found for this patient")
        markdown_content = doc.get('markdown_content') or doc.get('processed_text')
        filename = (doc.get('file_name') or "report").rsplit('.', 1)[0] + ".md"
    except AttributeError:
        # Fallback for SQLite
        conn = pipe.db.get_connection()
        row = conn.execute(
            "SELECT processed_text, file_name FROM documents WHERE patient_id = ? ORDER BY uploaded_at DESC LIMIT 1",
            (pid,)
        ).fetchone()
        
        if not row or not row[0]:
            raise HTTPException(status_code=404, detail="No markdown found for this patient")
        
        markdown_content = row[0]
        filename = (row[1] or "report").rsplit('.', 1)[0] + ".md"
    
    if not markdown_content:
        raise HTTPException(status_code=404, detail="No markdown content available")
    
    return StreamingResponse(
        io.BytesIO(markdown_content.encode('utf-8')),
        media_type="text/markdown",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )


# ============================================
# ANALYTICS ENDPOINTS
# ============================================

@router.get("/analytics/population")
async def get_population_analytics():
    """Get population-level analytics"""
    pipe = get_pipeline()
    patients = pipe.db.get_all_patients()
    tests = pipe.db.get_all_tests()
    
    if patients.empty:
        return {"age_distribution": [], "gender_distribution": [], "parameter_stats": []}
    
    # Age distribution
    age_bins = [0, 20, 30, 40, 50, 60, 100]
    age_labels = ['0-20', '21-30', '31-40', '41-50', '51-60', '60+']
    patients['age_group'] = pd.cut(patients['age'], bins=age_bins, labels=age_labels)
    age_dist = patients['age_group'].value_counts().to_dict()
    
    # Gender distribution
    gender_dist = patients['gender'].value_counts().to_dict()
    
    return {
        "age_distribution": [{"group": k, "count": int(v)} for k, v in age_dist.items()],
        "gender_distribution": [{"gender": k, "count": int(v)} for k, v in gender_dist.items()],
        "total_patients": len(patients),
        "total_tests": len(tests)
    }




# ============================================
# DELETE ENDPOINTS
# ============================================

@router.delete("/patients/{patient_id}")
async def delete_patient(patient_id: str):
    """Delete a patient and all associated tests"""
    pipe = get_pipeline()
    
    try:
        # Handle "P001" format
        if patient_id.lower().startswith('p'):
            parsed_id = int(patient_id[1:])
        else:
            parsed_id = int(patient_id)
            
        # Delete all tests for this patient
        if USE_SUPABASE:
            # 1. Get all test_ids for this patient
            response = pipe.db.client.table('blood_tests').select('test_id').eq('patient_id', parsed_id).execute()
            test_ids = [record['test_id'] for record in response.data]
            
            # 2. Delete parameters for these tests
            if test_ids:
                pipe.db.client.table('test_parameters').delete().in_('test_id', test_ids).execute()
            
            # 3. Delete the tests
            pipe.db.client.table('blood_tests').delete().eq('patient_id', parsed_id).execute()
            
            # 4. Delete the patient
            pipe.db.client.table('patients').delete().eq('patient_id', parsed_id).execute()
        else:
            conn = pipe.db.get_connection()
            # SQLite handles cascading deletes if configured, but we'll be explicit
            conn.execute("DELETE FROM test_parameters WHERE test_id IN (SELECT test_id FROM blood_tests WHERE patient_id = ?)", (parsed_id,))
            conn.execute("DELETE FROM blood_tests WHERE patient_id = ?", (parsed_id,))
            conn.execute("DELETE FROM patients WHERE patient_id = ?", (parsed_id,))
            conn.commit()
        
        return {"success": True, "message": f"Patient {parsed_id} deleted successfully"}
    except ValueError:
        raise HTTPException(status_code=422, detail="Invalid patient ID format")
    except Exception as e:
        print(f"❌ Delete failed: {str(e)}")  # Log the error
        raise HTTPException(status_code=500, detail=f"Failed to delete patient: {str(e)}")


@router.delete("/tests/{test_id}")
async def delete_test(test_id: str):
    """Delete a specific test and its parameters"""
    pipe = get_pipeline()
    
    try:
        parsed_id = int(test_id)
        
        if USE_SUPABASE:
            pipe.db.client.table('test_parameters').delete().eq('test_id', parsed_id).execute()
            pipe.db.client.table('blood_tests').delete().eq('test_id', parsed_id).execute()
        else:
            conn = pipe.db.get_connection()
            conn.execute("DELETE FROM test_parameters WHERE test_id = ?", (parsed_id,))
            conn.execute("DELETE FROM blood_tests WHERE test_id = ?", (parsed_id,))
            conn.commit()
        
        return {"success": True, "message": f"Test {parsed_id} deleted successfully"}
    except ValueError:
        raise HTTPException(status_code=422, detail="Invalid test ID format")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to delete test: {str(e)}")


@router.get("/health")
async def health_check():
    """Health check endpoint"""
    return {"status": "healthy", "service": "medical-api", "timestamp": datetime.now().isoformat()}
