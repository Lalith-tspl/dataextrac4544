"""
AI Chat API Routes
Context-aware chat with citation support
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
import google.generativeai as genai
import os
from datetime import datetime
import json

router = APIRouter(prefix="/api/chat", tags=["chat"])


# ═══════════════════════════════════════════════════════════════
# REQUEST/RESPONSE MODELS
# ═══════════════════════════════════════════════════════════════

class ChatMessage(BaseModel):
    message: str
    study_id: Optional[str] = None
    patient_id: Optional[str] = None
    context: Optional[Dict[str, Any]] = None

class ChatHistoryRequest(BaseModel):
    study_id: Optional[str] = None
    patient_id: Optional[str] = None
    limit: int = 50


# ═══════════════════════════════════════════════════════════════
# INITIALIZE GEMINI
# ═══════════════════════════════════════════════════════════════

def get_gemini_model():
    """Initialize Gemini model with API key from environment"""
    api_key = os.getenv('GEMINI_API_KEY')
    if not api_key:
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")
    
    genai.configure(api_key=api_key)
    # Use gemini-1.5-flash (stable) instead of deprecated gemini-pro
    return genai.GenerativeModel('gemini-2.5-flash')


# ═══════════════════════════════════════════════════════════════
# BUILD CONTEXT FROM DATABASE
# ═══════════════════════════════════════════════════════════════

async def build_context(study_id: str = None, patient_id: str = None, context: dict = None):
    """
    Build context string from study/patient data for AI
    """
    from src.supabase_database import SupabaseManager
    db = SupabaseManager()
    
    context_parts = []
    citations = []
    
    # Study context
    if study_id:
        study_response = db.client.table('studies').select('*').eq('study_id', study_id).execute()
        if study_response.data:
            study = study_response.data[0]
            context_parts.append(f"Current Study: {study.get('study_name', 'Unknown')}")
            context_parts.append(f"Disease Type: {study.get('disease_type', 'Not specified')}")
            context_parts.append(f"Description: {study.get('description', 'No description')}")
            
            citations.append({
                'type': 'study',
                'id': study_id,
                'name': study.get('study_name', 'Unknown')
            })
            
            # Get study statistics
            stats_response = db.client.rpc('get_study_stats', {'p_study_id': study_id}).execute()
            if stats_response.data:
                stats = stats_response.data[0] if isinstance(stats_response.data, list) else stats_response.data
                context_parts.append(f"Study has {stats.get('patient_count', 0)} patients")
                context_parts.append(f"Total parameters tracked: {stats.get('parameter_count', 0)}")
    
    # Patient context
    if patient_id and study_id:
        patient_response = db.client.table('study_patients')\
            .select('*')\
            .eq('study_id', study_id)\
            .eq('patient_id', patient_id)\
            .execute()
        
        if patient_response.data:
            patient = patient_response.data[0]
            context_parts.append(f"\nCurrent Patient: {patient.get('patient_name', 'Unknown')}")
            context_parts.append(f"Age: {patient.get('age', 'Unknown')} years")
            context_parts.append(f"Gender: {patient.get('gender', 'Unknown')}")
            context_parts.append(f"Group: {patient.get('group_name', 'Ungrouped')}")
            
            citations.append({
                'type': 'patient',
                'id': patient_id,
                'name': patient.get('patient_name', 'Unknown')
            })
            
            # Get patient parameters through blood_tests
            tests_response = db.client.table('blood_tests')\
                .select('test_id')\
                .eq('patient_id', patient_id)\
                .limit(5)\
                .execute()
            
            if tests_response.data:
                test_ids = [t['test_id'] for t in tests_response.data]
                
                params_response = db.client.table('test_parameters')\
                    .select('*')\
                    .in_('test_id', test_ids)\
                    .limit(20)\
                    .execute()
                
                if params_response.data:
                    context_parts.append("\nRecent Parameters:")
                    for param in params_response.data[:10]:
                        param_name = param.get('parameter_name', 'Unknown')
                        value = param.get('value', 'N/A')
                        unit = param.get('unit', '')
                        context_parts.append(f"- {param_name}: {value} {unit}")
                        
                        citations.append({
                            'type': 'parameter',
                            'name': param_name,
                            'value': value,
                            'unit': unit
                        })
    
    # Additional context from UI
    if context:
        if context.get('activeTab'):
            context_parts.append(f"\nUser is viewing: {context['activeTab']} tab")
        
        if context.get('selectedParameters'):
            context_parts.append(f"Selected parameters: {', '.join(context['selectedParameters'][:5])}")
    
    return "\n".join(context_parts), citations


# ═══════════════════════════════════════════════════════════════
# CHAT ENDPOINT
# ═══════════════════════════════════════════════════════════════

@router.post("/message")
async def send_chat_message(request: ChatMessage):
    """
    Send a message to AI and get context-aware response with citations
    """
    try:
        print(f"🤖 [AI-CHAT] Received message: {request.message[:50]}...")
        print(f"🤖 [AI-CHAT] Study ID: {request.study_id}, Patient ID: {request.patient_id}")
        
        from src.supabase_database import SupabaseManager
        db = SupabaseManager()
        
        # Build context
        context_str, citations = await build_context(
            request.study_id,
            request.patient_id,
            request.context
        )
        
        print(f"🤖 [AI-CHAT] Context built with {len(citations)} citations")
        
        # Build prompt
        system_prompt = """You are BioDocs AI, an intelligent medical research assistant.
You help doctors and researchers analyze patient data, medical studies, and parameters.

Guidelines:
- Be precise and cite specific data when available
- Use medical terminology appropriately
- Highlight important findings or anomalies
- Suggest relevant analyses when appropriate
- Always maintain patient confidentiality
- If you don't have enough data, say so clearly

Current Context:
{context}

User Question: {question}

Provide a helpful, accurate response. When referencing specific data, mention the source (study name, patient ID, parameter name).
"""
        
        full_prompt = system_prompt.format(
            context=context_str,
            question=request.message
        )
        
        # Get AI response
        print(f"🤖 [AI-CHAT] Calling Gemini API...")
        model = get_gemini_model()
        response = model.generate_content(full_prompt)
        ai_response = response.text
        print(f"🤖 [AI-CHAT] Got response: {ai_response[:100]}...")
        
        # Save to database
        chat_record = {
            'study_id': request.study_id,
            'patient_id': request.patient_id,
            'user_message': request.message,
            'ai_response': ai_response,
            'context': request.context or {},
            'citations': citations
        }
        
        db.client.table('chat_messages').insert(chat_record).execute()
        print(f"✅ [AI-CHAT] Message saved to database")
        
        return {
            'success': True,
            'response': ai_response,
            'citations': citations
        }
        
    except Exception as e:
        print(f"❌ [AI-CHAT] Error: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


# ═══════════════════════════════════════════════════════════════
# CHAT HISTORY
# ═══════════════════════════════════════════════════════════════

@router.post("/history")
async def get_chat_history(request: ChatHistoryRequest):
    """
    Get chat history for a study or patient
    """
    try:
        from src.supabase_database import SupabaseManager
        db = SupabaseManager()
        
        query = db.client.table('chat_messages').select('*')
        
        if request.study_id:
            query = query.eq('study_id', request.study_id)
        
        if request.patient_id:
            query = query.eq('patient_id', request.patient_id)
        
        query = query.order('created_at', desc=True).limit(request.limit)
        
        response = query.execute()
        
        return {
            'success': True,
            'messages': response.data,
            'count': len(response.data)
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ═══════════════════════════════════════════════════════════════
# CLEAR CHAT HISTORY
# ═══════════════════════════════════════════════════════════════

@router.delete("/history/{study_id}")
async def clear_chat_history(study_id: str):
    """
    Clear chat history for a specific study
    """
    try:
        from src.supabase_database import SupabaseManager
        db = SupabaseManager()
        
        db.client.table('chat_messages')\
            .delete()\
            .eq('study_id', study_id)\
            .execute()
        
        return {
            'success': True,
            'message': 'Chat history cleared'
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ═══════════════════════════════════════════════════════════════
# SUGGESTED QUESTIONS
# ═══════════════════════════════════════════════════════════════

@router.get("/suggestions/{study_id}")
async def get_suggested_questions(study_id: str):
    """
    Get AI-generated suggested questions based on study data
    """
    try:
        suggestions = [
            "What are the key findings from this study?",
            "Show me patients with abnormal parameter values",
            "Compare parameter trends across different groups",
            "What is the average age of patients in this study?",
            "Are there any outliers in the data?",
            "Summarize the most recent test results",
            "Which parameters show the most variation?",
            "Find patients similar to the current one"
        ]
        
        return {
            'success': True,
            'suggestions': suggestions
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
