# ☁️ Cloudflare Tunnel Setup for BioDocs AI

## 🎯 **What This Does**

Cloudflare Tunnel creates secure public URLs for your local servers:
- **Backend**: `https://your-backend.trycloudflare.com` → `localhost:8000`
- **Frontend**: `https://your-frontend.trycloudflare.com` → `localhost:3000`

No port forwarding, no firewall changes needed!

---

## 📥 **Step 1: Install Cloudflare Tunnel (cloudflared)**

### **Option A: Download Installer (Recommended)**

1. **Download cloudflared**:
   - Go to: https://github.com/cloudflare/cloudflared/releases
   - Download: `cloudflared-windows-amd64.exe`
   - Rename to: `cloudflared.exe`
   - Move to: `C:\Windows\System32\` (or add to PATH)

### **Option B: Using winget**

```powershell
winget install --id Cloudflare.cloudflared
```

### **Verify Installation**

```powershell
cloudflared --version
```

Should show: `cloudflared version 2024.x.x`

---

## 🚀 **Step 2: Start Your Servers**

### **Terminal 1: Start Backend**

```powershell
cd "c:\Users\Lalith\data model\data-extract4e3"
python -m uvicorn src.fastapi_ocr_processor:app --reload --host 0.0.0.0 --port 8000
```

Wait for: `INFO: Uvicorn running on http://0.0.0.0:8000`

### **Terminal 2: Start Frontend**

```powershell
cd "c:\Users\Lalith\data model\data-extract4e3\frontend"
npm start
```

Wait for: `webpack compiled successfully`

---

## 🌐 **Step 3: Create Cloudflare Tunnels**

### **Terminal 3: Tunnel for Backend (Port 8000)**

```powershell
cloudflared tunnel --url http://localhost:8000
```

**Output**:
```
2024-11-19 INF +--------------------------------------------------------------------------------------------+
2024-11-19 INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |
2024-11-19 INF |  https://random-words-1234.trycloudflare.com                                              |
2024-11-19 INF +--------------------------------------------------------------------------------------------+
```

**Copy this URL!** This is your **Backend URL**.

### **Terminal 4: Tunnel for Frontend (Port 3000)**

```powershell
cloudflared tunnel --url http://localhost:3000
```

**Output**:
```
2024-11-19 INF +--------------------------------------------------------------------------------------------+
2024-11-19 INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |
2024-11-19 INF |  https://another-random-words-5678.trycloudflare.com                                      |
2024-11-19 INF +--------------------------------------------------------------------------------------------+
```

**Copy this URL!** This is your **Frontend URL**.

---

## ⚙️ **Step 4: Configure Frontend to Use Backend URL**

### **Update Frontend API Base URL**

**File**: `frontend/.env.local`

```env
REACT_APP_API_URL=https://random-words-1234.trycloudflare.com/api
```

**Replace** `random-words-1234.trycloudflare.com` with your actual backend tunnel URL.

### **Restart Frontend**

```powershell
# Stop frontend (Ctrl+C in Terminal 2)
# Start again
npm start
```

---

## 📋 **Complete Setup Summary**

You should have **4 terminals running**:

| Terminal | Command | Purpose |
|----------|---------|---------|
| **1** | `uvicorn src.fastapi_ocr_processor:app --reload --host 0.0.0.0 --port 8000` | Backend Server |
| **2** | `npm start` (in frontend folder) | Frontend Server |
| **3** | `cloudflared tunnel --url http://localhost:8000` | Backend Tunnel |
| **4** | `cloudflared tunnel --url http://localhost:3000` | Frontend Tunnel |

---

## 🌍 **Access Your App**

### **Public URLs**:

- **Frontend**: `https://another-random-words-5678.trycloudflare.com`
- **Backend API**: `https://random-words-1234.trycloudflare.com/api`
- **Backend Docs**: `https://random-words-1234.trycloudflare.com/docs`

### **Share with anyone!**

Anyone can access these URLs from anywhere in the world!

---

## 🔧 **Troubleshooting**

### **Issue 1: "cloudflared: command not found"**

**Fix**: Add cloudflared to PATH or use full path:
```powershell
C:\path\to\cloudflared.exe tunnel --url http://localhost:8000
```

### **Issue 2: "502 Bad Gateway"**

**Cause**: Local server not running

**Fix**: Make sure backend/frontend is running before starting tunnel

### **Issue 3: Frontend can't connect to backend**

**Fix**: Update `frontend/.env.local` with correct backend tunnel URL

### **Issue 4: CORS errors**

**Fix**: Backend already configured for CORS. If issues persist, check backend logs.

---

## 🎨 **Alternative: Single Command Tunnel**

If you want to tunnel both at once, create a config file:

**File**: `cloudflare-tunnel.yml`

```yaml
tunnel: biodocs-ai
ingress:
  - hostname: backend.biodocs.com
    service: http://localhost:8000
  - hostname: frontend.biodocs.com
    service: http://localhost:3000
  - service: http_status:404
```

Then run:
```powershell
cloudflared tunnel --config cloudflare-tunnel.yml run
```

---

## 🔒 **Security Notes**

✅ **Secure**: Cloudflare Tunnel uses encrypted connections
✅ **No ports exposed**: No need to open firewall ports
✅ **Temporary**: Quick tunnels expire when you stop cloudflared
⚠️ **Public**: Anyone with the URL can access your app

**For production**: Use authenticated Cloudflare Tunnels with custom domains.

---

## 📱 **Quick Start Script**

Create `START_WITH_TUNNEL.bat`:

```batch
@echo off
echo Starting BioDocs AI with Cloudflare Tunnels...
echo.

REM Start backend
start "Backend Server" cmd /k "cd /d %~dp0 && python -m uvicorn src.fastapi_ocr_processor:app --reload --host 0.0.0.0 --port 8000"

REM Wait for backend to start
timeout /t 5

REM Start backend tunnel
start "Backend Tunnel" cmd /k "cloudflared tunnel --url http://localhost:8000"

REM Wait a bit
timeout /t 3

REM Start frontend
start "Frontend Server" cmd /k "cd /d %~dp0frontend && npm start"

REM Wait for frontend to start
timeout /t 10

REM Start frontend tunnel
start "Frontend Tunnel" cmd /k "cloudflared tunnel --url http://localhost:3000"

echo.
echo ========================================
echo All services started!
echo.
echo Check each terminal window for URLs
echo ========================================
pause
```

**Run**: Double-click `START_WITH_TUNNEL.bat`

---

## 📊 **Expected Output**

### **Backend Tunnel**:
```
2024-11-19T11:30:00Z INF Thank you for trying Cloudflare Tunnel. Doing so, without a Cloudflare account, is a quick way to experiment and try it out. However, be aware that these account-less Tunnels have no uptime guarantee. If you intend to use Tunnels in production you should use a pre-created named tunnel by following: https://developers.cloudflare.com/cloudflare-one/connections/connect-apps
2024-11-19T11:30:00Z INF Requesting new quick Tunnel on trycloudflare.com...
2024-11-19T11:30:01Z INF +--------------------------------------------------------------------------------------------+
2024-11-19T11:30:01Z INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |
2024-11-19T11:30:01Z INF |  https://biodocs-backend-abc123.trycloudflare.com                                         |
2024-11-19T11:30:01Z INF +--------------------------------------------------------------------------------------------+
2024-11-19T11:30:01Z INF Starting metrics server on 127.0.0.1:53285/metrics
```

### **Frontend Tunnel**:
```
2024-11-19T11:30:15Z INF +--------------------------------------------------------------------------------------------+
2024-11-19T11:30:15Z INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |
2024-11-19T11:30:15Z INF |  https://biodocs-frontend-xyz789.trycloudflare.com                                        |
2024-11-19T11:30:15Z INF +--------------------------------------------------------------------------------------------+
```

---

## ✅ **Verification Checklist**

- [ ] cloudflared installed and in PATH
- [ ] Backend running on port 8000
- [ ] Frontend running on port 3000
- [ ] Backend tunnel created (URL copied)
- [ ] Frontend tunnel created (URL copied)
- [ ] Frontend `.env.local` updated with backend URL
- [ ] Frontend restarted after env update
- [ ] Can access frontend URL in browser
- [ ] Frontend can communicate with backend

---

## 🎯 **Next Steps**

1. **Install cloudflared** (if not already)
2. **Start all 4 terminals** as shown above
3. **Copy the tunnel URLs** from terminal output
4. **Update frontend/.env.local** with backend URL
5. **Access your frontend URL** in browser
6. **Share the URL** with anyone!

---

**Your BioDocs AI system is now accessible from anywhere! 🚀**
