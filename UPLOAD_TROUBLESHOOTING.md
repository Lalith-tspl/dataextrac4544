# 🔧 Upload Troubleshooting Guide

## 🎯 **Your Issue**

**Symptoms**:
- ✅ Backend processing completes successfully (terminal shows all data extracted)
- ❌ Frontend shows "Error" status
- ❌ Patient not appearing in patient list

**Root Cause**: Response format mismatch or frontend error handling issue

---

## 📊 **What Happens During Upload**

### **Backend Flow**:
```
1. File uploaded → Saved to temp location
2. File tracked in database (study_files table)
3. Document processed with OCR pipeline
4. Patient data extracted and saved (patients table)
5. Blood test data saved (blood_tests table)
6. Parameters saved (test_parameters table)
7. Patient added to study (study_patients table)
8. Response sent to frontend
```

### **Expected Backend Logs**:
```
======================================================================
📤 [UPLOAD] Starting upload for study 3
📄 [UPLOAD] File: UMR2240849.pdf
👥 [UPLOAD] Group ID: None
======================================================================

✅ [UPLOAD] Study 'Thyroid Study' found
💾 [UPLOAD] File saved to temp: C:\Users\...\tmp123.pdf
📝 [UPLOAD] File tracked in DB with ID: 45
🔄 [UPLOAD] Processing document with pipeline...

[OCR Processing logs...]
📋 Step 5: Generating medical summary...
✅ PROCESSING COMPLETE!

📊 [UPLOAD] Processing complete, patient_id: 23
👤 [UPLOAD] Getting patient details for ID: 23
👤 [UPLOAD] Patient name (dict): Mrs.PRABHAVATHI
📊 [UPLOAD] Parameter count: 45
📊 [UPLOAD] Result: {'success': True, 'patient_id': 23, ...}
✅ [UPLOAD] Marking file as processed...
👥 [UPLOAD] Adding patient 23 to study 3...
👥 [UPLOAD] Add patient result: True

======================================================================
✅ [UPLOAD] SUCCESS! Returning response:
   Patient ID: 23
   Patient Name: Mrs.PRABHAVATHI
   Parameters: 45
======================================================================

🗑️ [UPLOAD] Temp file cleaned up
INFO: 200 OK
```

---

## 🔍 **Debugging Steps**

### **Step 1: Check Backend Logs**

**Look for these markers**:

✅ **Success Indicators**:
```
✅ [UPLOAD] SUCCESS! Returning response:
   Patient ID: 23
   Patient Name: Mrs.PRABHAVATHI
   Parameters: 45
INFO: 200 OK
```

❌ **Error Indicators**:
```
❌ [UPLOAD] No patient_id returned from processing
❌ [UPLOAD] Processing failed: ...
❌ [UPLOAD] EXCEPTION OCCURRED:
INFO: 500 Internal Server Error
```

---

### **Step 2: Check Response Format**

**Expected Response** (200 OK):
```json
{
  "success": true,
  "file_id": 45,
  "patient_id": 23,
  "patient_name": "Mrs.PRABHAVATHI",
  "parameter_count": 45,
  "message": "Document processed successfully"
}
```

**Error Response** (500):
```json
{
  "detail": "Upload failed: ..."
}
```

---

### **Step 3: Check Database**

**Verify patient was saved**:
```sql
-- Check patients table
SELECT * FROM patients WHERE patient_id = 23;

-- Check study_patients table
SELECT * FROM study_patients WHERE patient_id = 23 AND study_id = 3;

-- Check blood_tests table
SELECT * FROM blood_tests WHERE patient_id = 23;

-- Check test_parameters table
SELECT COUNT(*) FROM test_parameters 
WHERE test_id IN (SELECT test_id FROM blood_tests WHERE patient_id = 23);
```

---

### **Step 4: Check Frontend Console**

**Open Browser DevTools** (F12) → Console tab

**Look for**:
```javascript
// Successful upload
POST http://localhost:8000/api/studies/3/upload 200 OK
Response: {success: true, patient_id: 23, ...}

// Failed upload
POST http://localhost:8000/api/studies/3/upload 500 Internal Server Error
Response: {detail: "Upload failed: ..."}

// Network error
POST http://localhost:8000/api/studies/3/upload net::ERR_CONNECTION_REFUSED
```

---

## 🐛 **Common Issues & Fixes**

### **Issue 1: Backend Success, Frontend Shows Error**

**Symptoms**:
- Backend logs show `✅ SUCCESS`
- Frontend shows "Error" status
- Patient not in list

**Cause**: Frontend not handling response correctly

**Fix**:
Check frontend upload handler expects this format:
```javascript
// Correct handling
if (response.data.success) {
  // Show success
  // Refresh patient list
} else {
  // Show error
}
```

**Test Manually**:
```bash
# Upload via curl
curl -X POST "http://localhost:8000/api/studies/3/upload" \
  -F "file=@test.pdf" \
  -F "group_id=1"

# Should return:
{
  "success": true,
  "patient_id": 23,
  "patient_name": "Mrs.PRABHAVATHI",
  "parameter_count": 45,
  "message": "Document processed successfully"
}
```

---

### **Issue 2: Patient Not Showing in List**

**Symptoms**:
- Upload succeeds
- Backend logs show patient added
- Patient list empty or missing patient

**Cause**: Frontend not refreshing patient list

**Fix**:
After successful upload, frontend should call:
```javascript
// Refresh patient list
api.studies.patients.list(studyId).then(response => {
  setPatients(response.data);
});
```

**Manual Test**:
```bash
# Check patients endpoint
curl http://localhost:8000/api/studies/3/patients

# Should return array with patient
[
  {
    "patient_id": 23,
    "name": "Mrs.PRABHAVATHI",
    "age": 61,
    "gender": "Female",
    "group_id": 1,
    "group_name": "Control"
  }
]
```

---

### **Issue 3: Processing Fails Silently**

**Symptoms**:
- Backend shows `❌ No patient_id returned`
- No exception thrown
- File processed but no data extracted

**Cause**: OCR/extraction failed

**Debug**:
```
🔄 [UPLOAD] Processing document with pipeline...
[Check OCR logs here - look for extraction errors]
📊 [UPLOAD] Processing complete, patient_id: None
❌ [UPLOAD] No patient_id returned from processing
```

**Fix**:
- Check PDF is readable
- Check OCR service is running
- Check extraction patterns match document format

---

### **Issue 4: Database Connection Error**

**Symptoms**:
```
❌ [UPLOAD] EXCEPTION OCCURRED:
   Error: connection to server failed
   Type: ConnectionError
```

**Fix**:
1. Check Supabase connection:
   ```python
   # Test in Python
   from src.supabase_database import SupabaseManager
   db = SupabaseManager()
   print(db.client.table('patients').select('*').limit(1).execute())
   ```

2. Verify `.env` file:
   ```
   SUPABASE_URL=https://...supabase.co
   SUPABASE_SERVICE_KEY=eyJ...
   ```

---

### **Issue 5: File Type Not Supported**

**Symptoms**:
```
❌ [UPLOAD] EXCEPTION OCCURRED:
   Error: Unsupported file type
```

**Supported Types**:
- ✅ PDF (.pdf)
- ✅ Images (.jpg, .jpeg, .png)
- ❌ Word docs (.doc, .docx) - not supported
- ❌ Excel (.xlsx) - not supported

---

## ✅ **Quick Fixes**

### **Fix 1: Restart Backend**
```bash
# Kill Python
Get-Process python -ErrorAction SilentlyContinue | Stop-Process -Force

# Start backend
python -m uvicorn src.fastapi_ocr_processor:app --reload --host 0.0.0.0 --port 8000
```

### **Fix 2: Clear Frontend Cache**
```bash
# In frontend directory
npm start
# Or hard refresh browser: Ctrl+Shift+R
```

### **Fix 3: Check Database**
```bash
# Open Supabase dashboard
# Go to Table Editor
# Check patients, study_patients, blood_tests tables
```

---

## 📋 **Testing Checklist**

After upload, verify:

- [ ] Backend logs show `✅ [UPLOAD] SUCCESS!`
- [ ] Response has `"success": true`
- [ ] Response has valid `patient_id`
- [ ] Patient appears in database
- [ ] Patient appears in frontend list
- [ ] Parameters are visible
- [ ] No console errors in browser

---

## 🎯 **Your Specific Case**

**Based on your logs**:

✅ **Backend Processing**: SUCCESSFUL
- Patient extracted: Mrs.PRABHAVATHI, 61y, Female
- 45 parameters extracted
- All abnormal findings detected
- Medical summary generated

❌ **Frontend Display**: FAILED
- Shows "Error" status
- Patient not in list

**Next Steps**:

1. **Check backend response**:
   - Look for `✅ [UPLOAD] SUCCESS!` in logs
   - Check if `INFO: 200 OK` appears
   - If you see `INFO: 500`, there's an exception

2. **Check frontend console**:
   - Open DevTools (F12)
   - Look for network request to `/upload`
   - Check response body
   - Look for JavaScript errors

3. **Manual test**:
   ```bash
   # Test patient list endpoint
   curl http://localhost:8000/api/studies/3/patients
   
   # Should show your patient
   ```

4. **Refresh patient list**:
   - Click away from Case Studies
   - Click back to Case Studies
   - Patient should appear

---

## 📞 **Still Not Working?**

**Provide these logs**:

1. **Full backend upload logs** (from `📤 [UPLOAD]` to `INFO: 200/500`)
2. **Browser console errors** (F12 → Console tab)
3. **Network response** (F12 → Network tab → Click upload request → Response)
4. **Database check**:
   ```sql
   SELECT COUNT(*) FROM patients;
   SELECT COUNT(*) FROM study_patients WHERE study_id = 3;
   ```

---

**Upload debugging is now comprehensive! Check logs and follow steps above.** 🔍✨
