"""
═══════════════════════════════════════════════════════════════
STUDY ANALYTICS ENGINE
Correlation analysis, group comparison, trend analysis, AI insights
═══════════════════════════════════════════════════════════════
"""

import pandas as pd
import numpy as np
from scipy import stats
from typing import Dict, List, Any, Tuple, Optional
import json
from datetime import datetime
import logging

# For visualizations
import matplotlib
matplotlib.use('Agg')  # Non-interactive backend
import matplotlib.pyplot as plt
import seaborn as sns
import io
import base64

# AI insights
import google.generativeai as genai

# Set up logger
logger = logging.getLogger(__name__)

# Set style
sns.set_palette("husl")
plt.style.use('seaborn-v0_8-whitegrid')


class StudyAnalytics:
    """Analytics engine for case studies"""
    
    def __init__(self, db_connection, gemini_api_key: str = None):
        self.db = db_connection
        self.gemini_api_key = gemini_api_key
        if gemini_api_key:
            genai.configure(api_key=gemini_api_key)
    
    # ═══════════════════════════════════════════════════════════════
    # DATA RETRIEVAL
    # ═══════════════════════════════════════════════════════════════
    
    def get_study_data_matrix(self, study_id: int, parameters: List[str] = None) -> pd.DataFrame:
        """
        Get data matrix for study with parameters as columns
        Returns: DataFrame with patient_id, test_date, and parameter columns
        """
        # Check if database has get_study_data_matrix method (Supabase)
        if hasattr(self.db, 'get_study_data_matrix') and not hasattr(self.db, 'get_connection'):
            return self.db.get_study_data_matrix(study_id, parameters)
        
        conn = self.db.get_connection()
        
        # Get all test data for study patients
        query = """
            SELECT 
                bt.patient_id,
                bt.test_id,
                bt.test_date,
                tp.normalized_name,
                tp.value,
                tp.value_text,
                p.age,
                p.gender
            FROM blood_tests bt
            JOIN study_patients sp ON bt.patient_id = sp.patient_id
            JOIN test_parameters tp ON bt.test_id = tp.test_id
            JOIN patients p ON bt.patient_id = p.patient_id
            WHERE sp.study_id = ?
        """
        
        if parameters:
            placeholders = ','.join(['?' for _ in parameters])
            query += f" AND tp.normalized_name IN ({placeholders})"
            params = [study_id] + parameters
        else:
            params = [study_id]
        
        df = pd.read_sql_query(query, conn, params=params)
        
        if df.empty:
            return pd.DataFrame()
        
        v = df['value']
        if 'value_text' in df.columns:
            num = pd.to_numeric(df['value_text'].str.extract(r'([-+]?\d*\.?\d+)')[0], errors='coerce')
            v = v.fillna(num)
        df['value_num'] = v

        pivot_df = df.pivot_table(
            index=['patient_id', 'test_id', 'test_date', 'age', 'gender'],
            columns='normalized_name',
            values='value_num',
            aggfunc='first'
        ).reset_index()
        if 'cholesterol' in pivot_df.columns and 'hdl' in pivot_df.columns:
            pivot_df['chol_hdl_ratio'] = pivot_df['cholesterol'] / pivot_df['hdl']
        
        return pivot_df
    
    def get_group_data(self, study_id: int, group_id: int, parameters: List[str] = None) -> pd.DataFrame:
        """Get data for a specific group"""
        conn = self.db.get_connection()
        
        query = """
            SELECT 
                bt.patient_id,
                bt.test_id,
                bt.test_date,
                tp.normalized_name,
                tp.value,
                tp.value_text,
                p.age,
                p.gender,
                sp.group_id
            FROM blood_tests bt
            JOIN study_patients sp ON bt.patient_id = sp.patient_id
            JOIN test_parameters tp ON bt.test_id = tp.test_id
            JOIN patients p ON bt.patient_id = p.patient_id
            WHERE sp.study_id = ? AND sp.group_id = ?
        """
        
        if parameters:
            placeholders = ','.join(['?' for _ in parameters])
            query += f" AND tp.normalized_name IN ({placeholders})"
            params = [study_id, group_id] + parameters
        else:
            params = [study_id, group_id]
        
        df = pd.read_sql_query(query, conn, params=params)
        
        if df.empty:
            return pd.DataFrame()
        
        v = df['value']
        if 'value_text' in df.columns:
            num = pd.to_numeric(df['value_text'].str.extract(r'([-+]?\d*\.?\d+)')[0], errors='coerce')
            v = v.fillna(num)
        df['value_num'] = v

        pivot_df = df.pivot_table(
            index=['patient_id', 'test_id', 'test_date', 'age', 'gender', 'group_id'],
            columns='normalized_name',
            values='value_num',
            aggfunc='first'
        ).reset_index()
        
        return pivot_df
    
    # ═══════════════════════════════════════════════════════════════
    # CORRELATION ANALYSIS
    # ═══════════════════════════════════════════════════════════════
    
    def calculate_correlations(self, study_id: int, parameters: List[str], 
                              method: str = 'pearson') -> Dict[str, Any]:
        """
        Calculate correlation matrix for selected parameters
        
        Args:
            study_id: Study ID
            parameters: List of parameter names
            method: 'pearson' or 'spearman'
        
        Returns:
            Dictionary with correlation matrix, p-values, and insights
        """
        # Get data
        df = self.get_study_data_matrix(study_id, parameters)
        
        if df.empty or len(parameters) < 2:
            return {
                "error": "Insufficient data for correlation analysis",
                "correlation_matrix": {},
                "p_values": {},
                "significant_correlations": []
            }
        
        param_cols = [col for col in parameters if col in df.columns]
        data = df[param_cols]
        if len(param_cols) < 2:
            return {
                "error": "Insufficient data after removing missing values",
                "correlation_matrix": {},
                "p_values": {},
                "pairwise_sample_sizes": {},
                "significant_correlations": []
            }
        
        corr_matrix = pd.DataFrame(np.eye(len(param_cols)), index=param_cols, columns=param_cols)
        
        p_values = pd.DataFrame(np.nan, index=param_cols, columns=param_cols)
        sample_sizes = pd.DataFrame(np.zeros((len(param_cols), len(param_cols))), index=param_cols, columns=param_cols)
        max_n = 0
        for i, col1 in enumerate(param_cols):
            for j, col2 in enumerate(param_cols):
                if i < j:
                    pair = data[[col1, col2]].dropna()
                    n = len(pair)
                    sample_sizes.loc[col1, col2] = n
                    sample_sizes.loc[col2, col1] = n

                    if n >= 2:
                        max_n = max(max_n, n)
                        if method == 'pearson':
                            r, p = stats.pearsonr(pair[col1], pair[col2])
                        else:
                            r, p = stats.spearmanr(pair[col1], pair[col2])
                        corr_matrix.loc[col1, col2] = r
                        corr_matrix.loc[col2, col1] = r
                        p_values.loc[col1, col2] = p
                        p_values.loc[col2, col1] = p
        
        # Find significant correlations (p < 0.05, |r| > 0.3)
        significant = []
        for i, col1 in enumerate(param_cols):
            for j, col2 in enumerate(param_cols):
                if i < j:
                    r = corr_matrix.loc[col1, col2]
                    p = p_values.loc[col1, col2]
                    if not pd.isna(p) and p < 0.05 and abs(r) > 0.3:
                        significant.append({
                            "param1": col1,
                            "param2": col2,
                            "correlation": round(float(r), 3),
                            "p_value": round(float(p), 4),
                            "strength": self._interpret_correlation(r),
                            "direction": "positive" if r > 0 else "negative"
                        })
        
        # Sort by absolute correlation
        significant.sort(key=lambda x: abs(x['correlation']), reverse=True)

        # Sanitize for JSON: replace NaN/inf with None
        def _sanitize_value(val):
            """Convert NaN/inf to None for JSON compatibility"""
            if isinstance(val, (float, np.floating)):
                if np.isnan(val) or np.isinf(val):
                    return None
            return val
        
        def _sanitize_df(df: pd.DataFrame) -> Dict[str, Dict[str, Any]]:
            """Convert DataFrame to dict with NaN/inf replaced by None"""
            result = {}
            for col in df.columns:
                result[col] = {}
                for idx in df.index:
                    result[col][idx] = _sanitize_value(df.loc[idx, col])
            return result

        corr_dict = _sanitize_df(corr_matrix)
        pval_dict = _sanitize_df(p_values)
        samples_dict = _sanitize_df(sample_sizes)
        
        return {
            "correlation_matrix": corr_dict,
            "p_values": pval_dict,
            "pairwise_sample_sizes": samples_dict,
            "significant_correlations": significant,
            "method": method,
            "sample_size": int(max_n),
            "parameters": param_cols
        }
    
    def _interpret_correlation(self, r: float) -> str:
        """Interpret correlation strength"""
        abs_r = abs(r)
        if abs_r >= 0.7:
            return "strong"
        elif abs_r >= 0.5:
            return "moderate"
        elif abs_r >= 0.3:
            return "weak"
        else:
            return "very weak"
    
    # ═══════════════════════════════════════════════════════════════
    # GROUP COMPARISON
    # ═══════════════════════════════════════════════════════════════
    
    def compare_groups(self, study_id: int, group_ids: List[int], 
                      parameters: List[str], test_type: str = 'auto') -> Dict[str, Any]:
        """
        Compare groups using statistical tests
        
        Args:
            study_id: Study ID
            group_ids: List of group IDs to compare
            parameters: List of parameters to compare
            test_type: 'auto', 'anova', 't-test', 'chi-square'
        
        Returns:
            Dictionary with group statistics and test results
        """
        # Get data for each group
        group_data = {}
        group_names = {}
        
        conn = self.db.get_connection()
        cursor = conn.cursor()
        if len(group_ids) == 1:
            gid = group_ids[0]
            cursor.execute("SELECT group_name FROM study_groups WHERE group_id = ?", (gid,))
            r = cursor.fetchone()
            group_names[gid] = r[0] if r else f"Group {gid}"
            df_g = self.get_group_data(study_id, gid, parameters)
            group_data[gid] = df_g
            q = """
                SELECT 
                    bt.patient_id,
                    bt.test_id,
                    bt.test_date,
                    tp.normalized_name,
                    tp.value,
                    tp.value_text,
                    p.age,
                    p.gender
                FROM blood_tests bt
                JOIN study_patients sp ON bt.patient_id = sp.patient_id
                JOIN test_parameters tp ON bt.test_id = tp.test_id
                JOIN patients p ON bt.patient_id = p.patient_id
                WHERE sp.study_id = ? AND (sp.group_id IS NULL OR sp.group_id != ?)
            """
            ps = [study_id, gid]
            if parameters:
                ph = ','.join(['?' for _ in parameters])
                q += f" AND tp.normalized_name IN ({ph})"
                ps += parameters
            df_r = pd.read_sql_query(q, conn, params=ps)
            if df_r.empty:
                rest_pivot = pd.DataFrame()
            else:
                v = df_r['value']
                if 'value_text' in df_r.columns:
                    num = pd.to_numeric(df_r['value_text'].str.extract(r'([-+]?\d*\.?\d+)')[0], errors='coerce')
                    v = v.fillna(num)
                df_r['value_num'] = v
                rest_pivot = df_r.pivot_table(
                    index=['patient_id', 'test_id', 'test_date', 'age', 'gender'],
                    columns='normalized_name',
                    values='value_num',
                    aggfunc='first'
                ).reset_index()
            rest_key = -1
            group_data[rest_key] = rest_pivot
            group_names[rest_key] = "Rest of study"
        else:
            for group_id in group_ids:
                cursor.execute("SELECT group_name FROM study_groups WHERE group_id = ?", (group_id,))
                result = cursor.fetchone()
                if result:
                    group_names[group_id] = result[0]
                else:
                    group_names[group_id] = f"Group {group_id}"
                df = self.get_group_data(study_id, group_id, parameters)
                group_data[group_id] = df
        
        # Calculate statistics for each parameter
        results = {}
        
        for param in parameters:
            param_results = {
                "parameter": param,
                "group_statistics": {},
                "test_results": {}
            }
            
            # Collect data for this parameter from all groups
            group_values = {}
            for group_id, df in group_data.items():
                if param in df.columns:
                    values = df[param].dropna()
                    group_values[group_id] = values
                    
                    # Calculate descriptive statistics
                    param_results["group_statistics"][group_names[group_id]] = {
                        "mean": round(float(values.mean()), 2),
                        "std": round(float(values.std()), 2),
                        "median": round(float(values.median()), 2),
                        "min": round(float(values.min()), 2),
                        "max": round(float(values.max()), 2),
                        "count": int(len(values))
                    }
            
            # Perform statistical test
            if len(group_values) >= 2:
                values_list = [v for v in group_values.values() if len(v) > 0]
                
                if len(values_list) >= 2:
                    if len(group_values) == 2 and (test_type == 'auto' or test_type == 't-test'):
                        # T-test for 2 groups
                        t_stat, p_value = stats.ttest_ind(values_list[0], values_list[1])
                        param_results["test_results"] = {
                            "test_type": "t-test",
                            "statistic": round(float(t_stat), 4),
                            "p_value": round(float(p_value), 4),
                            "significant": p_value < 0.05,
                            "interpretation": self._interpret_p_value(p_value)
                        }
                    
                    elif len(group_values) > 2 and (test_type == 'auto' or test_type == 'anova'):
                        # ANOVA for multiple groups
                        f_stat, p_value = stats.f_oneway(*values_list)
                        param_results["test_results"] = {
                            "test_type": "ANOVA",
                            "statistic": round(float(f_stat), 4),
                            "p_value": round(float(p_value), 4),
                            "significant": p_value < 0.05,
                            "interpretation": self._interpret_p_value(p_value)
                        }
            
            results[param] = param_results
        
        return {
            "groups": group_names,
            "parameters": results,
            "sample_sizes": {group_names[gid]: len(df) for gid, df in group_data.items()}
        }
    
    def _interpret_p_value(self, p: float) -> str:
        """Interpret p-value"""
        if p < 0.001:
            return "Highly significant difference between groups"
        elif p < 0.01:
            return "Very significant difference between groups"
        elif p < 0.05:
            return "Significant difference between groups"
        else:
            return "No significant difference between groups"
    
    # ═══════════════════════════════════════════════════════════════
    # OUTLIER DETECTION
    # ═══════════════════════════════════════════════════════════════
    
    def detect_outliers(self, study_id: int, parameter: str, 
                       method: str = 'iqr') -> Dict[str, Any]:
        """
        Detect outliers in a parameter
        
        Args:
            study_id: Study ID
            parameter: Parameter name
            method: 'iqr' (Interquartile Range) or 'zscore'
        
        Returns:
            Dictionary with outlier information
        """
        df = self.get_study_data_matrix(study_id, [parameter])
        
        if df.empty or parameter not in df.columns:
            return {"error": "Parameter not found"}
        
        values = df[parameter].dropna()
        
        if len(values) < 4:
            return {"error": "Insufficient data for outlier detection"}
        
        outliers = []
        
        if method == 'iqr':
            Q1 = values.quantile(0.25)
            Q3 = values.quantile(0.75)
            IQR = Q3 - Q1
            lower_bound = Q1 - 1.5 * IQR
            upper_bound = Q3 + 1.5 * IQR
            
            outlier_mask = (values < lower_bound) | (values > upper_bound)
            outlier_indices = df[outlier_mask].index
            
            for idx in outlier_indices:
                outliers.append({
                    "patient_id": int(df.loc[idx, 'patient_id']),
                    "value": round(float(df.loc[idx, parameter]), 2),
                    "type": "low" if df.loc[idx, parameter] < lower_bound else "high"
                })
        
        elif method == 'zscore':
            z_scores = np.abs(stats.zscore(values))
            outlier_mask = z_scores > 3
            outlier_indices = df[outlier_mask].index
            
            for idx in outlier_indices:
                outliers.append({
                    "patient_id": int(df.loc[idx, 'patient_id']),
                    "value": round(float(df.loc[idx, parameter]), 2),
                    "z_score": round(float(z_scores[idx]), 2)
                })
        
        return {
            "parameter": parameter,
            "method": method,
            "outliers": outliers,
            "outlier_count": len(outliers),
            "total_count": len(values),
            "outlier_percentage": round(len(outliers) / len(values) * 100, 2)
        }
    
    # ═══════════════════════════════════════════════════════════════
    # TREND ANALYSIS
    # ═══════════════════════════════════════════════════════════════
    
    def analyze_trends(self, study_id: int, parameters: List[str]) -> Dict[str, Any]:
        """
        Analyze trends over time for parameters
        
        Returns:
            Dictionary with trend information
        """
        df = self.get_study_data_matrix(study_id, parameters)
        
        if df.empty:
            return {"error": "No data available"}
        
        # Convert test_date to datetime
        df['test_date'] = pd.to_datetime(df['test_date'])
        df = df.sort_values('test_date')
        
        trends = {}
        
        for param in parameters:
            if param not in df.columns:
                continue
            
            param_data = df[['test_date', param]].dropna()
            
            if len(param_data) < 2:
                continue
            
            # Calculate trend (linear regression)
            x = np.arange(len(param_data))
            y = param_data[param].values
            
            slope, intercept, r_value, p_value, std_err = stats.linregress(x, y)
            
            trends[param] = {
                "slope": round(float(slope), 4),
                "r_squared": round(float(r_value ** 2), 4),
                "p_value": round(float(p_value), 4),
                "trend": "increasing" if slope > 0 else "decreasing",
                "significant": p_value < 0.05,
                "data_points": len(param_data)
            }
        
        return {
            "trends": trends,
            "date_range": {
                "start": df['test_date'].min().strftime('%Y-%m-%d'),
                "end": df['test_date'].max().strftime('%Y-%m-%d')
            }
        }
    
    # ═══════════════════════════════════════════════════════════════
    # AI-POWERED INSIGHTS
    # ═══════════════════════════════════════════════════════════════
    
    def generate_insights(self, study_id: int, analytics_results: Dict) -> str:
        """
        Generate AI-powered insights from analytics results
        
        Args:
            study_id: Study ID
            analytics_results: Dictionary containing correlation, group comparison, etc.
        
        Returns:
            Natural language insights
        """
        print(f"\n{'='*60}")
        print(f"[INSIGHTS] Generating AI insights for study {study_id}")
        print(f"{'='*60}")
        
        if not self.gemini_api_key:
            print("[INSIGHTS] No Gemini API key configured")
            return "AI insights unavailable (no API key configured)"
        
        try:
            print("[INSIGHTS] Building prompt...")
            # Build prompt
            prompt = self._build_insights_prompt(study_id, analytics_results)
            print(f"[INSIGHTS] Prompt length: {len(prompt)} characters")
            
            # Call Gemini with updated model name
            try:
                print("[INSIGHTS] Calling Gemini API (gemini-2.0-flash-exp)...")
                model = genai.GenerativeModel('gemini-2.5-flash')
                response = model.generate_content(prompt)
                print("[INSIGHTS] ✅ Gemini API call successful")
            except Exception as model_error:
                # Fallback to older model name if latest not available
                print(f"[INSIGHTS] ⚠️ Failed with gemini-2.0-flash-exp: {model_error}")
                logger.warning(f"Failed with gemini-2.0-flash-exp, trying gemini-1.5-flash: {model_error}")
                print("[INSIGHTS] Trying fallback model (gemini-1.5-flash)...")
                model = genai.GenerativeModel('gemini-1.5-flash')
                response = model.generate_content(prompt)
                print("[INSIGHTS] ✅ Fallback model successful")
            
            insights_text = response.text
            print(f"[INSIGHTS] Generated {len(insights_text)} characters of insights")
            print(f"{'='*60}\n")
            return insights_text
        
        except Exception as e:
            print(f"[INSIGHTS] ❌ ERROR: {type(e).__name__}: {str(e)}")
            logger.error(f"Error generating insights: {e}")
            import traceback
            traceback.print_exc()
            return f"Unable to generate AI insights at this time. Please ensure the Gemini API is properly configured and try again later.\n\nTechnical details: {str(e)}"
    
    def _build_insights_prompt(self, study_id: int, analytics_results: Dict) -> str:
        """Build prompt for AI insights generation"""
        
        # Get study info - handle both SQLite and Supabase
        try:
            if hasattr(self.db, 'get_connection'):
                # SQLite
                conn = self.db.get_connection()
                cursor = conn.cursor()
                cursor.execute("SELECT study_name, disease_type, description FROM studies WHERE study_id = ?", (study_id,))
                study_info = cursor.fetchone()
                study_name = study_info[0] if study_info else "Unknown Study"
                disease_type = study_info[1] if study_info and study_info[1] else "Not specified"
            else:
                # Supabase
                result = self.db.client.table("studies").select("study_name, disease_type, description").eq("study_id", study_id).execute()
                if result.data:
                    study_name = result.data[0].get('study_name', 'Unknown Study')
                    disease_type = result.data[0].get('disease_type', 'Not specified')
                else:
                    study_name = "Unknown Study"
                    disease_type = "Not specified"
        except Exception as e:
            print(f"⚠️ [INSIGHTS] Error getting study info: {e}")
            study_name = "Unknown Study"
            disease_type = "Not specified"
        
        prompt = f"""You are a medical data analyst. Analyze the following study results and generate key insights.

Study: {study_name}
Disease Type: {disease_type}

Analytics Results:
{json.dumps(analytics_results, indent=2)}

Please provide:
1. **Key Findings** (3-5 bullet points highlighting the most important discoveries)
2. **Clinical Insights** (What do these findings mean clinically?)
3. **Recommendations** (What further analysis or actions are suggested?)

Format your response in clear, professional medical language suitable for healthcare professionals.
"""
        
        return prompt
    
    # ═══════════════════════════════════════════════════════════════
    # VISUALIZATION HELPERS
    # ═══════════════════════════════════════════════════════════════
    
    def create_correlation_heatmap(self, correlation_matrix: Dict) -> str:
        """
        Create correlation heatmap and return as base64 image
        
        Returns:
            Base64 encoded PNG image
        """
        try:
            # Convert dict to DataFrame
            df = pd.DataFrame(correlation_matrix)
            
            # Create figure
            plt.figure(figsize=(10, 8))
            sns.heatmap(df, annot=True, cmap='coolwarm', center=0, 
                       vmin=-1, vmax=1, square=True, linewidths=1)
            plt.title('Correlation Matrix', fontsize=16, fontweight='bold')
            plt.tight_layout()
            
            # Save to bytes
            buf = io.BytesIO()
            plt.savefig(buf, format='png', dpi=150, bbox_inches='tight')
            buf.seek(0)
            plt.close()
            
            # Encode to base64
            img_base64 = base64.b64encode(buf.read()).decode('utf-8')
            return f"data:image/png;base64,{img_base64}"
        
        except Exception as e:
            print(f"Error creating heatmap: {e}")
            return None
    
    def create_group_comparison_chart(self, group_stats: Dict, parameter: str) -> str:
        """
        Create box plot for group comparison
        
        Returns:
            Base64 encoded PNG image
        """
        try:
            # Extract data
            groups = list(group_stats.keys())
            means = [group_stats[g]['mean'] for g in groups]
            
            # Create figure
            plt.figure(figsize=(10, 6))
            plt.bar(groups, means, color=['#3B82F6', '#10B981', '#F59E0B', '#EF4444'][:len(groups)])
            plt.xlabel('Groups', fontsize=12)
            plt.ylabel(parameter, fontsize=12)
            plt.title(f'{parameter} by Group', fontsize=14, fontweight='bold')
            plt.xticks(rotation=45, ha='right')
            plt.tight_layout()
            
            # Save to bytes
            buf = io.BytesIO()
            plt.savefig(buf, format='png', dpi=150, bbox_inches='tight')
            buf.seek(0)
            plt.close()
            
            # Encode to base64
            img_base64 = base64.b64encode(buf.read()).decode('utf-8')
            return f"data:image/png;base64,{img_base64}"
        
        except Exception as e:
            print(f"Error creating chart: {e}")
            return None
    
    def create_advanced_visualization(self, study_id: int, viz_type: str, 
                                     parameters: List[str], group_ids: List[int] = None) -> Dict[str, Any]:
        """
        Create advanced visualizations for multi-parameter analysis
        
        Args:
            study_id: Study ID
            viz_type: Type of visualization (scatter_matrix, parallel_coordinates, radar_chart, heatmap, box_plot, pca)
            parameters: List of parameter names
            group_ids: Optional list of group IDs
            
        Returns:
            Dictionary with image and description
        """
        try:
            # Get patient data
            patients_df = self.db.get_study_patients(study_id)
            if patients_df.empty:
                return {"image": None, "description": "No patient data available"}
            
            # Get parameter data for all patients
            param_data = {}
            valid_parameters = []  # Track parameters with actual data
            
            # Use get_study_data_matrix if available (Supabase), otherwise use SQL
            if hasattr(self.db, 'get_study_data_matrix') and not hasattr(self.db, 'get_connection'):
                # Supabase path
                data_matrix = self.db.get_study_data_matrix(study_id, parameters)
                
                for param in parameters:
                    param_rows = data_matrix[data_matrix['normalized_name'] == param]
                    if not param_rows.empty:
                        values = param_rows['value'].dropna().tolist()
                        patient_ids = param_rows['patient_id'].tolist()
                        if values:
                            param_data[param] = {'values': values, 'patient_ids': patient_ids}
                            valid_parameters.append(param)
            else:
                # SQLite path
                conn = self.db.get_connection()
                cursor = conn.cursor()
                
                for param in parameters:
                    values = []
                    patient_ids = []
                    
                    # Get all test parameter values for this parameter
                    cursor.execute("""
                        SELECT bt.patient_id, tp.value 
                        FROM test_parameters tp
                        JOIN blood_tests bt ON tp.test_id = bt.test_id
                        WHERE tp.parameter_name = ? AND tp.value IS NOT NULL
                    """, (param,))
                    
                    for row in cursor.fetchall():
                        try:
                            values.append(float(row[1]))
                            patient_ids.append(row[0])
                        except:
                            pass
                    
                    # Only include parameters that have data
                    if values:
                        param_data[param] = {'values': values, 'patient_ids': patient_ids}
                    valid_parameters.append(param)
                    print(f"[VIZ] Parameter '{param}' has {len(values)} data points")
                else:
                    print(f"[VIZ] Parameter '{param}' has NO data - skipping")
            
            # Update parameters list to only include valid ones
            parameters = valid_parameters
            
            if not parameters:
                return {"image": None, "description": "No parameters with data found. Please select parameters that have test results."}
            
            # Create visualization based on type
            if viz_type == 'scatter_matrix':
                return self._create_scatter_matrix(param_data, parameters)
            elif viz_type == 'parallel_coordinates':
                return self._create_parallel_coordinates(param_data, parameters, patients_df)
            elif viz_type == 'radar_chart':
                return self._create_radar_chart(param_data, parameters, patients_df)
            elif viz_type == 'heatmap':
                return self._create_patient_heatmap(param_data, parameters, patients_df)
            elif viz_type == 'box_plot':
                return self._create_box_plot(param_data, parameters)
            elif viz_type == 'pca':
                return self._create_pca_plot(param_data, parameters, patients_df)
            else:
                return {"image": None, "description": f"Visualization type '{viz_type}' not supported"}
                
        except Exception as e:
            print(f"Error creating advanced visualization: {e}")
            return {"image": None, "description": f"Error: {str(e)}"}
    
    def _create_scatter_matrix(self, param_data: Dict, parameters: List[str]) -> Dict[str, Any]:
        """Create scatter plot matrix"""
        try:
            import numpy as np
            
            # Prepare data - collect all values for each parameter
            data_dict = {}
            
            # Check if we have any data at all
            has_data = any(param_data.get(p, {}).get('values', []) for p in parameters)
            if not has_data:
                return {"image": None, "description": "No data available for scatter matrix. Please upload patient data with lab test results."}
            
            # Collect all values for each parameter (across all patients)
            for param in parameters:
                if param in param_data and param_data[param]['values']:
                    values = param_data[param]['values']
                    # Filter out NaN and Inf
                    clean_values = [v for v in values if not (np.isnan(v) or np.isinf(v))]
                    if clean_values:
                        data_dict[param] = clean_values
            
            if not data_dict or len(data_dict) < 2:
                return {"image": None, "description": "Need at least 2 parameters with data for scatter matrix"}
            
            # Make all arrays the same length by padding with NaN
            max_len = max(len(v) for v in data_dict.values())
            for param in data_dict:
                current_len = len(data_dict[param])
                if current_len < max_len:
                    data_dict[param] = data_dict[param] + [np.nan] * (max_len - current_len)
            
            df = pd.DataFrame(data_dict)
            
            # Use seaborn pairplot for better scatter plots
            import seaborn as sns
            
            # Create pairplot
            pairplot = sns.pairplot(df, diag_kind='kde', plot_kws={'alpha': 0.6, 's': 50}, 
                                   corner=False, height=2.5)
            pairplot.fig.suptitle('Scatter Plot Matrix - Multi-Parameter Comparison', 
                                 fontsize=16, fontweight='bold', y=1.0)
            plt.tight_layout()
            
            # Convert to base64
            buf = io.BytesIO()
            plt.savefig(buf, format='png', dpi=150, bbox_inches='tight')
            buf.seek(0)
            plt.close()
            img_base64 = base64.b64encode(buf.read()).decode('utf-8')
            
            return {
                "image": f"data:image/png;base64,{img_base64}",
                "description": f"Scatter matrix showing relationships between {len(data_dict)} parameters across {max_len} data points."
            }
        except Exception as e:
            import traceback
            traceback.print_exc()
            return {"image": None, "description": f"Error creating scatter matrix: {str(e)}"}
    
    def _create_parallel_coordinates(self, param_data: Dict, parameters: List[str], patients_df) -> Dict[str, Any]:
        """Create parallel coordinates plot"""
        try:
            from pandas.plotting import parallel_coordinates
            
            # Check if we have any data
            has_data = any(param_data[p]['values'] for p in parameters if p in param_data)
            if not has_data:
                return {"image": None, "description": "No data available for parallel coordinates. Please upload patient data with lab test results."}
            
            # Prepare data - one row per patient
            data_rows = []
            for _, patient in patients_df.iterrows():
                row = {'patient_name': patient['name']}
                for param in parameters:
                    # Get first value for this patient and parameter
                    param_values = param_data[param]['values']
                    param_patients = param_data[param]['patient_ids']
                    if patient['patient_id'] in param_patients:
                        idx = param_patients.index(patient['patient_id'])
                        row[param] = param_values[idx]
                    else:
                        row[param] = None
                if len([v for v in row.values() if v is not None]) > 1:
                    data_rows.append(row)
            
            if len(data_rows) < 2:
                return {"image": None, "description": "Need at least 2 patients with test data for parallel coordinates"}
            
            df = pd.DataFrame(data_rows).dropna()
            
            # Create plot
            fig, ax = plt.subplots(figsize=(14, 8))
            parallel_coordinates(df, 'patient_name', colormap='viridis', alpha=0.7, ax=ax)
            plt.title('Parallel Coordinates - Patient Profiles', fontsize=16, fontweight='bold')
            plt.xlabel('Parameters', fontsize=12)
            plt.ylabel('Values', fontsize=12)
            plt.xticks(rotation=45, ha='right')
            plt.legend(bbox_to_anchor=(1.05, 1), loc='upper left', fontsize=8)
            plt.tight_layout()
            
            buf = io.BytesIO()
            plt.savefig(buf, format='png', dpi=150, bbox_inches='tight')
            buf.seek(0)
            plt.close()
            img_base64 = base64.b64encode(buf.read()).decode('utf-8')
            
            return {
                "image": f"data:image/png;base64,{img_base64}",
                "description": f"Parallel coordinates showing {len(data_rows)} patient profiles across {len(parameters)} parameters."
            }
        except Exception as e:
            return {"image": None, "description": f"Error creating parallel coordinates: {str(e)}"}
    
    def _create_radar_chart(self, param_data: Dict, parameters: List[str], patients_df) -> Dict[str, Any]:
        """Create radar/spider chart"""
        try:
            import numpy as np
            
            # Check if we have any data
            has_data = any(param_data[p]['values'] for p in parameters if p in param_data)
            if not has_data:
                return {"image": None, "description": "No data available for radar chart. Please upload patient data with lab test results."}
            
            # Take first 3 patients for comparison
            patients_to_plot = patients_df.head(3)
            if len(patients_to_plot) == 0:
                return {"image": None, "description": "No patients available for radar chart"}
            
            # Prepare data
            angles = np.linspace(0, 2 * np.pi, len(parameters), endpoint=False).tolist()
            angles += angles[:1]  # Complete the circle
            
            fig, ax = plt.subplots(figsize=(10, 10), subplot_kw=dict(projection='polar'))
            
            colors = ['#3B82F6', '#10B981', '#F59E0B']
            for idx, (_, patient) in enumerate(patients_to_plot.iterrows()):
                values = []
                for param in parameters:
                    param_values = param_data[param]['values']
                    param_patients = param_data[param]['patient_ids']
                    if patient['patient_id'] in param_patients:
                        pidx = param_patients.index(patient['patient_id'])
                        values.append(param_values[pidx])
                    else:
                        values.append(0)
                
                values += values[:1]  # Complete the circle
                ax.plot(angles, values, 'o-', linewidth=2, label=patient['name'], color=colors[idx])
                ax.fill(angles, values, alpha=0.15, color=colors[idx])
            
            ax.set_xticks(angles[:-1])
            ax.set_xticklabels(parameters, size=10)
            ax.set_title('Radar Chart - Patient Comparison', size=16, fontweight='bold', pad=20)
            ax.legend(loc='upper right', bbox_to_anchor=(1.3, 1.1))
            ax.grid(True)
            plt.tight_layout()
            
            buf = io.BytesIO()
            plt.savefig(buf, format='png', dpi=150, bbox_inches='tight')
            buf.seek(0)
            plt.close()
            img_base64 = base64.b64encode(buf.read()).decode('utf-8')
            
            return {
                "image": f"data:image/png;base64,{img_base64}",
                "description": f"Radar chart comparing {len(patients_to_plot)} patients across {len(parameters)} parameters."
            }
        except Exception as e:
            return {"image": None, "description": f"Error creating radar chart: {str(e)}"}
    
    def _create_patient_heatmap(self, param_data: Dict, parameters: List[str], patients_df) -> Dict[str, Any]:
        """Create patient comparison heatmap"""
        try:
            # Check if we have any data
            has_data = any(param_data[p]['values'] for p in parameters if p in param_data)
            if not has_data:
                return {"image": None, "description": "No data available for heatmap. Please upload patient data with lab test results."}
            
            # Prepare matrix: patients x parameters
            matrix_data = []
            patient_names = []
            
            for _, patient in patients_df.iterrows():
                row = []
                for param in parameters:
                    param_values = param_data[param]['values']
                    param_patients = param_data[param]['patient_ids']
                    if patient['patient_id'] in param_patients:
                        idx = param_patients.index(patient['patient_id'])
                        row.append(param_values[idx])
                    else:
                        row.append(np.nan)
                matrix_data.append(row)
                patient_names.append(patient['name'])
            
            df = pd.DataFrame(matrix_data, columns=parameters, index=patient_names)
            
            # Create heatmap
            plt.figure(figsize=(12, 8))
            sns.heatmap(df, annot=True, fmt='.1f', cmap='RdYlGn', center=df.mean().mean(),
                       linewidths=0.5, cbar_kws={'label': 'Parameter Value'})
            plt.title('Patient Comparison Heat Map', fontsize=16, fontweight='bold')
            plt.xlabel('Parameters', fontsize=12)
            plt.ylabel('Patients', fontsize=12)
            plt.tight_layout()
            
            buf = io.BytesIO()
            plt.savefig(buf, format='png', dpi=150, bbox_inches='tight')
            buf.seek(0)
            plt.close()
            img_base64 = base64.b64encode(buf.read()).decode('utf-8')
            
            return {
                "image": f"data:image/png;base64,{img_base64}",
                "description": f"Heat map showing {len(patient_names)} patients across {len(parameters)} parameters."
            }
        except Exception as e:
            return {"image": None, "description": f"Error creating heatmap: {str(e)}"}
    
    def _create_box_plot(self, param_data: Dict, parameters: List[str]) -> Dict[str, Any]:
        """Create box plot for parameter distributions"""
        try:
            # Check if we have any data
            has_data = any(param_data[p]['values'] for p in parameters if p in param_data)
            if not has_data:
                return {"image": None, "description": "No data available for box plot. Please upload patient data with lab test results."}
            
            # Prepare data
            plot_data = []
            labels = []
            for param in parameters:
                if param_data[param]['values']:
                    plot_data.append(param_data[param]['values'])
                    labels.append(param)
            
            if not plot_data:
                return {"image": None, "description": "No data available for box plot. Please select parameters with test data."}
            
            # Create box plot
            fig, ax = plt.subplots(figsize=(12, 6))
            bp = ax.boxplot(plot_data, labels=labels, patch_artist=True, 
                           notch=True, showmeans=True)
            
            # Color boxes
            colors = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899']
            for patch, color in zip(bp['boxes'], colors * (len(plot_data) // len(colors) + 1)):
                patch.set_facecolor(color)
                patch.set_alpha(0.6)
            
            ax.set_title('Box Plot - Parameter Distributions', fontsize=16, fontweight='bold')
            ax.set_xlabel('Parameters', fontsize=12)
            ax.set_ylabel('Values', fontsize=12)
            plt.xticks(rotation=45, ha='right')
            plt.grid(axis='y', alpha=0.3)
            plt.tight_layout()
            
            buf = io.BytesIO()
            plt.savefig(buf, format='png', dpi=150, bbox_inches='tight')
            buf.seek(0)
            plt.close()
            img_base64 = base64.b64encode(buf.read()).decode('utf-8')
            
            return {
                "image": f"data:image/png;base64,{img_base64}",
                "description": f"Box plot showing distributions of {len(parameters)} parameters with median, quartiles, and outliers."
            }
        except Exception as e:
            return {"image": None, "description": f"Error creating box plot: {str(e)}"}
    
    def _create_pca_plot(self, param_data: Dict, parameters: List[str], patients_df) -> Dict[str, Any]:
        """Create PCA plot for dimensionality reduction"""
        try:
            from sklearn.decomposition import PCA
            from sklearn.preprocessing import StandardScaler
            import numpy as np
            
            # Check if we have any data
            has_data = any(param_data[p]['values'] for p in parameters if p in param_data)
            if not has_data:
                return {"image": None, "description": "No data available for PCA plot. Please upload patient data with lab test results."}
            
            # Prepare data matrix
            matrix_data = []
            patient_names = []
            
            for _, patient in patients_df.iterrows():
                row = []
                has_data = False
                for param in parameters:
                    param_values = param_data[param]['values']
                    param_patients = param_data[param]['patient_ids']
                    if patient['patient_id'] in param_patients:
                        idx = param_patients.index(patient['patient_id'])
                        row.append(param_values[idx])
                        has_data = True
                    else:
                        row.append(0)
                if has_data:
                    matrix_data.append(row)
                    patient_names.append(patient['name'])
            
            if len(matrix_data) < 2:
                return {"image": None, "description": "Insufficient data for PCA analysis"}
            
            # Standardize and apply PCA
            X = np.array(matrix_data)
            scaler = StandardScaler()
            X_scaled = scaler.fit_transform(X)
            
            pca = PCA(n_components=2)
            X_pca = pca.fit_transform(X_scaled)
            
            # Create plot
            plt.figure(figsize=(10, 8))
            scatter = plt.scatter(X_pca[:, 0], X_pca[:, 1], c=range(len(patient_names)), 
                                cmap='viridis', s=100, alpha=0.6, edgecolors='black')
            
            # Add labels
            for i, name in enumerate(patient_names):
                plt.annotate(name, (X_pca[i, 0], X_pca[i, 1]), 
                           xytext=(5, 5), textcoords='offset points', fontsize=9)
            
            plt.xlabel(f'PC1 ({pca.explained_variance_ratio_[0]*100:.1f}% variance)', fontsize=12)
            plt.ylabel(f'PC2 ({pca.explained_variance_ratio_[1]*100:.1f}% variance)', fontsize=12)
            plt.title('PCA Plot - Patient Clustering', fontsize=16, fontweight='bold')
            plt.colorbar(scatter, label='Patient Index')
            plt.grid(alpha=0.3)
            plt.tight_layout()
            
            buf = io.BytesIO()
            plt.savefig(buf, format='png', dpi=150, bbox_inches='tight')
            buf.seek(0)
            plt.close()
            img_base64 = base64.b64encode(buf.read()).decode('utf-8')
            
            return {
                "image": f"data:image/png;base64,{img_base64}",
                "description": f"PCA plot showing {len(patient_names)} patients in 2D space. Explains {sum(pca.explained_variance_ratio_)*100:.1f}% of variance."
            }
        except Exception as e:
            return {"image": None, "description": f"Error creating PCA plot: {str(e)}"}



# ═══════════════════════════════════════════════════════════════
# HELPER FUNCTIONS
# ═══════════════════════════════════════════════════════════════

def run_full_analysis(study_id: int, db_connection, parameters: List[str],
                     group_ids: List[int] = None, gemini_api_key: str = None) -> Dict:
    """
    Run complete analysis pipeline
    
    Returns:
        Dictionary with all analytics results
    """
    analytics = StudyAnalytics(db_connection, gemini_api_key)
    
    results = {
        "study_id": study_id,
        "timestamp": datetime.now().isoformat(),
        "parameters": parameters
    }
    
    # Correlation analysis
    if len(parameters) >= 2:
        print("Running correlation analysis...")
        results["correlation"] = analytics.calculate_correlations(study_id, parameters)
    
    # Group comparison
    if group_ids and len(group_ids) >= 2:
        print("Running group comparison...")
        results["group_comparison"] = analytics.compare_groups(study_id, group_ids, parameters)
    
    # Trend analysis
    print("Running trend analysis...")
    results["trends"] = analytics.analyze_trends(study_id, parameters)
    
    # Outlier detection
    print("Detecting outliers...")
    results["outliers"] = {}
    for param in parameters:
        results["outliers"][param] = analytics.detect_outliers(study_id, param)
    
    # AI insights
    if gemini_api_key:
        print("Generating AI insights...")
        results["ai_insights"] = analytics.generate_insights(study_id, results)
    
    return results


if __name__ == "__main__":
    print("✅ Study Analytics Engine loaded!")
