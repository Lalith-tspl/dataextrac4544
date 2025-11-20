"""
═══════════════════════════════════════════════════════════════
MEDICAL DOCUMENT PROCESSING SYSTEM
Process patient blood reports, extract data, store in DB, visualize
Uses: Docling (OCR) + Gemini AI (extraction) + SQLite (storage)
═══════════════════════════════════════════════════════════════
"""

import os
import sys
import json
import sqlite3
from pathlib import Path
from datetime import datetime
from typing import Dict, List, Any, Optional
import re

# Fix Windows symlink issue
os.environ['HF_HUB_DISABLE_SYMLINKS_WARNING'] = '1'
os.environ['HF_HUB_ENABLE_HF_TRANSFER'] = '0'

# Core libraries
import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
import seaborn as sns
from PIL import Image

# PyMuPDF import (handle both old and new versions)
try:
    import fitz  # PyMuPDF (older versions)
except ImportError:
    try:
        import pymupdf as fitz  # PyMuPDF (newer versions)
    except ImportError:
        print("⚠️  PyMuPDF not installed. Install with: pip install PyMuPDF")
        fitz = None

# FastAPI OCR Processor (replaces Docling)
# Import moved to function to avoid circular dependency
# from src.fastapi_ocr_processor import process_file_sync

# Gemini AI
import google.generativeai as genai

# Set visualization style
plt.style.use('seaborn-v0_8-darkgrid')
sns.set_palette("husl")

# Configure Gemini API
GEMINI_API_KEY = "AIzaSyCUAmj0MLm9jfgWIJhxfcToKkdL6sH2n6M"
genai.configure(api_key=GEMINI_API_KEY)

print("✅ Medical Document Processor Initialized!")


# ═══════════════════════════════════════════════════════════════
# 1. DATABASE MANAGER
# ═══════════════════════════════════════════════════════════════

class MedicalDatabase:
    """Manage patient data in SQLite database"""
    
    def __init__(self, db_path: str = "medical_data.db"):
        self.db_path = db_path
        self.conn = None
        self.create_tables()
    
    def get_connection(self):
        """Get thread-safe database connection"""
        # Check if connection exists and is from the same thread
        if self.conn is None:
            self.conn = sqlite3.connect(self.db_path, check_same_thread=False)
        return self.conn
    
    def create_tables(self):
        """Create database tables"""
        conn = self.get_connection()
        cursor = conn.cursor()
        
        # Patients table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS patients (
                patient_id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT,
                age INTEGER,
                gender TEXT,
                contact TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        
        # Blood test results table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS blood_tests (
                test_id INTEGER PRIMARY KEY AUTOINCREMENT,
                patient_id INTEGER,
                test_date DATE,
                hemoglobin REAL,
                wbc_count REAL,
                rbc_count REAL,
                platelet_count REAL,
                glucose REAL,
                cholesterol REAL,
                triglycerides REAL,
                creatinine REAL,
                alt_sgpt REAL,
                ast_sgot REAL,
                uploaded_file TEXT,
                raw_data TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (patient_id) REFERENCES patients (patient_id)
            )
        """)
        
        # Document metadata table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS documents (
                doc_id INTEGER PRIMARY KEY AUTOINCREMENT,
                patient_id INTEGER,
                file_name TEXT,
                file_type TEXT,
                file_path TEXT,
                processed_text TEXT,
                uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (patient_id) REFERENCES patients (patient_id)
            )
        """)
        
        # Dynamic parameters table (flexible key-value storage for any test parameter)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS test_parameters (
                param_id INTEGER PRIMARY KEY AUTOINCREMENT,
                test_id INTEGER,
                parameter_name TEXT,
                normalized_name TEXT,
                value REAL,
                value_text TEXT,
                unit TEXT,
                ref_min REAL,
                ref_max REAL,
                category TEXT,
                raw_name TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (test_id) REFERENCES blood_tests (test_id)
            )
        """)
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_test_parameters_test ON test_parameters(test_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_test_parameters_name ON test_parameters(normalized_name)")
        
        # Document sections table (hierarchical structure storage)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS document_sections (
                section_id INTEGER PRIMARY KEY AUTOINCREMENT,
                doc_id INTEGER,
                parent_section_id INTEGER,
                section_type TEXT,
                section_title TEXT,
                section_level INTEGER,
                section_order INTEGER,
                content_text TEXT,
                page_number INTEGER,
                bbox_x0 REAL,
                bbox_y0 REAL,
                bbox_x1 REAL,
                bbox_y1 REAL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (doc_id) REFERENCES documents (doc_id),
                FOREIGN KEY (parent_section_id) REFERENCES document_sections (section_id)
            )
        """)
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_sections_doc ON document_sections(doc_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_sections_parent ON document_sections(parent_section_id)")
        
        self.conn.commit()
        print(f"✅ Database initialized: {self.db_path}")
    
    def find_patient(self, name: str, age: int, gender: str) -> Optional[int]:
        """Find existing patient by demographics"""
        conn = self.get_connection()
        cursor = conn.cursor()
        
        # Normalize name for comparison
        name = name.strip()
        
        cursor.execute("""
            SELECT patient_id FROM patients 
            WHERE name LIKE ? AND (age = ? OR age IS NULL) AND gender = ?
        """, (f"%{name}%", age, gender))
        
        result = cursor.fetchone()
        return result[0] if result else None

    def insert_patient(self, name: str, age: int, gender: str, contact: str = "") -> int:
        """Insert new patient or return existing if matches"""
        # Check for existing patient first
        existing_id = self.find_patient(name, age, gender)
        if existing_id:
            print(f"✅ Found existing patient: {name} (ID: {existing_id})")
            return existing_id
            
        conn = self.get_connection()
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO patients (name, age, gender, contact)
            VALUES (?, ?, ?, ?)
        """, (name, age, gender, contact))
        conn.commit()
        return cursor.lastrowid
    
    def insert_blood_test(self, patient_id: int, test_data: Dict) -> int:
        """Insert blood test results"""
        conn = self.get_connection()
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO blood_tests (
                patient_id, test_date, hemoglobin, wbc_count, rbc_count,
                platelet_count, glucose, cholesterol, triglycerides,
                creatinine, alt_sgpt, ast_sgot, uploaded_file, raw_data
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            patient_id,
            test_data.get('test_date'),
            test_data.get('hemoglobin'),
            test_data.get('wbc_count'),
            test_data.get('rbc_count'),
            test_data.get('platelet_count'),
            test_data.get('glucose'),
            test_data.get('cholesterol'),
            test_data.get('triglycerides'),
            test_data.get('creatinine'),
            test_data.get('alt_sgpt'),
            test_data.get('ast_sgot'),
            test_data.get('uploaded_file', ''),
            json.dumps(test_data.get('raw_data', {}))
        ))
        conn.commit()
        return cursor.lastrowid
    
    def insert_document(self, patient_id: int, file_name: str, file_type: str, 
                       file_path: str, processed_text: str) -> int:
        """Insert document metadata"""
        conn = self.get_connection()
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO documents (patient_id, file_name, file_type, file_path, processed_text)
            VALUES (?, ?, ?, ?, ?)
        """, (patient_id, file_name, file_type, file_path, processed_text))
        conn.commit()
        return cursor.lastrowid
    
    def get_all_patients(self) -> pd.DataFrame:
        """Get all patients"""
        conn = self.get_connection()
        return pd.read_sql_query("SELECT * FROM patients", conn)
    
    def get_patient_tests(self, patient_id: int) -> pd.DataFrame:
        """Get all tests for a patient"""
        conn = self.get_connection()
        return pd.read_sql_query(
            "SELECT * FROM blood_tests WHERE patient_id = ?", 
            conn, 
            params=(patient_id,)
        )
    
    def get_all_tests(self) -> pd.DataFrame:
        """Get all blood tests"""
        conn = self.get_connection()
        return pd.read_sql_query("SELECT * FROM blood_tests", conn)
    
    # ===== Dynamic parameter helpers =====
    def insert_test_parameter(self, test_id: int, parameter_name: str, normalized_name: str,
                              value: Optional[float], unit: Optional[str] = None,
                              ref_min: Optional[float] = None, ref_max: Optional[float] = None,
                              category: Optional[str] = None, raw_name: Optional[str] = None,
                              value_text: Optional[str] = None) -> int:
        conn = self.get_connection()
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO test_parameters (
                test_id, parameter_name, normalized_name, value, value_text, unit, ref_min, ref_max, category, raw_name
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (test_id, parameter_name, normalized_name, value, value_text, unit, ref_min, ref_max, category, raw_name)
        )
        conn.commit()
        return cursor.lastrowid
    
    def bulk_insert_test_parameters(self, test_id: int, params: List[Dict[str, Any]]):
        if not params:
            return
        conn = self.get_connection()
        cursor = conn.cursor()
        cursor.executemany(
            """
            INSERT INTO test_parameters (
                test_id, parameter_name, normalized_name, value, value_text, unit, ref_min, ref_max, category, raw_name
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [(
                test_id,
                p.get('parameter_name'), p.get('normalized_name'), p.get('value'), p.get('value_text'),
                p.get('unit'), p.get('ref_min'), p.get('ref_max'), p.get('category'), p.get('raw_name')
            ) for p in params]
        )
        conn.commit()
    
    def get_patient_parameters_long(self, patient_id: int) -> pd.DataFrame:
        """Return long-form parameters for a patient (one row per parameter per test)."""
        conn = self.get_connection()
        query = """
            SELECT bt.test_id, bt.patient_id, bt.test_date,
                   tp.parameter_name, tp.normalized_name, tp.value, tp.value_text, tp.unit,
                   tp.ref_min, tp.ref_max, tp.category
            FROM test_parameters tp
            JOIN blood_tests bt ON bt.test_id = tp.test_id
            WHERE bt.patient_id = ?
            ORDER BY bt.test_date, tp.normalized_name
        """
        return pd.read_sql_query(query, conn, params=(patient_id,))
    
    def get_patient_parameters_wide(self, patient_id: int) -> pd.DataFrame:
        """Return pivoted parameters for a patient (columns = normalized_name)."""
        long_df = self.get_patient_parameters_long(patient_id)
        if long_df.empty:
            return pd.DataFrame(columns=['test_id', 'test_date'])
        pivot = long_df.pivot_table(index=['test_id', 'test_date'],
                                    columns='normalized_name', values='value', aggfunc='last').reset_index()
        # Flatten columns
        pivot.columns.name = None
        return pivot

    def has_dynamic_params(self, patient_id: int) -> bool:
        conn = self.get_connection()
        cur = conn.cursor()
        row = cur.execute(
            "SELECT 1 FROM test_parameters tp JOIN blood_tests bt ON bt.test_id = tp.test_id WHERE bt.patient_id = ? LIMIT 1",
            (patient_id,)
        ).fetchone()
        return row is not None

    def backfill_dynamic_params_for_patient(self, patient_id: int):
        """Populate test_parameters from existing blood_tests numeric columns for a patient."""
        conn = self.get_connection()
        bt = pd.read_sql_query("SELECT * FROM blood_tests WHERE patient_id = ? ORDER BY test_date", conn, params=(patient_id,))
        if bt.empty:
            return
        reserved = {'test_id','patient_id','test_date','uploaded_file','raw_data','created_at'}
        numeric_cols = [c for c in bt.columns if c not in reserved]
        for _, row in bt.iterrows():
            test_id = int(row['test_id'])
            to_insert = []
            for col in numeric_cols:
                val = row.get(col)
                if val is None or (isinstance(val, float) and pd.isna(val)):
                    continue
                try:
                    v = float(val)
                except Exception:
                    continue
                to_insert.append({
                    'parameter_name': col,
                    'normalized_name': col,
                    'value': v,
                    'value_text': None,
                    'unit': None,
                    'ref_min': None,
                    'ref_max': None,
                    'category': None,
                    'raw_name': col
                })
            self.bulk_insert_test_parameters(test_id, to_insert)
    
    def insert_document_section(self, doc_id: int, section_data: Dict) -> int:
        """Insert a document section with hierarchy"""
        conn = self.get_connection()
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO document_sections (
                doc_id, parent_section_id, section_type, section_title,
                section_level, section_order, content_text, page_number,
                bbox_x0, bbox_y0, bbox_x1, bbox_y1
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            doc_id,
            section_data.get('parent_section_id'),
            section_data.get('section_type', 'text'),
            section_data.get('section_title', ''),
            section_data.get('section_level', 0),
            section_data.get('section_order', 0),
            section_data.get('content_text', ''),
            section_data.get('page_number'),
            section_data.get('bbox_x0'),
            section_data.get('bbox_y0'),
            section_data.get('bbox_x1'),
            section_data.get('bbox_y1')
        ))
        conn.commit()
        return cursor.lastrowid
    
    def bulk_insert_document_sections(self, doc_id: int, sections: List[Dict]):
        """Bulk insert document sections"""
        if not sections:
            return
        conn = self.get_connection()
        cursor = conn.cursor()
        cursor.executemany(
            """
            INSERT INTO document_sections (
                doc_id, parent_section_id, section_type, section_title,
                section_level, section_order, content_text, page_number,
                bbox_x0, bbox_y0, bbox_x1, bbox_y1
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [(doc_id,
              s.get('parent_section_id'), s.get('section_type', 'text'), s.get('section_title', ''),
              s.get('section_level', 0), s.get('section_order', 0), s.get('content_text', ''),
              s.get('page_number'), s.get('bbox_x0'), s.get('bbox_y0'), s.get('bbox_x1'), s.get('bbox_y1')
            ) for s in sections]
        )
        conn.commit()
    
    def get_document_sections(self, doc_id: int) -> pd.DataFrame:
        """Get all sections for a document in hierarchical order"""
        conn = self.get_connection()
        query = """
            SELECT section_id, doc_id, parent_section_id, section_type, section_title,
                   section_level, section_order, content_text, page_number,
                   bbox_x0, bbox_y0, bbox_x1, bbox_y1
            FROM document_sections
            WHERE doc_id = ?
            ORDER BY section_order, section_level
        """
        return pd.read_sql_query(query, conn, params=(doc_id,))
    
    def get_section_hierarchy(self, doc_id: int) -> List[Dict]:
        """Get document sections as a hierarchical tree structure"""
        sections_df = self.get_document_sections(doc_id)
        if sections_df.empty:
            return []
        
        # Build a map of sections by ID
        sections_map = {}
        for _, row in sections_df.iterrows():
            section = row.to_dict()
            section['children'] = []
            sections_map[section['section_id']] = section
        
        # Build hierarchy
        root_sections = []
        for section_id, section in sections_map.items():
            parent_id = section.get('parent_section_id')
            if parent_id and parent_id in sections_map:
                sections_map[parent_id]['children'].append(section)
            else:
                root_sections.append(section)
        
        return root_sections
    
    def get_patient_parameters(self, patient_id: int) -> pd.DataFrame:
        """
        Get all parameters for a patient (alias for get_patient_parameters_long)
        Returns long-form DataFrame with one row per parameter per test
        """
        return self.get_patient_parameters_long(patient_id)
    
    def close(self):
        """Close database connection"""
        if self.conn:
            self.conn.close()


# ═══════════════════════════════════════════════════════════════
# 2. DOCUMENT PROCESSOR (OCR with FastAPI Processor)
# ═══════════════════════════════════════════════════════════════

class DocumentProcessor:
    """Process documents with OCR using FastAPI OCR Processor"""
    
    def __init__(self):
        print("🔧 Initializing FastAPI OCR Processor...")
        print("✅ FastAPI OCR ready!")
    
    def process_document(self, file_path: str) -> Dict[str, Any]:
        """
        Process document and extract text with OCR
        
        Args:
            file_path: Path to document (PDF, image, etc.)
            
        Returns:
            Dictionary with extracted text and metadata
        """
        print(f"\n📄 Processing: {os.path.basename(file_path)}")
        
        if not os.path.exists(file_path):
            return {'error': 'File not found', 'text': '', 'success': False}
        
        try:
            # Use FastAPI OCR processor (lazy import to avoid circular dependency)
            from src.fastapi_ocr_processor import process_file_sync
            result = process_file_sync(file_path, force_ocr=True)
            
            if result['success']:
                print(f"✅ Extracted {len(result['text'])} characters, {len(result['tables'])} tables, {len(result['sections'])} sections")
            else:
                print(f"⚠️  Processing completed with warnings: {result.get('error', 'Unknown error')}")
            
            return result
            
        except Exception as e:
            print(f"⚠️  FastAPI OCR failed, using PyMuPDF fallback: {e}")
            return self._fallback_processing(file_path)
    
    def _fallback_processing(self, file_path: str) -> Dict[str, Any]:
        """Fallback using PyMuPDF for PDFs"""
        try:
            if fitz is None:
                return {'error': 'PyMuPDF not installed', 'text': '', 'success': False}
            
            doc = fitz.open(file_path)
            text_parts = []
            
            for page_num in range(len(doc)):
                page = doc[page_num]
                text = page.get_text()
                if text.strip():
                    text_parts.append(text)
            
            full_text = "\n\n".join(text_parts)
            num_pages = len(doc)
            doc.close()
            
            return {
                'text': full_text,
                'num_pages': num_pages,
                'tables': [],
                'sections': [],
                'success': True,
                'method': 'fallback'
            }
            
        except Exception as e:
            print(f"❌ Processing failed: {e}")
            return {'error': str(e), 'text': '', 'success': False}


# ═══════════════════════════════════════════════════════════════
# 3. AI EXTRACTOR (Gemini)
# ═══════════════════════════════════════════════════════════════

class MedicalDataExtractor:
    """Extract structured medical data using Gemini AI"""
    
    def __init__(self, api_key: str):
        genai.configure(api_key=api_key)
        # Use gemini-2.5-flash (latest stable model with higher quota)
        self.model = genai.GenerativeModel('gemini-2.5-flash')
        print("✅ Gemini AI ready for extraction!")
    
    def extract_patient_info(self, text: str) -> Dict[str, Any]:
        """
        Extract patient information from text using Gemini - DYNAMIC EXTRACTION
        
        Args:
            text: Raw text from document
            
        Returns:
            Structured patient data with ALL parameters found in document
        """
        prompt = f"""
You are a medical data extraction AI. Extract ALL patient information and medical test results from the following document.

DOCUMENT TEXT:
{text}

Extract the following information and return as JSON:

{{
    "patient_info": {{
        "name": "patient name",
        "age": age as integer,
        "gender": "M/F/Other",
        "contact": "phone or email if available"
    }},
    "test_info": {{
        "test_date": "YYYY-MM-DD",
        "lab_name": "laboratory name"
    }},
    "blood_test_results": {{
        // Extract ALL test parameters found in the document
        // Include parameter name, value, unit, and reference range if available
        // Common examples: hemoglobin, wbc_count, rbc_count, platelet_count, glucose, 
        // cholesterol, triglycerides, creatinine, alt_sgpt, ast_sgot, bilirubin, etc.
        // But DON'T limit to these - extract EVERYTHING you find
    }},
    "all_parameters": [
        // List of ALL parameters with detailed information
        {{
            "parameter_name": "exact name from document",
            "normalized_name": "standardized lowercase name with underscores",
            "value": numeric value only (null if text),
            "value_text": "original text value (e.g. 'Normal', 'Positive', 'Absent', '12.5')",
            "unit": "unit of measurement",
            "ref_min": minimum reference value (number),
            "ref_max": maximum reference value (number),
            "category": "Hematology/Kidney Function/Liver Function/Thyroid/Metabolic/Lipid Profile/Other",
            "raw_name": "original parameter name from document"
        }}
    ],
    "test_date": "YYYY-MM-DD (date of report/collection)",
    "abnormal_values": ["list of any abnormal findings"],
    "recommendations": ["list of recommendations if any"]
}}

CRITICAL INSTRUCTIONS:
1. Extract EVERY single test parameter you find - don't skip any
2. For each parameter, extract: name, value, unit, reference range
3. Categorize parameters using ONLY these categories:
   - "Hematology" (Hemoglobin, RBC, WBC, Platelets, Hematocrit, MCV, MCH, MCHC, Peripheral Smear, etc.)
   - "Kidney Function" (Creatinine, Urea, BUN, eGFR, Uric Acid, etc.)
   - "Liver Function" (ALT, AST, ALP, Bilirubin, GGT, Albumin, etc.)
   - "Thyroid" (TSH, T3, T4, Free T3, Free T4, etc.)
   - "Metabolic" (Glucose, HbA1c, Fasting Sugar, Random Sugar, etc.)
   - "Lipid Profile" (Cholesterol, Triglycerides, HDL, LDL, VLDL, etc.)
   - "Other" (for anything that doesn't fit above categories)
4. Extract numeric values into "value" field. If result is TEXT (e.g. "Normal", "Absent"), set "value" to null.
5. ALWAYS put the original result string into "value_text" (whether it's a number or text).
6. Extract the "Report Date", "Collection Date", or "Date" as "test_date".
7. Keep units in separate "unit" field
8. Use null for missing values
9. Be thorough and accurate
10. Return valid JSON only

EXAMPLE of what to extract:
- Hemoglobin: 13.5 g/dL (ref: 12-16) → {{"parameter_name": "Hemoglobin", "normalized_name": "hemoglobin", "value": 13.5, "value_text": "13.5", "unit": "g/dL", "ref_min": 12, "ref_max": 16, "category": "Hematology"}}
- RBCs (Peripheral Smear): Normal → {{"parameter_name": "RBCs", "normalized_name": "rbcs", "value": null, "value_text": "Normal", "unit": null, "category": "Hematology"}}
- Creatinine: 1.0 mg/dL (ref: 0.6-1.2) → {{"parameter_name": "Creatinine", "normalized_name": "creatinine", "value": 1.0, "value_text": "1.0", "unit": "mg/dL", "ref_min": 0.6, "ref_max": 1.2, "category": "Kidney Function"}}
"""
        
        try:
            print("🤖 Analyzing with Gemini AI...")
            response = self.model.generate_content(prompt)
            
            # Extract JSON from response
            response_text = response.text.strip()
            
            # Debug: Show AI response
            print(f"📥 AI Response length: {len(response_text)} characters")
            
            # Remove markdown code blocks if present
            if response_text.startswith('```json'):
                response_text = response_text.split('```json')[1].split('```')[0].strip()
            elif response_text.startswith('```'):
                response_text = response_text.split('```')[1].split('```')[0].strip()
            
            # Parse JSON
            extracted_data = json.loads(response_text)
            
            # Validate extracted data
            patient_name = extracted_data.get('patient_info', {}).get('name', '')
            if not patient_name or patient_name.lower() in ['unknown', 'n/a', 'na', '']:
                print("⚠️  Warning: Patient name not found in document")
            
            test_results = extracted_data.get('blood_test_results', {})
            valid_results = [v for v in test_results.values() if v is not None and v != '']
            
            if len(valid_results) == 0:
                print("⚠️  Warning: No blood test values extracted!")
                print("📄 Document might not be a blood test report")
            else:
                print(f"✅ Data extracted successfully! ({len(valid_results)} test values found)")
            
            return extracted_data
            
        except Exception as e:
            print(f"⚠️  AI extraction error: {e}")
            print(f"\n📄 Extracted text from document:")
            print("="*60)
            print(text[:1000] if len(text) > 1000 else text)  # Show first 1000 chars
            if len(text) > 1000:
                print("\n... (text truncated)")
            print("="*60)
            
            # Return empty structure
            return {
                'patient_info': {},
                'test_info': {},
                'blood_test_results': {},
                'abnormal_values': [],
                'recommendations': []
            }
    
    def extract_from_multiple_documents(self, documents: List[str]) -> List[Dict]:
        """
        Extract data from multiple documents
        
        Args:
            documents: List of document texts
            
        Returns:
            List of extracted data dictionaries
        """
        results = []
        
        for i, doc_text in enumerate(documents, 1):
            print(f"\n📋 Processing document {i}/{len(documents)}...")
            extracted = self.extract_patient_info(doc_text)
            results.append(extracted)
        
        return results


# ═══════════════════════════════════════════════════════════════
# 4. VISUALIZATION ENGINE
# ═══════════════════════════════════════════════════════════════

class MedicalVisualizer:
    """Create beautiful medical data visualizations"""
    
    @staticmethod
    def create_patient_dashboard(db: MedicalDatabase, patient_id: int):
        """Create comprehensive dashboard for a patient"""
        
        # Get patient info
        conn = db.get_connection()
        patient = conn.execute(
            "SELECT * FROM patients WHERE patient_id = ?", (patient_id,)
        ).fetchone()
        
        if not patient:
            print("❌ Patient not found")
            return
        
        # Get all tests
        tests_df = db.get_patient_tests(patient_id)
        
        if tests_df.empty:
            print("❌ No test data found for this patient")
            return
        
        # Create dashboard
        fig = plt.figure(figsize=(20, 12))
        gs = fig.add_gridspec(3, 3, hspace=0.3, wspace=0.3)
        
        # Patient Info
        ax_info = fig.add_subplot(gs[0, 0])
        ax_info.axis('off')
        info_text = f"""
PATIENT INFORMATION
━━━━━━━━━━━━━━━━━━━━━
Name: {patient[1]}
Age: {patient[2]} years
Gender: {patient[3]}
Total Tests: {len(tests_df)}
        """
        ax_info.text(0.1, 0.5, info_text, fontsize=12, fontfamily='monospace',
                    verticalalignment='center', bbox=dict(boxstyle='round', 
                    facecolor='lightblue', alpha=0.5))
        
        # Hemoglobin trend
        ax1 = fig.add_subplot(gs[0, 1:])
        if 'hemoglobin' in tests_df.columns:
            hb_data = tests_df['hemoglobin'].dropna()
            if not hb_data.empty:
                ax1.plot(range(len(hb_data)), hb_data, marker='o', linewidth=2, 
                        markersize=8, color='#E74C3C')
                ax1.axhline(y=13.5, color='green', linestyle='--', label='Normal Range', alpha=0.5)
                ax1.axhline(y=17.5, color='green', linestyle='--', alpha=0.5)
                ax1.fill_between(range(len(hb_data)), 13.5, 17.5, alpha=0.1, color='green')
                ax1.set_xlabel('Test Number')
                ax1.set_ylabel('Hemoglobin (g/dL)')
                ax1.set_title('Hemoglobin Trend', fontweight='bold', fontsize=14)
                ax1.legend()
                ax1.grid(alpha=0.3)
        
        # Blood counts comparison
        ax2 = fig.add_subplot(gs[1, 0])
        blood_params = ['wbc_count', 'rbc_count', 'platelet_count']
        latest_test = tests_df.iloc[-1]
        values = [latest_test.get(p, 0) for p in blood_params]
        labels = ['WBC\n(×10³/μL)', 'RBC\n(×10⁶/μL)', 'Platelets\n(×10³/μL)']
        
        colors = ['#3498DB', '#E74C3C', '#F39C12']
        bars = ax2.bar(labels, values, color=colors, alpha=0.7, edgecolor='black', linewidth=2)
        ax2.set_ylabel('Count')
        ax2.set_title('Latest Blood Cell Counts', fontweight='bold', fontsize=14)
        ax2.grid(axis='y', alpha=0.3)
        
        for bar, val in zip(bars, values):
            height = bar.get_height()
            ax2.text(bar.get_x() + bar.get_width()/2., height,
                    f'{val:.2f}', ha='center', va='bottom', fontweight='bold')
        
        # Glucose trend
        ax3 = fig.add_subplot(gs[1, 1])
        if 'glucose' in tests_df.columns:
            glucose_data = tests_df['glucose'].dropna()
            if not glucose_data.empty:
                ax3.plot(range(len(glucose_data)), glucose_data, marker='s', 
                        linewidth=2, markersize=8, color='#9B59B6')
                ax3.axhline(y=100, color='orange', linestyle='--', label='Upper Normal', alpha=0.7)
                ax3.fill_between(range(len(glucose_data)), 0, 100, alpha=0.1, color='green')
                ax3.set_xlabel('Test Number')
                ax3.set_ylabel('Glucose (mg/dL)')
                ax3.set_title('Fasting Glucose Trend', fontweight='bold', fontsize=14)
                ax3.legend()
                ax3.grid(alpha=0.3)
        
        # Lipid profile
        ax4 = fig.add_subplot(gs[1, 2])
        lipid_params = ['cholesterol', 'triglycerides']
        lipid_values = [latest_test.get(p, 0) for p in lipid_params]
        lipid_labels = ['Cholesterol', 'Triglycerides']
        
        colors4 = ['#1ABC9C', '#E67E22']
        bars4 = ax4.barh(lipid_labels, lipid_values, color=colors4, alpha=0.7, 
                         edgecolor='black', linewidth=2)
        ax4.set_xlabel('mg/dL')
        ax4.set_title('Latest Lipid Profile', fontweight='bold', fontsize=14)
        ax4.grid(axis='x', alpha=0.3)
        
        for bar, val in zip(bars4, lipid_values):
            width = bar.get_width()
            ax4.text(width, bar.get_y() + bar.get_height()/2.,
                    f' {val:.1f}', va='center', fontweight='bold')
        
        # Liver function
        ax5 = fig.add_subplot(gs[2, 0])
        liver_params = ['alt_sgpt', 'ast_sgot']
        liver_values = [latest_test.get(p, 0) for p in liver_params]
        liver_labels = ['ALT/SGPT', 'AST/SGOT']
        
        colors5 = ['#E74C3C', '#F39C12']
        bars5 = ax5.bar(liver_labels, liver_values, color=colors5, alpha=0.7, 
                       edgecolor='black', linewidth=2)
        ax5.set_ylabel('U/L')
        ax5.set_title('Latest Liver Function', fontweight='bold', fontsize=14)
        ax5.axhline(y=40, color='green', linestyle='--', label='Normal Limit', alpha=0.5)
        ax5.legend()
        ax5.grid(axis='y', alpha=0.3)
        
        for bar, val in zip(bars5, liver_values):
            height = bar.get_height()
            ax5.text(bar.get_x() + bar.get_width()/2., height,
                    f'{val:.1f}', ha='center', va='bottom', fontweight='bold')
        
        # All parameters heatmap
        ax6 = fig.add_subplot(gs[2, 1:])
        
        # Select numeric columns
        numeric_cols = ['hemoglobin', 'wbc_count', 'rbc_count', 'platelet_count', 
                       'glucose', 'cholesterol', 'triglycerides', 'creatinine', 
                       'alt_sgpt', 'ast_sgot']
        
        heatmap_data = tests_df[numeric_cols].T
        
        # Normalize for better visualization
        from sklearn.preprocessing import StandardScaler
        scaler = StandardScaler()
        normalized_data = scaler.fit_transform(heatmap_data.T).T
        
        sns.heatmap(normalized_data, cmap='RdYlGn_r', center=0, 
                   yticklabels=['Hb', 'WBC', 'RBC', 'Plt', 'Gluc', 'Chol', 
                               'Trig', 'Creat', 'ALT', 'AST'],
                   xticklabels=[f'T{i+1}' for i in range(len(tests_df))],
                   cbar_kws={'label': 'Deviation from Mean'},
                   linewidths=1, linecolor='white', ax=ax6)
        ax6.set_title('Parameter Trends Across Tests (Normalized)', 
                     fontweight='bold', fontsize=14)
        ax6.set_xlabel('Test Number')
        
        plt.suptitle(f'Medical Dashboard - {patient[1]} (ID: {patient_id})', 
                    fontsize=18, fontweight='bold', y=0.995)
        
        plt.tight_layout()
        plt.show()
        
        print(f"\n✅ Dashboard created for {patient[1]}")
        
        # Generate patient summary after dashboard
        MedicalVisualizer.generate_patient_summary(db, patient_id)
        
        # Show follow-up recommendations
        MedicalVisualizer.generate_followup_recommendations(db, patient_id)
        
        # Offer follow-up chat with AI doctor
        print(f"\n💬 Would you like to start a follow-up chat with AI Doctor about {patient[1]}?")
        print("   This allows you to ask specific questions about the patient's case.")
        response = input("   Start chat? (y/n): ").strip().lower()
        
        if response in ['y', 'yes', '1']:
            # Need to get the Gemini model - we'll need to pass it from the pipeline
            print("   Starting AI Doctor chat...")
            # This will be called from the pipeline with the model
            return True  # Signal to start chat
        else:
            print("   Chat skipped. You can start it later if needed.")
            return False
    
    @staticmethod
    def create_population_analysis(db: MedicalDatabase):
        """Analyze patterns across all patients"""
        
        tests_df = db.get_all_tests()
        patients_df = db.get_all_patients()
        
        if tests_df.empty:
            print("❌ No data available")
            return
        
        # Merge patient info
        data = tests_df.merge(patients_df, on='patient_id', how='left')
        
        fig = plt.figure(figsize=(20, 10))
        gs = fig.add_gridspec(2, 3, hspace=0.3, wspace=0.3)
        
        # 1. Age distribution
        ax1 = fig.add_subplot(gs[0, 0])
        ax1.hist(data['age'].dropna(), bins=15, color='#3498DB', 
                alpha=0.7, edgecolor='black')
        ax1.set_xlabel('Age (years)')
        ax1.set_ylabel('Number of Patients')
        ax1.set_title('Age Distribution', fontweight='bold')
        ax1.grid(alpha=0.3)
        
        # 2. Gender distribution
        ax2 = fig.add_subplot(gs[0, 1])
        gender_counts = data['gender'].value_counts()
        colors_gender = ['#E74C3C', '#3498DB', '#95A5A6']
        ax2.pie(gender_counts.values, labels=gender_counts.index, autopct='%1.1f%%',
               colors=colors_gender, startangle=90, explode=[0.1]*len(gender_counts))
        ax2.set_title('Gender Distribution', fontweight='bold')
        
        # 3. Hemoglobin distribution
        ax3 = fig.add_subplot(gs[0, 2])
        hb_data = data['hemoglobin'].dropna()
        ax3.hist(hb_data, bins=20, color='#E74C3C', alpha=0.7, edgecolor='black')
        ax3.axvline(hb_data.mean(), color='blue', linestyle='--', 
                   linewidth=2, label=f'Mean: {hb_data.mean():.2f}')
        ax3.set_xlabel('Hemoglobin (g/dL)')
        ax3.set_ylabel('Frequency')
        ax3.set_title('Hemoglobin Distribution', fontweight='bold')
        ax3.legend()
        ax3.grid(alpha=0.3)
        
        # 4. Glucose vs Age scatter
        ax4 = fig.add_subplot(gs[1, 0])
        scatter_data = data[['age', 'glucose']].dropna()
        scatter = ax4.scatter(scatter_data['age'], scatter_data['glucose'], 
                            c=scatter_data['glucose'], cmap='RdYlGn_r',
                            s=100, alpha=0.6, edgecolors='black')
        ax4.set_xlabel('Age (years)')
        ax4.set_ylabel('Glucose (mg/dL)')
        ax4.set_title('Glucose vs Age', fontweight='bold')
        plt.colorbar(scatter, ax=ax4, label='Glucose Level')
        ax4.grid(alpha=0.3)
        
        # 5. Abnormal values count
        ax5 = fig.add_subplot(gs[1, 1])
        
        # Define normal ranges
        abnormal_counts = {
            'High Glucose': (data['glucose'] > 100).sum(),
            'High Cholesterol': (data['cholesterol'] > 200).sum(),
            'Low Hemoglobin': (data['hemoglobin'] < 12).sum(),
            'High Triglycerides': (data['triglycerides'] > 150).sum()
        }
        
        bars5 = ax5.barh(list(abnormal_counts.keys()), list(abnormal_counts.values()),
                        color=['#E74C3C', '#F39C12', '#9B59B6', '#E67E22'],
                        alpha=0.7, edgecolor='black', linewidth=2)
        ax5.set_xlabel('Number of Patients')
        ax5.set_title('Abnormal Values Detected', fontweight='bold')
        ax5.grid(axis='x', alpha=0.3)
        
        for bar, val in zip(bars5, abnormal_counts.values()):
            width = bar.get_width()
            ax5.text(width, bar.get_y() + bar.get_height()/2.,
                    f' {int(val)}', va='center', fontweight='bold')
        
        # 6. Correlation heatmap
        ax6 = fig.add_subplot(gs[1, 2])
        
        numeric_cols = ['age', 'hemoglobin', 'glucose', 'cholesterol', 'triglycerides']
        corr_data = data[numeric_cols].corr()
        
        sns.heatmap(corr_data, annot=True, fmt='.2f', cmap='coolwarm', 
                   center=0, square=True, linewidths=1, ax=ax6,
                   cbar_kws={'label': 'Correlation'})
        ax6.set_title('Parameter Correlations', fontweight='bold')
        
        plt.suptitle(f'Population Analysis - {len(patients_df)} Patients, {len(tests_df)} Tests', 
                    fontsize=18, fontweight='bold', y=0.995)
        
        plt.tight_layout()
        plt.show()
        
        print(f"\n✅ Population analysis complete!")
    
    @staticmethod
    def generate_medical_summary(patient_data: Dict, blood_test_data: Dict, all_parameters: List[Dict] = None) -> str:
        """Generate a comprehensive medical summary report"""
        
        # Analyze parameters
        normal_params = []
        abnormal_high = []
        abnormal_low = []
        critical_params = []
        
        if all_parameters:
            # Use all_parameters with their reference ranges
            for param in all_parameters:
                param_name = param.get('normalized_name') or param.get('parameter_name', '')
                value = param.get('value')
                ref_min = param.get('ref_min')
                ref_max = param.get('ref_max')
                unit = param.get('unit', '')
                
                if value is None or ref_min is None or ref_max is None:
                    continue
                
                try:
                    numeric_value = float(value)
                    ref_min_num = float(ref_min)
                    ref_max_num = float(ref_max)
                    
                    ref = {'min': ref_min_num, 'max': ref_max_num, 'unit': unit}
                    
                    if numeric_value < ref_min_num:
                        abnormal_low.append((param_name, numeric_value, ref))
                    elif numeric_value > ref_max_num:
                        abnormal_high.append((param_name, numeric_value, ref))
                    else:
                        normal_params.append((param_name, numeric_value, ref))
                except (ValueError, TypeError):
                    continue
        
        # Build summary
        summary = []
        summary.append("\n" + "="*70)
        summary.append("📋 MEDICAL SUMMARY REPORT")
        summary.append("="*70)
        
        # Patient info
        patient_name = patient_data.get('name', 'Unknown')
        patient_age = patient_data.get('age', 'Unknown')
        patient_gender = patient_data.get('gender', 'Unknown')
        
        summary.append(f"\n👤 Patient: {patient_name}")
        summary.append(f"   Age: {patient_age} years | Gender: {patient_gender}")
        
        # Overall assessment
        total_params = len(normal_params) + len(abnormal_high) + len(abnormal_low)
        
        if total_params == 0:
            summary.append("\n⚠️  No blood test parameters found")
            return "\n".join(summary)
        
        summary.append(f"\n📊 Test Parameters Analyzed: {total_params}")
        
        # Critical findings first
        if critical_params:
            summary.append("\n🚨 CRITICAL FINDINGS:")
            summary.append("   " + "-"*60)
            for param, value, status, ref in critical_params:
                param_name = param.replace('_', ' ').title()
                summary.append(f"   ⚠️  {param_name}: {value} {ref['unit']} - CRITICALLY {status}")
                summary.append(f"       Normal range: {ref['min']}-{ref['max']} {ref['unit']}")
        
        # Abnormal high values
        if abnormal_high:
            summary.append("\n🔺 ELEVATED VALUES:")
            summary.append("   " + "-"*60)
            for param, value, ref in abnormal_high:
                param_name = param.replace('_', ' ').title()
                summary.append(f"   ⬆️  {param_name}: {value} {ref['unit']} (Normal: <{ref['max']} {ref['unit']})")
        
        # Abnormal low values
        if abnormal_low:
            summary.append("\n🔻 DECREASED VALUES:")
            summary.append("   " + "-"*60)
            for param, value, ref in abnormal_low:
                param_name = param.replace('_', ' ').title()
                summary.append(f"   ⬇️  {param_name}: {value} {ref['unit']} (Normal: >{ref['min']} {ref['unit']})")
        
        # Normal values summary
        if normal_params:
            summary.append(f"\n✅ NORMAL VALUES: {len(normal_params)} parameters within normal range")
            summary.append("   " + "-"*60)
            for param, value, ref in normal_params[:5]:  # Show first 5
                param_name = param.replace('_', ' ').title()
                summary.append(f"   ✓  {param_name}: {value} {ref['unit']}")
            if len(normal_params) > 5:
                summary.append(f"   ... and {len(normal_params) - 5} more")
        
        # Overall health status
        summary.append("\n" + "="*70)
        summary.append("🏥 OVERALL ASSESSMENT:")
        summary.append("="*70)
        
        abnormal_count = len(abnormal_high) + len(abnormal_low)
        
        if critical_params:
            summary.append("🚨 STATUS: REQUIRES IMMEDIATE ATTENTION")
            summary.append(f"   {len(critical_params)} critical finding(s) detected")
            summary.append("   ⚠️  Recommend immediate medical consultation")
        elif abnormal_count == 0:
            summary.append("✅ STATUS: HEALTHY")
            summary.append("   All parameters within normal limits")
            summary.append("   🎉 Keep up the good lifestyle!")
        elif abnormal_count <= 2:
            summary.append("⚠️  STATUS: MINOR ABNORMALITIES")
            summary.append(f"   {abnormal_count} parameter(s) outside normal range")
            summary.append("   💡 Recommend lifestyle modifications and follow-up")
        else:
            summary.append("⚠️  STATUS: MULTIPLE ABNORMALITIES")
            summary.append(f"   {abnormal_count} parameter(s) outside normal range")
            summary.append("   🩺 Recommend medical consultation")
        
        # Recommendations
        summary.append("\n💊 RECOMMENDATIONS:")
        summary.append("-"*70)
        
        recommendations = []
        
        # Specific recommendations based on findings
        if any('glucose' in str(p[0]) for p in abnormal_high):
            recommendations.append("• Monitor blood sugar levels - possible diabetes risk")
            recommendations.append("• Reduce sugar and carbohydrate intake")
        
        if any('cholesterol' in str(p[0]) or 'ldl' in str(p[0]) for p in abnormal_high):
            recommendations.append("• Follow heart-healthy diet - reduce saturated fats")
            recommendations.append("• Increase physical activity (30 min/day)")
        
        if any('triglycerides' in str(p[0]) for p in abnormal_high):
            recommendations.append("• Limit alcohol consumption")
            recommendations.append("• Reduce refined carbohydrates")
        
        if any('hemoglobin' in str(p[0]) for p in abnormal_low):
            recommendations.append("• Increase iron-rich foods (spinach, meat, beans)")
            recommendations.append("• Consider iron supplementation (consult doctor)")
        
        if any('wbc' in str(p[0]) for p in abnormal_high):
            recommendations.append("• Monitor for infection or inflammation")
            recommendations.append("• Follow up with complete blood count")
        
        if not recommendations:
            recommendations.append("• Maintain current healthy lifestyle")
            recommendations.append("• Regular health check-ups (annual)")
            recommendations.append("• Balanced diet and regular exercise")
        
        for rec in recommendations:
            summary.append(rec)
        
        summary.append("\n" + "="*70)
        summary.append("⚕️  NOTE: This is an automated assessment. Please consult a healthcare")
        summary.append("   professional for proper medical advice and treatment.")
        summary.append("="*70 + "\n")
        
        return "\n".join(summary)
    
    @staticmethod
    def generate_patient_summary(db: MedicalDatabase, patient_id: int):
        """Generate comprehensive patient summary with AI insights"""
        
        conn = db.get_connection()
        patient = conn.execute(
            "SELECT * FROM patients WHERE patient_id = ?", (patient_id,)
        ).fetchone()
        
        if not patient:
            return
        
        tests_df = db.get_patient_tests(patient_id)
        
        if tests_df.empty:
            print("❌ No test data available for summary")
            return
        
        print("\n" + "="*80)
        print(f"📋 COMPREHENSIVE PATIENT SUMMARY - {patient[1].upper()}")
        print("="*80)
        
        # Basic Info
        print(f"\n👤 PATIENT INFORMATION:")
        print(f"   Name: {patient[1]}")
        print(f"   Age: {patient[2]} years")
        print(f"   Gender: {patient[3]}")
        print(f"   Total Tests: {len(tests_df)}")
        print(f"   First Test: {tests_df['test_date'].min()}")
        print(f"   Latest Test: {tests_df['test_date'].max()}")
        
        # Latest Test Results
        latest_test = tests_df.iloc[-1]
        print(f"\n🔬 LATEST TEST RESULTS ({latest_test['test_date']}):")
        
        # Blood parameters with status
        parameters = {
            'hemoglobin': {'value': latest_test.get('hemoglobin'), 'unit': 'g/dL', 'normal': (13.5, 17.5), 'critical': (8.0, 20.0)},
            'glucose': {'value': latest_test.get('glucose'), 'unit': 'mg/dL', 'normal': (70, 100), 'critical': (50, 400)},
            'cholesterol': {'value': latest_test.get('cholesterol'), 'unit': 'mg/dL', 'normal': (0, 200), 'critical': (0, 300)},
            'wbc_count': {'value': latest_test.get('wbc_count'), 'unit': 'K/μL', 'normal': (4.0, 11.0), 'critical': (2.0, 20.0)},
            'platelet_count': {'value': latest_test.get('platelet_count'), 'unit': 'K/μL', 'normal': (150, 450), 'critical': (50, 1000)},
            'creatinine': {'value': latest_test.get('creatinine'), 'unit': 'mg/dL', 'normal': (0.6, 1.2), 'critical': (0.3, 5.0)},
            'alt_sgpt': {'value': latest_test.get('alt_sgpt'), 'unit': 'U/L', 'normal': (0, 40), 'critical': (0, 200)},
            'ast_sgot': {'value': latest_test.get('ast_sgot'), 'unit': 'U/L', 'normal': (0, 40), 'critical': (0, 200)}
        }
        
        abnormal_findings = []
        critical_findings = []
        
        for param_name, param_info in parameters.items():
            value = param_info['value']
            if value is not None and value != 0:
                normal_range = param_info['normal']
                critical_range = param_info['critical']
                
                status = "🟢 NORMAL"
                if value < normal_range[0] or value > normal_range[1]:
                    status = "🟡 ABNORMAL"
                    abnormal_findings.append(f"{param_name.replace('_', ' ').title()}: {value} {param_info['unit']}")
                
                if value < critical_range[0] or value > critical_range[1]:
                    status = "🔴 CRITICAL"
                    critical_findings.append(f"{param_name.replace('_', ' ').title()}: {value} {param_info['unit']}")
                
                print(f"   {param_name.replace('_', ' ').title():<15}: {value:>6.1f} {param_info['unit']:<6} [{normal_range[0]}-{normal_range[1]}] {status}")
        
        # Trend Analysis
        print(f"\n📈 TREND ANALYSIS:")
        if len(tests_df) > 1:
            for param in ['hemoglobin', 'glucose', 'cholesterol']:
                if param in tests_df.columns:
                    values = tests_df[param].dropna()
                    if len(values) > 1:
                        trend = "📈 INCREASING" if values.iloc[-1] > values.iloc[0] else "📉 DECREASING"
                        change = abs(values.iloc[-1] - values.iloc[0])
                        print(f"   {param.replace('_', ' ').title():<15}: {trend} (Change: {change:.1f})")
        else:
            print("   Insufficient data for trend analysis (need multiple tests)")
        
        # Risk Assessment
        print(f"\n⚠️ RISK ASSESSMENT:")
        risk_level = "LOW"
        risk_factors = []
        
        if critical_findings:
            risk_level = "CRITICAL"
            risk_factors.extend([f"Critical values: {', '.join(critical_findings)}"])
        elif abnormal_findings:
            risk_level = "MODERATE"
            risk_factors.extend([f"Abnormal values: {', '.join(abnormal_findings)}"])
        
        # Age-based risk
        if patient[2] > 65:
            risk_factors.append("Advanced age (>65 years)")
            if risk_level == "LOW":
                risk_level = "MODERATE"
        
        print(f"   Overall Risk Level: {risk_level}")
        if risk_factors:
            print(f"   Risk Factors:")
            for factor in risk_factors:
                print(f"     • {factor}")
        else:
            print(f"   No significant risk factors identified")
        
        print("\n" + "="*80)
        
        return {
            'patient_info': patient,
            'latest_results': latest_test,
            'abnormal_findings': abnormal_findings,
            'critical_findings': critical_findings,
            'risk_level': risk_level,
            'risk_factors': risk_factors
        }
    
    @staticmethod
    def generate_followup_recommendations(db: MedicalDatabase, patient_id: int):
        """Generate AI-powered follow-up recommendations and care plan"""
        
        conn = db.get_connection()
        patient = conn.execute(
            "SELECT * FROM patients WHERE patient_id = ?", (patient_id,)
        ).fetchone()
        
        if not patient:
            return
        
        tests_df = db.get_patient_tests(patient_id)
        
        if tests_df.empty:
            return
        
        latest_test = tests_df.iloc[-1]
        
        print("\n" + "="*80)
        print(f"🩺 FOLLOW-UP RECOMMENDATIONS & CARE PLAN - {patient[1].upper()}")
        print("="*80)
        
        recommendations = []
        
        # Analyze each parameter and generate specific recommendations
        
        # Hemoglobin Analysis
        hb = latest_test.get('hemoglobin', 0)
        if hb > 0:
            if hb < 12:
                recommendations.append({
                    'priority': 'HIGH',
                    'category': 'Anemia Management',
                    'recommendation': f'Low hemoglobin ({hb:.1f} g/dL) - Iron studies, B12/folate levels recommended',
                    'timeline': '1-2 weeks',
                    'specialist': 'Hematologist consultation if severe'
                })
            elif hb > 18:
                recommendations.append({
                    'priority': 'HIGH',
                    'category': 'Polycythemia Evaluation',
                    'recommendation': f'Elevated hemoglobin ({hb:.1f} g/dL) - Further evaluation needed',
                    'timeline': '1-2 weeks',
                    'specialist': 'Hematologist consultation'
                })
        
        # Glucose Analysis
        glucose = latest_test.get('glucose', 0)
        if glucose > 0:
            if glucose > 126:
                recommendations.append({
                    'priority': 'HIGH',
                    'category': 'Diabetes Management',
                    'recommendation': f'Elevated fasting glucose ({glucose:.1f} mg/dL) - HbA1c test, diabetes screening',
                    'timeline': '1 week',
                    'specialist': 'Endocrinologist consultation'
                })
            elif glucose > 100:
                recommendations.append({
                    'priority': 'MEDIUM',
                    'category': 'Pre-diabetes Monitoring',
                    'recommendation': f'Borderline glucose ({glucose:.1f} mg/dL) - Lifestyle modifications, repeat in 3 months',
                    'timeline': '3 months',
                    'specialist': 'Nutritionist consultation'
                })
        
        # Cholesterol Analysis
        cholesterol = latest_test.get('cholesterol', 0)
        if cholesterol > 0:
            if cholesterol > 240:
                recommendations.append({
                    'priority': 'HIGH',
                    'category': 'Cardiovascular Risk',
                    'recommendation': f'High cholesterol ({cholesterol:.1f} mg/dL) - Lipid panel, cardiac risk assessment',
                    'timeline': '2-4 weeks',
                    'specialist': 'Cardiologist consultation'
                })
            elif cholesterol > 200:
                recommendations.append({
                    'priority': 'MEDIUM',
                    'category': 'Lipid Management',
                    'recommendation': f'Elevated cholesterol ({cholesterol:.1f} mg/dL) - Diet modification, exercise plan',
                    'timeline': '1-3 months',
                    'specialist': 'Nutritionist consultation'
                })
        
        # Liver Function Analysis
        alt = latest_test.get('alt_sgpt', 0)
        ast = latest_test.get('ast_sgot', 0)
        if alt > 40 or ast > 40:
            recommendations.append({
                'priority': 'MEDIUM',
                'category': 'Liver Function',
                'recommendation': f'Elevated liver enzymes (ALT: {alt:.1f}, AST: {ast:.1f}) - Hepatitis panel, ultrasound',
                'timeline': '2-3 weeks',
                'specialist': 'Gastroenterologist if persistent'
            })
        
        # Kidney Function Analysis
        creatinine = latest_test.get('creatinine', 0)
        if creatinine > 1.3:
            recommendations.append({
                'priority': 'HIGH',
                'category': 'Kidney Function',
                'recommendation': f'Elevated creatinine ({creatinine:.2f} mg/dL) - eGFR calculation, nephrology referral',
                'timeline': '1-2 weeks',
                'specialist': 'Nephrologist consultation'
            })
        
        # Age-based recommendations
        age = patient[2]
        if age > 50:
            recommendations.append({
                'priority': 'MEDIUM',
                'category': 'Preventive Care',
                'recommendation': 'Age-appropriate screening: Colonoscopy, mammography (if female), prostate screening (if male)',
                'timeline': '3-6 months',
                'specialist': 'Primary care physician'
            })
        
        # General recommendations if no specific issues
        if not recommendations:
            recommendations.append({
                'priority': 'LOW',
                'category': 'Routine Monitoring',
                'recommendation': 'All parameters within normal limits - Continue routine monitoring',
                'timeline': '6-12 months',
                'specialist': 'Primary care physician'
            })
        
        # Display recommendations by priority
        priority_order = ['HIGH', 'MEDIUM', 'LOW']
        priority_colors = {'HIGH': '🔴', 'MEDIUM': '🟡', 'LOW': '🟢'}
        
        for priority in priority_order:
            priority_recs = [r for r in recommendations if r['priority'] == priority]
            if priority_recs:
                print(f"\n{priority_colors[priority]} {priority} PRIORITY RECOMMENDATIONS:")
                for i, rec in enumerate(priority_recs, 1):
                    print(f"\n   {i}. {rec['category']}:")
                    print(f"      • {rec['recommendation']}")
                    print(f"      • Timeline: {rec['timeline']}")
                    print(f"      • Specialist: {rec['specialist']}")
        
        # Follow-up Schedule
        print(f"\n📅 SUGGESTED FOLLOW-UP SCHEDULE:")
        print(f"   • Next blood work: 3-6 months (or as recommended above)")
        print(f"   • Primary care visit: 3-4 months")
        print(f"   • Specialist consultations: As indicated above")
        
        # Lifestyle Recommendations
        print(f"\n🏃 LIFESTYLE RECOMMENDATIONS:")
        lifestyle_tips = [
            "Maintain balanced diet rich in fruits, vegetables, whole grains",
            "Regular physical activity (150 minutes moderate exercise/week)",
            "Adequate sleep (7-9 hours per night)",
            "Stress management techniques",
            "Avoid smoking and limit alcohol consumption",
            "Stay hydrated (8-10 glasses water/day)",
            "Regular health check-ups and screenings"
        ]
        
        for tip in lifestyle_tips:
            print(f"   • {tip}")
        
        # Emergency Warning Signs
        print(f"\n🚨 SEEK IMMEDIATE MEDICAL ATTENTION IF:")
        warning_signs = [
            "Chest pain or shortness of breath",
            "Severe abdominal pain",
            "Persistent vomiting or diarrhea",
            "Signs of infection (fever, chills)",
            "Unusual fatigue or weakness",
            "Any concerning new symptoms"
        ]
        
        for sign in warning_signs:
            print(f"   • {sign}")
        
        print("\n" + "="*80)
        print(f"📞 Contact your healthcare provider for questions or concerns")
        print(f"🏥 This summary was generated on {datetime.now().strftime('%Y-%m-%d %H:%M')}")
        print("="*80)
        
        return recommendations
    
    @staticmethod
    def start_followup_chat(db: MedicalDatabase, patient_id: int, gemini_model):
        """Start interactive follow-up chat with AI doctor after summary generation"""
        
        conn = db.get_connection()
        patient = conn.execute(
            "SELECT * FROM patients WHERE patient_id = ?", (patient_id,)
        ).fetchone()
        
        if not patient:
            print("❌ Patient not found")
            return
        
        tests_df = db.get_patient_tests(patient_id)
        if tests_df.empty:
            print("❌ No test data available")
            return
        
        # Get patient context for AI
        latest_test = tests_df.iloc[-1]
        patient_context = f"""
PATIENT CONTEXT:
- Name: {patient[1]}
- Age: {patient[2]} years
- Gender: {patient[3]}
- Total Tests: {len(tests_df)}
- Latest Test Date: {latest_test['test_date']}

LATEST TEST RESULTS:
- Hemoglobin: {latest_test.get('hemoglobin', 'N/A')} g/dL
- Glucose: {latest_test.get('glucose', 'N/A')} mg/dL
- Cholesterol: {latest_test.get('cholesterol', 'N/A')} mg/dL
- WBC Count: {latest_test.get('wbc_count', 'N/A')} K/μL
- Platelet Count: {latest_test.get('platelet_count', 'N/A')} K/μL
- Creatinine: {latest_test.get('creatinine', 'N/A')} mg/dL
- ALT/SGPT: {latest_test.get('alt_sgpt', 'N/A')} U/L
- AST/SGOT: {latest_test.get('ast_sgot', 'N/A')} U/L

TREND DATA (if multiple tests):
{f"Previous tests available: {len(tests_df)} total" if len(tests_df) > 1 else "Only one test available"}
"""
        
        print("\n" + "="*80)
        print(f"💬 FOLLOW-UP CHAT WITH AI DOCTOR - {patient[1].upper()}")
        print("="*80)
        print("🤖 AI Doctor is ready to discuss this patient's case")
        print("💡 Ask questions about diagnosis, treatment, or recommendations")
        print("🔚 Type 'exit', 'quit', or 'bye' to end the conversation")
        print("="*80)
        
        # Initialize conversation history
        conversation_history = []
        
        while True:
            try:
                # Get doctor's question
                print(f"\n👨‍⚕️ Dr. Question: ", end="")
                user_input = input().strip()
                
                # Check for exit commands
                if user_input.lower() in ['exit', 'quit', 'bye', 'end']:
                    print("\n🤖 AI Doctor: Thank you for the consultation. Have a great day!")
                    break
                
                if not user_input:
                    print("🤖 AI Doctor: Please ask a question about the patient.")
                    continue
                
                # Add to conversation history
                conversation_history.append(f"Doctor: {user_input}")
                
                # Create AI prompt with context
                chat_prompt = f"""
You are an AI medical assistant helping a doctor analyze a patient's blood test results. 
You should provide professional, accurate medical insights while being helpful and conversational.

{patient_context}

CONVERSATION HISTORY:
{chr(10).join(conversation_history[-10:])}  # Last 10 exchanges

DOCTOR'S CURRENT QUESTION: {user_input}

Please provide a helpful, professional response as an AI medical assistant. 
- Be specific about the patient's data when relevant
- Suggest additional tests or follow-up if appropriate
- Mention any concerning patterns or trends
- Keep responses concise but informative
- Always remind that this is AI assistance and final decisions should involve clinical judgment

Response:"""
                
                # Get AI response
                print("🤖 AI Doctor: ", end="")
                print("(thinking...)", end="", flush=True)
                
                try:
                    response = gemini_model.generate_content(chat_prompt)
                    ai_response = response.text.strip()
                    
                    # Clear the "thinking..." text
                    print("\r🤖 AI Doctor: " + " " * 15 + "\r🤖 AI Doctor: ", end="")
                    
                    # Print AI response with typing effect
                    for char in ai_response:
                        print(char, end="", flush=True)
                        import time
                        time.sleep(0.01)  # Typing effect
                    print()  # New line
                    
                    # Add AI response to history
                    conversation_history.append(f"AI Doctor: {ai_response}")
                    
                except Exception as e:
                    print(f"\r🤖 AI Doctor: I'm having trouble processing that. Could you rephrase your question? (Error: {str(e)})")
                
            except KeyboardInterrupt:
                print("\n\n🤖 AI Doctor: Consultation interrupted. Goodbye!")
                break
            except Exception as e:
                print(f"\n❌ Error in chat: {e}")
                break
        
        # Save conversation log
        try:
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            log_filename = f"chat_log_{patient[1].replace(' ', '_')}_{timestamp}.txt"
            
            with open(log_filename, 'w', encoding='utf-8') as f:
                f.write(f"FOLLOW-UP CHAT LOG\n")
                f.write(f"Patient: {patient[1]} (ID: {patient_id})\n")
                f.write(f"Date: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n")
                f.write(f"{'='*60}\n\n")
                f.write(patient_context)
                f.write(f"\n{'='*60}\n")
                f.write("CONVERSATION:\n")
                f.write(f"{'='*60}\n")
                
                for exchange in conversation_history:
                    f.write(f"{exchange}\n\n")
            
            print(f"\n💾 Conversation saved to: {log_filename}")
            
        except Exception as e:
            print(f"\n⚠️ Could not save conversation log: {e}")
        
        print("\n" + "="*80)


# ═══════════════════════════════════════════════════════════════
# 5. MAIN PROCESSING PIPELINE
# ═══════════════════════════════════════════════════════════════

class MedicalProcessingPipeline:
    """Complete end-to-end processing pipeline"""
    
    def __init__(self, gemini_api_key: str, db_path: str = "medical_data.db", use_supabase: bool = False):
        # Initialize database (Supabase or SQLite)
        if use_supabase:
            from src.supabase_database import get_supabase_db
            self.db = get_supabase_db()
            print("📊 Using Supabase database")
        else:
            self.db = MedicalDatabase(db_path)
            print("📊 Using SQLite database")
        
        self.doc_processor = DocumentProcessor()
        self.ai_extractor = MedicalDataExtractor(gemini_api_key)
        self.visualizer = MedicalVisualizer()
        self.use_supabase = use_supabase
        
        print("\n✅ Medical Processing Pipeline Ready!")
    
    def process_single_document(self, file_path: str, show_dashboard: bool = True, patient_id: Optional[int] = None) -> int:
        """
        Process a single medical document
        
        Args:
            file_path: Path to medical document
            show_dashboard: Whether to show patient dashboard after processing
            patient_id: Optional existing patient ID to link document to
            
        Returns:
            patient_id of created/updated patient
        """
        print(f"\n{'='*60}")
        print(f"🏥 PROCESSING MEDICAL DOCUMENT")
        print(f"{'='*60}")
        
        # Step 1: OCR - Extract text
        print("\n📄 Step 1: Extracting text with OCR...")
        doc_result = self.doc_processor.process_document(file_path)
        
        if not doc_result['success']:
            print(f"❌ Failed to process document: {doc_result.get('error')}")
            return None
        
        extracted_text = doc_result['text']
        print(f"✅ Extracted {len(extracted_text)} characters")
        
        # Debug: Show extracted text preview
        if len(extracted_text) < 100:
            print(f"⚠️  WARNING: Very little text extracted!")
            print(f"📝 Extracted text: {extracted_text}")
        else:
            print(f"📝 Text preview: {extracted_text[:200]}...")
        
        # Step 2: AI - Extract structured data
        print("\n🤖 Step 2: Extracting structured data with AI...")
        
        if not extracted_text or len(extracted_text) < 50:
            print(f"❌ Insufficient text extracted for AI processing")
            print(f"💡 Try using a clearer scan or native PDF")
            return None
        
        # Extract data using AI
        structured_data = self.ai_extractor.extract_patient_info(extracted_text)
        
        # Insert blood test
        patient_info = structured_data.get('patient_info', {})
        test_info = structured_data.get('test_info', {})
        blood_results = structured_data.get('blood_test_results', {})
        
        # Only include simple scalar values for fixed columns (no dicts, lists, or complex objects)
        simple_blood_results = {}
        for key, value in blood_results.items():
            # Skip complex types (dicts, lists) - only keep scalars
            if not isinstance(value, (dict, list)):
                simple_blood_results[key] = value
        
        # Create or get patient if not provided
        if not patient_id:
            try:
                age_val = int(patient_info.get('age')) if patient_info.get('age') else None
            except:
                age_val = None
                
            patient_id = self.db.insert_patient(
                name=patient_info.get('name', 'Unknown'),
                age=age_val,
                gender=patient_info.get('gender'),
                contact=patient_info.get('contact', '')
            )
            print(f"✅ Patient identified/created: ID {patient_id}")

        # Get test date from top-level or test_info
        extracted_date = structured_data.get('test_date') or test_info.get('test_date')
        
        test_data = {
            'test_date': extracted_date if extracted_date else datetime.now().strftime('%Y-%m-%d'),
            'uploaded_file': os.path.basename(file_path),
            'raw_data': structured_data,
            **simple_blood_results
        }
        
        test_id = self.db.insert_blood_test(patient_id, test_data)
        print(f"✅ Blood test recorded: ID {test_id}")

        # Step 3b: Persist dynamic parameters (AI + OCR tables)
        dynamic_params: List[Dict[str, Any]] = []

        # Helper: Normalize parameter names
        def normalize_name(name: str) -> str:
            if not name:
                return ''
            n = re.sub(r"[^a-z0-9]+", "_", name.strip().lower()).strip('_')
            # Alias map
            aliases = {
                'blood_urea_nitrogen': 'bun',
                'b_u_n': 'bun',
                'urea_nitrogen': 'bun',
                'blood_urea': 'urea',
                'ldl_cholesterol': 'ldl',
                'hdl_cholesterol': 'hdl',
                'total_cholesterol': 'cholesterol',
                't_s_h': 'tsh',
                'thyroid_stimulating_hormone': 'tsh',
                'tri_iodothyronine': 't3',
                'thyroxine': 't4',
                'cmv_dna': 'cmv_dna',
            }
            return aliases.get(n, n)

        # PRIORITY 1: From AI all_parameters (detailed extraction with units, ref ranges, categories)
        all_params = structured_data.get('all_parameters', [])
        if all_params:
            print(f"📊 Found {len(all_params)} parameters from AI detailed extraction")
            for param in all_params:
                if not param.get('parameter_name'):
                    continue
                dynamic_params.append({
                    'parameter_name': param.get('parameter_name', ''),
                    'normalized_name': normalize_name(param.get('normalized_name') or param.get('parameter_name', '')),
                    'value': param.get('value'),
                    'value_text': param.get('value_text'),
                    'unit': param.get('unit'),
                    'ref_min': param.get('ref_min'),
                    'ref_max': param.get('ref_max'),
                    'category': param.get('category'),
                    'raw_name': param.get('raw_name') or param.get('parameter_name', '')
                })
        
        # PRIORITY 2: From AI structured results (fixed keys) -> dynamic rows (fallback)
        blood_results = structured_data.get('blood_test_results', {})
        for k, v in blood_results.items():
            if v is None or v == '':
                continue
            try:
                num_v = float(v)
                dynamic_params.append({
                    'parameter_name': k,
                    'normalized_name': normalize_name(k),
                    'value': num_v,
                    'value_text': None,
                    'unit': None,
                    'ref_min': None,
                    'ref_max': None,
                    'category': None,
                    'raw_name': k
                })
            except Exception:
                dynamic_params.append({
                    'parameter_name': k,
                    'normalized_name': normalize_name(k),
                    'value': None,
                    'value_text': str(v),
                    'unit': None,
                    'ref_min': None,
                    'ref_max': None,
                    'category': None,
                    'raw_name': k
                })

        # From OCR tables -> dynamic rows
        def parse_ref_range(s: str):
            if not s:
                return (None, None)
            try:
                # common forms: "17-43", "7.0 - 18.0", "< 200", ">= 3"
                m = re.findall(r"[-+]?[0-9]*\.?[0-9]+", str(s))
                if len(m) >= 2:
                    return (float(m[0]), float(m[1]))
                return (None, None)
            except Exception:
                return (None, None)

        for t in doc_result.get('tables', []) or []:
            df = t.get('dataframe')
            try:
                if df is None or df.empty:
                    continue
                # Normalize column names
                cols = {c: re.sub(r"[^a-z0-9]+", "_", str(c).strip().lower()).strip('_') for c in df.columns}
                df = df.rename(columns=cols)
                # Heuristics for typical lab table schemas
                name_col = next((c for c in df.columns if c in ['test_name','parameter','test','analyte','name']), None)
                value_col = next((c for c in df.columns if c in ['result','value','results']), None)
                unit_col = next((c for c in df.columns if c in ['units','unit']), None)
                ref_col = next((c for c in df.columns if c in ['reference_range','biological_reference_interval','range','ref_range']), None)
                if not name_col or not value_col:
                    continue
                for _, row in df.iterrows():
                    raw_name = str(row.get(name_col, '')).strip()
                    if not raw_name:
                        continue
                    norm_name = normalize_name(raw_name)
                    unit = str(row.get(unit_col)) if unit_col in df.columns else None
                    ref_min, ref_max = parse_ref_range(row.get(ref_col)) if ref_col in df.columns else (None, None)
                    val = row.get(value_col)
                    num_val = None
                    val_text = None
                    try:
                        num_val = float(str(val).strip())
                    except Exception:
                        val_text = None if pd.isna(val) else str(val)
                    dynamic_params.append({
                        'parameter_name': raw_name,
                        'normalized_name': norm_name,
                        'value': num_val,
                        'value_text': val_text,
                        'unit': unit if unit and unit != 'nan' else None,
                        'ref_min': ref_min,
                        'ref_max': ref_max,
                        'category': None,
                        'raw_name': raw_name
                    })
            except Exception:
                continue

        # Deduplicate by normalized_name (keep last occurrence with numeric value if available)
        dedup = {}
        for p in dynamic_params:
            key = p['normalized_name'] or p['parameter_name']
            if key not in dedup or (p.get('value') is not None and dedup[key].get('value') is None):
                dedup[key] = p
        self.db.bulk_insert_test_parameters(test_id, list(dedup.values()))
        
        # Show extracted data
        print(f"\n{'='*60}")
        print("📊 EXTRACTED DATA")
        print(f"{'='*60}")
        print(f"\n👤 Patient: {patient_info.get('name', 'Unknown')}")
        print(f"   Age: {patient_info.get('age', 'Unknown')}")
        print(f"   Gender: {patient_info.get('gender', 'Unknown')}")
        
        print(f"\n🔬 Blood Test Results:")
        for key, value in blood_results.items():
            if value is not None and value != '':
                print(f"   {key}: {value}")
        
        if structured_data.get('abnormal_values'):
            print(f"\n⚠️  Abnormal Findings:")
            for finding in structured_data['abnormal_values']:
                print(f"   • {finding}")
        
        # Step 4: Visualize
        if show_dashboard:
            print(f"\n📊 Step 4: Creating visualization...")
            self.visualizer.create_patient_dashboard(self.db, patient_id)
        
        # Step 5: Generate Medical Summary
        print(f"\n📋 Step 5: Generating medical summary...")
        all_params = structured_data.get('all_parameters', [])
        summary_text = self.visualizer.generate_medical_summary(patient_info, blood_results, all_params)
        print(summary_text)
        
        print(f"\n{'='*60}")
        print("✅ PROCESSING COMPLETE!")
        print(f"{'='*60}")
        
        return patient_id
    
    def process_multiple_documents(self, file_paths: List[str], 
                                   show_population_analysis: bool = True):
        """
        Process multiple medical documents (batch processing)
        
        Args:
            file_paths: List of file paths
            show_population_analysis: Show population analysis after processing
        """
        print(f"\n{'='*60}")
        print(f"🏥 BATCH PROCESSING {len(file_paths)} DOCUMENTS")
        print(f"{'='*60}")
        
        patient_ids = []
        
        for i, file_path in enumerate(file_paths, 1):
            print(f"\n\n{'▼'*60}")
            print(f"📄 Document {i}/{len(file_paths)}: {os.path.basename(file_path)}")
            print(f"{'▼'*60}")
            
            patient_id = self.process_single_document(file_path, show_dashboard=False)
            if patient_id:
                patient_ids.append(patient_id)
        
        print(f"\n\n{'='*60}")
        print(f"✅ BATCH PROCESSING COMPLETE!")
        print(f"{'='*60}")
        print(f"📊 Processed: {len(patient_ids)}/{len(file_paths)} documents")
        print(f"👥 Total patients in database: {len(self.db.get_all_patients())}")
        
        # Show population analysis
        if show_population_analysis and patient_ids:
            print(f"\n📊 Creating population analysis...")
            self.visualizer.create_population_analysis(self.db)
    
    def show_patient_report(self, patient_id: int):
        """Show detailed report for a patient"""
        start_chat = self.visualizer.create_patient_dashboard(self.db, patient_id)
        
        # Start follow-up chat if requested
        if start_chat:
            self.start_followup_chat(patient_id)
    
    def start_followup_chat(self, patient_id: int):
        """Start follow-up chat with AI doctor for specific patient"""
        self.visualizer.start_followup_chat(self.db, patient_id, self.ai_extractor.model)
    
    def show_all_patients(self) -> pd.DataFrame:
        """Show all patients"""
        patients = self.db.get_all_patients()
        print(f"\n{'='*60}")
        print(f"👥 ALL PATIENTS ({len(patients)} total)")
        print(f"{'='*60}\n")
        print(patients.to_string(index=False))
        return patients
    
    def export_to_excel(self, output_file: str = "medical_data_export.xlsx"):
        """Export all data to Excel"""
        with pd.ExcelWriter(output_file, engine='openpyxl') as writer:
            self.db.get_all_patients().to_excel(writer, sheet_name='Patients', index=False)
            self.db.get_all_tests().to_excel(writer, sheet_name='Blood Tests', index=False)
            # Export dynamic parameters
            try:
                # All parameters long
                conn = self.db.get_connection()
                long_df = pd.read_sql_query("""
                    SELECT bt.test_id, bt.patient_id, bt.test_date,
                           tp.parameter_name, tp.normalized_name, tp.value, tp.value_text, tp.unit,
                           tp.ref_min, tp.ref_max, tp.category
                    FROM test_parameters tp
                    JOIN blood_tests bt ON bt.test_id = tp.test_id
                    ORDER BY bt.patient_id, bt.test_date
                """, conn)
                if not long_df.empty:
                    long_df.to_excel(writer, sheet_name='Parameters_Long', index=False)
                    # Pivoted wide
                    wide = long_df.pivot_table(index=['test_id','patient_id','test_date'],
                                               columns='normalized_name', values='value', aggfunc='last').reset_index()
                    wide.columns.name = None
                    wide.to_excel(writer, sheet_name='Parameters_Wide', index=False)
            except Exception as _:
                pass
        
        print(f"✅ Data exported to: {output_file}")
    
    def close(self):
        """Close all connections"""
        self.db.close()
        print("✅ Pipeline closed")


# ═══════════════════════════════════════════════════════════════
# READY TO USE!
# ═══════════════════════════════════════════════════════════════

if __name__ == "__main__":
    print("""
╔════════════════════════════════════════════════════════════╗
║   MEDICAL DOCUMENT PROCESSING SYSTEM                       ║
║   Process → Extract → Store → Visualize                    ║
╚════════════════════════════════════════════════════════════╝

📦 FEATURES:
   ✓ OCR for scanned documents (Docling)
   ✓ AI-powered data extraction (Gemini)
   ✓ SQLite database storage
   ✓ Beautiful charts and dashboards
   ✓ Population-level analytics

📖 USAGE:
   # Initialize pipeline
   pipeline = MedicalProcessingPipeline(GEMINI_API_KEY)
   
   # Process single document
   pipeline.process_single_document('blood_report.pdf')
   
   # Process multiple documents
   files = ['report1.pdf', 'report2.pdf', ...]
   pipeline.process_multiple_documents(files)
   
   # View patient dashboard
   pipeline.show_patient_report(patient_id=1)
   
   # View all patients
   pipeline.show_all_patients()
   
   # Export to Excel
   pipeline.export_to_excel('medical_data.xlsx')

🚀 READY TO PROCESS MEDICAL DOCUMENTS!
    """)
