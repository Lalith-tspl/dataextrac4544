"""
AI Analysis Routes - Gemini-powered clinical insights
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
import google.generativeai as genai
import json
import os

from src.config import GEMINI_API_KEY

# Initialize router
router = APIRouter(prefix="/api/ai", tags=["ai-analysis"])

# Configure Gemini
if GEMINI_API_KEY:
    genai.configure(api_key=GEMINI_API_KEY)


class ParameterData(BaseModel):
    name: str
    value: Optional[float] = None
    value_text: Optional[str] = None
    unit: Optional[str] = None
    status: Optional[str] = None
    refMin: Optional[float] = None
    refMax: Optional[float] = None
    category: Optional[str] = None


class PatientInfo(BaseModel):
    name: Optional[str] = None
    age: Optional[int] = None
    gender: Optional[str] = None


class AnalysisRequest(BaseModel):
    patient: Optional[PatientInfo] = None
    abnormalParameters: List[ParameterData]
    normalParametersCount: int
    testDate: Optional[str] = None
    historicalTrends: Optional[List[Dict]] = None


@router.post("/analyze-parameters")
async def analyze_parameters(request: AnalysisRequest):
    """
    Analyze clinical parameters using Gemini AI
    Returns structured insights about abnormal findings
    """
    try:
        print(f"🤖 [AI-ANALYSIS] Received request for analysis")
        print(f"🤖 [AI-ANALYSIS] Abnormal parameters: {len(request.abnormalParameters)}")
        print(f"🤖 [AI-ANALYSIS] Normal parameters: {request.normalParametersCount}")
        
        if not GEMINI_API_KEY:
            raise HTTPException(status_code=500, detail="Gemini API key not configured")
        
        # Build prompt
        prompt = build_analysis_prompt(request)
        print(f"🤖 [AI-ANALYSIS] Prompt length: {len(prompt)} characters")
        
        # Call Gemini
        print(f"🤖 [AI-ANALYSIS] Calling Gemini API...")
        model = genai.GenerativeModel('gemini-2.5-flash')
        response = model.generate_content(prompt)
        
        print(f"🤖 [AI-ANALYSIS] ✅ Response received")
        
        # Parse response
        analysis_text = response.text.strip()
        
        # Try to extract structured data from response
        analysis = parse_analysis_response(analysis_text, request)
        
        print(f"🤖 [AI-ANALYSIS] ✅ Analysis complete")
        
        return {
            "success": True,
            "analysis": analysis
        }
        
    except Exception as e:
        print(f"❌ [AI-ANALYSIS] Error: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"AI analysis failed: {str(e)}")


def build_analysis_prompt(request: AnalysisRequest) -> str:
    """Build the analysis prompt for Gemini"""
    
    patient_info = ""
    if request.patient:
        patient_info = f"""
Patient Information:
- Name: {request.patient.name or 'N/A'}
- Age: {request.patient.age or 'N/A'} years
- Gender: {request.patient.gender or 'N/A'}
- Test Date: {request.testDate or 'N/A'}
"""
    
    abnormal_params_text = ""
    if request.abnormalParameters:
        abnormal_params_text = "\n".join([
            f"- {p.name}: {p.value or p.value_text} {p.unit or ''} "
            f"(Status: {p.status}, Normal: {p.refMin}-{p.refMax} {p.unit or ''}) "
            f"[Category: {p.category or 'Other'}]"
            for p in request.abnormalParameters
        ])
    
    trends_text = ""
    if request.historicalTrends:
        trends_text = "\n".join([
            f"- {t.get('name')}: {t.get('trend', 'no trend data')}"
            for t in request.historicalTrends if t.get('trend')
        ])
    
    prompt = f"""You are a medical AI assistant analyzing clinical laboratory results. Provide a comprehensive analysis of the following test results.

{patient_info}

ABNORMAL PARAMETERS ({len(request.abnormalParameters)}):
{abnormal_params_text or "None"}

NORMAL PARAMETERS: {request.normalParametersCount}

{f"HISTORICAL TRENDS:{chr(10)}{trends_text}" if trends_text else ""}

Please provide a structured analysis in the following JSON format:

{{
    "summary": "Brief 2-3 sentence overview of the findings",
    "keyFindings": [
        {{
            "title": "Finding title",
            "severity": "mild|moderate|severe",
            "description": "Detailed description",
            "recommendation": "Clinical recommendation"
        }}
    ],
    "clinicalCorrelations": [
        "Correlation 1",
        "Correlation 2",
        "Correlation 3"
    ],
    "recommendations": [
        "Recommendation 1",
        "Recommendation 2",
        "Recommendation 3"
    ],
    "urgency": "routine|urgent|critical",
    "confidence": 0.85
}}

IMPORTANT:
1. Focus on the abnormal parameters and their clinical significance
2. Consider the patient's age and gender in your analysis
3. Identify patterns and correlations between abnormal values
4. Provide actionable clinical recommendations
5. Assess urgency based on severity of findings
6. Return ONLY valid JSON, no markdown formatting
7. Be concise but thorough
8. Use medical terminology appropriately
"""
    
    return prompt


def parse_analysis_response(response_text: str, request: AnalysisRequest) -> Dict[str, Any]:
    """Parse Gemini response into structured format"""
    
    try:
        # Remove markdown code blocks if present
        if response_text.startswith('```json'):
            response_text = response_text.split('```json')[1].split('```')[0].strip()
        elif response_text.startswith('```'):
            response_text = response_text.split('```')[1].split('```')[0].strip()
        
        # Parse JSON
        analysis = json.loads(response_text)
        return analysis
        
    except json.JSONDecodeError:
        # Fallback: return raw text in a structured format
        print("⚠️ [AI-ANALYSIS] Failed to parse JSON, using fallback format")
        return {
            "summary": response_text[:500],
            "keyFindings": [
                {
                    "title": "AI Analysis",
                    "severity": "moderate",
                    "description": response_text,
                    "recommendation": "Review findings with clinical context"
                }
            ],
            "clinicalCorrelations": [
                f"Analysis of {len(request.abnormalParameters)} abnormal parameters"
            ],
            "recommendations": [
                "Review all abnormal parameters with clinical symptoms",
                "Consider follow-up testing if needed"
            ],
            "urgency": "routine",
            "confidence": 0.75
        }
