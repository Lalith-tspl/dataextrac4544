"""
Comparison Analytics API Routes
Provides cross-study analysis, statistical testing, and correlation analysis
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
import numpy as np
from scipy import stats
from scipy.stats import ttest_ind, f_oneway, chi2_contingency
import pandas as pd
from datetime import datetime
import json

router = APIRouter(prefix="/api/comparison", tags=["comparison"])


# ═══════════════════════════════════════════════════════════════
# REQUEST/RESPONSE MODELS
# ═══════════════════════════════════════════════════════════════

class CrossStudyRequest(BaseModel):
    study_ids: List[int]  # Changed from str to int
    parameters: List[str]

class StatisticalTestRequest(BaseModel):
    test_type: str  # "t-test", "anova", "chi-square"
    groups: List[List[float]]
    group_names: Optional[List[str]] = None

class CorrelationRequest(BaseModel):
    study_id: int  # Changed from str to int
    parameters: Optional[List[str]] = None


# ═══════════════════════════════════════════════════════════════
# CROSS-STUDY ANALYSIS
# ═══════════════════════════════════════════════════════════════

@router.post("/cross-study")
async def compare_studies(request: CrossStudyRequest):
    """
    Compare parameters across multiple studies
    Returns aggregated statistics and comparison data
    """
    try:
        print(f"🔍 [CROSS-STUDY] Starting comparison for studies: {request.study_ids}")
        print(f"🔍 [CROSS-STUDY] Parameters to compare: {request.parameters}")
        
        from src.supabase_database import SupabaseManager
        db = SupabaseManager()
        
        comparison_data = {}
        
        for study_id in request.study_ids:
            print(f"🔍 [CROSS-STUDY] Processing study_id: {study_id}")
            # Fetch study data
            study_response = db.client.table('studies').select('*').eq('study_id', study_id).execute()
            
            if not study_response.data:
                continue
                
            study = study_response.data[0]
            
            # Fetch parameters for this study through blood_tests
            # Get all patients in this study
            patients_response = db.client.table('study_patients')\
                .select('patient_id')\
                .eq('study_id', study_id)\
                .execute()
            
            patient_ids = [p['patient_id'] for p in patients_response.data]
            print(f"🔍 [CROSS-STUDY] Found {len(patient_ids)} patients in study {study_id}")
            
            # Aggregate parameter values
            param_values = {}
            
            if patient_ids:
                # Get blood tests for these patients
                tests_response = db.client.table('blood_tests')\
                    .select('test_id')\
                    .in_('patient_id', patient_ids)\
                    .execute()
                
                test_ids = [t['test_id'] for t in tests_response.data]
                print(f"🔍 [CROSS-STUDY] Found {len(test_ids)} blood tests for study {study_id}")
                
                if test_ids:
                    # Get parameters from these tests
                    params_response = db.client.table('test_parameters')\
                        .select('*')\
                        .in_('test_id', test_ids)\
                        .in_('parameter_name', request.parameters)\
                        .execute()
                    
                    print(f"🔍 [CROSS-STUDY] Found {len(params_response.data)} parameter records")
                    
                    for param in params_response.data:
                        param_name = param['parameter_name']
                        if param_name not in param_values:
                            param_values[param_name] = []
                        
                        try:
                            value = float(param['value'])
                            param_values[param_name].append(value)
                        except (ValueError, TypeError):
                            continue
            
            # Calculate statistics
            study_stats = {
                'study_id': study_id,
                'study_name': study.get('study_name', 'Unknown'),
                'parameters': {}
            }
            
            for param_name, values in param_values.items():
                if values:
                    study_stats['parameters'][param_name] = {
                        'mean': float(np.mean(values)),
                        'median': float(np.median(values)),
                        'std': float(np.std(values)),
                        'min': float(np.min(values)),
                        'max': float(np.max(values)),
                        'count': len(values),
                        'values': values[:100]  # Limit to 100 for performance
                    }
            
            comparison_data[study_id] = study_stats
        
        print(f"✅ [CROSS-STUDY] Comparison complete. Studies processed: {len(comparison_data)}")
        
        return {
            'success': True,
            'comparison': comparison_data,
            'parameters_compared': request.parameters,
            'studies_count': len(comparison_data)
        }
        
    except Exception as e:
        print(f"❌ [CROSS-STUDY] Error: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


# ═══════════════════════════════════════════════════════════════
# STATISTICAL TESTS
# ═══════════════════════════════════════════════════════════════

@router.post("/statistical-test")
async def run_statistical_test(request: StatisticalTestRequest):
    """
    Run statistical tests: t-test, ANOVA, chi-square
    Returns test statistics, p-value, and interpretation
    """
    try:
        print(f"🔍 [STAT-TEST] Running {request.test_type} with {len(request.groups)} groups")
        result = {}
        
        if request.test_type == "t-test":
            if len(request.groups) != 2:
                raise HTTPException(status_code=400, detail="t-test requires exactly 2 groups")
            
            group1 = np.array(request.groups[0])
            group2 = np.array(request.groups[1])
            
            statistic, p_value = ttest_ind(group1, group2)
            
            result = {
                'test_type': 't-test',
                'statistic': float(statistic),
                'p_value': float(p_value),
                'significant': bool(p_value < 0.05),
                'interpretation': 'Significant difference' if p_value < 0.05 else 'No significant difference',
                'group1_mean': float(np.mean(group1)),
                'group2_mean': float(np.mean(group2)),
                'group1_std': float(np.std(group1)),
                'group2_std': float(np.std(group2))
            }
            
        elif request.test_type == "anova":
            if len(request.groups) < 2:
                raise HTTPException(status_code=400, detail="ANOVA requires at least 2 groups")
            
            groups_array = [np.array(g) for g in request.groups]
            statistic, p_value = f_oneway(*groups_array)
            
            result = {
                'test_type': 'ANOVA',
                'f_statistic': float(statistic),
                'p_value': float(p_value),
                'significant': bool(p_value < 0.05),
                'interpretation': 'Significant difference between groups' if p_value < 0.05 else 'No significant difference',
                'groups_count': len(request.groups),
                'group_means': [float(np.mean(g)) for g in groups_array]
            }
            
        elif request.test_type == "chi-square":
            # For chi-square, groups should be contingency table
            contingency_table = np.array(request.groups)
            chi2, p_value, dof, expected = chi2_contingency(contingency_table)
            
            result = {
                'test_type': 'Chi-Square',
                'chi2_statistic': float(chi2),
                'p_value': float(p_value),
                'degrees_of_freedom': int(dof),
                'significant': bool(p_value < 0.05),
                'interpretation': 'Significant association' if p_value < 0.05 else 'No significant association'
            }
        else:
            raise HTTPException(status_code=400, detail=f"Unknown test type: {request.test_type}")
        
        # Save to database
        from src.supabase_database import SupabaseManager
        db = SupabaseManager()
        
        db.client.table('statistical_results').insert({
            'test_type': request.test_type,
            'groups_compared': request.group_names or [f"Group {i+1}" for i in range(len(request.groups))],
            'results': result
        }).execute()
        
        print(f"✅ [STAT-TEST] Test complete: p-value = {result.get('p_value')}")
        
        return {
            'success': True,
            'result': result
        }
        
    except Exception as e:
        print(f"❌ [STAT-TEST] Error: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


# ═══════════════════════════════════════════════════════════════
# CORRELATION MATRIX
# ═══════════════════════════════════════════════════════════════

@router.post("/correlation-matrix")
async def get_correlation_matrix(request: CorrelationRequest):
    """
    Calculate correlation matrix for parameters in a study
    Returns correlation coefficients for heatmap visualization
    """
    try:
        print(f"🔍 [CORRELATION] Generating matrix for study: {request.study_id}")
        
        from src.supabase_database import SupabaseManager
        db = SupabaseManager()
        
        # Get all patients in the study
        patients_response = db.client.table('study_patients')\
            .select('patient_id')\
            .eq('study_id', request.study_id)\
            .execute()
        
        if not patients_response.data:
            return {
                'success': False,
                'message': 'No patients found for this study'
            }
        
        patient_ids = [p['patient_id'] for p in patients_response.data]
        
        # Get blood tests for these patients
        tests_response = db.client.table('blood_tests')\
            .select('test_id, patient_id')\
            .in_('patient_id', patient_ids)\
            .execute()
        
        # Create mapping of test_id to patient_id
        test_to_patient = {t['test_id']: t['patient_id'] for t in tests_response.data}
        test_ids = list(test_to_patient.keys())
        
        if not test_ids:
            return {
                'success': False,
                'message': 'No test data found for this study'
            }
        
        # Fetch parameters from test_parameters
        params_response = db.client.table('test_parameters')\
            .select('*')\
            .in_('test_id', test_ids)\
            .execute()
        
        if not params_response.data:
            print(f"⚠️ [CORRELATION] No parameters found for study {request.study_id}")
            return {
                'success': False,
                'message': 'No parameters found for this study'
            }
        
        # Organize data by parameter and patient
        param_data = {}
        patients = set()
        
        for param in params_response.data:
            param_name = param['parameter_name']
            test_id = param.get('test_id')
            patient_id = test_to_patient.get(test_id)
            
            if not patient_id:
                continue
                
            patients.add(patient_id)
            
            if param_name not in param_data:
                param_data[param_name] = {}
            
            try:
                value = float(param['value'])
                param_data[param_name][patient_id] = value
            except (ValueError, TypeError):
                continue
        
        # Filter parameters if specified
        if request.parameters:
            param_data = {k: v for k, v in param_data.items() if k in request.parameters}
        
        # Create DataFrame
        df_data = {}
        for param_name, patient_values in param_data.items():
            df_data[param_name] = [patient_values.get(p, np.nan) for p in sorted(patients)]
        
        df = pd.DataFrame(df_data)
        
        # Calculate correlation matrix
        correlation_matrix = df.corr()
        
        # Convert to format for heatmap
        matrix_data = []
        parameters = list(correlation_matrix.columns)
        
        for i, param1 in enumerate(parameters):
            for j, param2 in enumerate(parameters):
                corr_value = correlation_matrix.loc[param1, param2]
                if not np.isnan(corr_value):
                    matrix_data.append({
                        'x': param1,
                        'y': param2,
                        'value': float(corr_value)
                    })
        
        print(f"✅ [CORRELATION] Matrix generated with {len(parameters)} parameters")
        
        return {
            'success': True,
            'matrix': matrix_data,
            'parameters': parameters,
            'correlation_matrix': correlation_matrix.to_dict()
        }
        
    except Exception as e:
        print(f"❌ [CORRELATION] Error: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


# ═══════════════════════════════════════════════════════════════
# COHORT MATCHING
# ═══════════════════════════════════════════════════════════════

@router.get("/cohort-matching/{study_id}/{patient_id}")
async def find_similar_patients(study_id: int, patient_id: int, top_n: int = 5):
    """
    Find similar patients based on demographics and parameters
    Uses Euclidean distance for similarity matching
    """
    try:
        print(f"🔍 [COHORT] Finding similar patients for {patient_id} in study {study_id}")
        
        from src.supabase_database import SupabaseManager
        db = SupabaseManager()
        
        # Get target patient data
        target_patient = db.client.table('study_patients')\
            .select('*')\
            .eq('study_id', study_id)\
            .eq('patient_id', patient_id)\
            .execute()
        
        if not target_patient.data:
            raise HTTPException(status_code=404, detail="Patient not found")
        
        target = target_patient.data[0]
        
        # Get target patient blood tests
        target_tests = db.client.table('blood_tests')\
            .select('test_id')\
            .eq('patient_id', patient_id)\
            .execute()
        
        target_test_ids = [t['test_id'] for t in target_tests.data]
        
        # Get target patient parameters
        target_params = db.client.table('test_parameters')\
            .select('*')\
            .in_('test_id', target_test_ids)\
            .execute()
        
        target_param_dict = {p['parameter_name']: float(p['value']) 
                            for p in target_params.data 
                            if p.get('value') and str(p['value']).replace('.', '').replace('-', '').isdigit()}
        
        # Get all other patients in the study
        all_patients = db.client.table('study_patients')\
            .select('*')\
            .eq('study_id', study_id)\
            .neq('patient_id', patient_id)\
            .execute()
        
        similarities = []
        
        for patient in all_patients.data:
            # Calculate demographic similarity
            demo_score = 0
            if patient.get('age') and target.get('age'):
                age_diff = abs(int(patient['age']) - int(target['age']))
                demo_score += max(0, 1 - age_diff / 100)  # Normalize age difference
            
            if patient.get('gender') == target.get('gender'):
                demo_score += 1
            
            # Get patient blood tests
            patient_tests = db.client.table('blood_tests')\
                .select('test_id')\
                .eq('patient_id', patient['patient_id'])\
                .execute()
            
            patient_test_ids = [t['test_id'] for t in patient_tests.data]
            
            # Get patient parameters
            patient_params = db.client.table('test_parameters')\
                .select('*')\
                .in_('test_id', patient_test_ids)\
                .execute()
            
            patient_param_dict = {p['parameter_name']: float(p['value']) 
                                 for p in patient_params.data 
                                 if p.get('value') and str(p['value']).replace('.', '').replace('-', '').isdigit()}
            
            # Calculate parameter similarity (Euclidean distance)
            common_params = set(target_param_dict.keys()) & set(patient_param_dict.keys())
            
            if common_params:
                distances = []
                for param in common_params:
                    diff = target_param_dict[param] - patient_param_dict[param]
                    distances.append(diff ** 2)
                
                param_distance = np.sqrt(np.mean(distances))
                param_similarity = 1 / (1 + param_distance)  # Convert distance to similarity
            else:
                param_similarity = 0
            
            # Combined similarity score
            total_similarity = (demo_score + param_similarity * 2) / 3
            
            similarities.append({
                'patient_id': patient['patient_id'],
                'patient_name': patient.get('patient_name', 'Unknown'),
                'age': patient.get('age'),
                'gender': patient.get('gender'),
                'similarity_score': float(total_similarity),
                'common_parameters': len(common_params),
                'demographic_match': bool(demo_score > 1)
            })
        
        # Sort by similarity and return top N
        similarities.sort(key=lambda x: x['similarity_score'], reverse=True)
        
        print(f"✅ [COHORT] Found {len(similarities)} similar patients")
        
        return {
            'success': True,
            'target_patient': {
                'patient_id': target['patient_id'],
                'patient_name': target.get('patient_name', 'Unknown'),
                'age': target.get('age'),
                'gender': target.get('gender')
            },
            'similar_patients': similarities[:top_n]
        }
        
    except Exception as e:
        print(f"❌ [COHORT] Error: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
