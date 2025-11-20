import google.generativeai as genai
import os
from dotenv import load_dotenv

load_dotenv('frontend/.env.local') # Load from frontend .env.local where API key might be
if not os.getenv("GEMINI_API_KEY"):
    load_dotenv() # Try default .env

api_key = os.getenv("GEMINI_API_KEY")
if not api_key:
    print("No API key found in env vars")
    exit(1)

genai.configure(api_key=api_key)

print(f"Checking models with key: {api_key[:5]}...")
try:
    print("Available models:")
    for m in genai.list_models():
        if 'generateContent' in m.supported_generation_methods:
            print(f"- {m.name}")
except Exception as e:
    print(f"Error listing models: {e}")
