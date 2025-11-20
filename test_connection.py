import requests
import json

BASE_URL = "http://localhost:8000"

def test_endpoint(endpoint):
    try:
        url = f"{BASE_URL}{endpoint}"
        print(f"Testing {url}...")
        response = requests.get(url, timeout=5)
        print(f"Status: {response.status_code}")
        try:
            print(f"Response: {json.dumps(response.json(), indent=2)}")
        except:
            print(f"Response text: {response.text}")
    except Exception as e:
        print(f"Error: {e}")

if __name__ == "__main__":
    test_endpoint("/health")
    test_endpoint("/api/stats")
