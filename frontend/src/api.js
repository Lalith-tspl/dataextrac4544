import axios from 'axios';

const API_BASE =
  process.env.REACT_APP_API_BASE ||
  process.env.REACT_APP_API_URL ||
  '/api';

console.log('[API] API_BASE configured as:', API_BASE);
console.log('[API] REACT_APP_API_BASE:', process.env.REACT_APP_API_BASE);
console.log('[API] REACT_APP_API_URL:', process.env.REACT_APP_API_URL);

export const api = {
  // System & Stats
  getStats: () => axios.get(`${API_BASE}/stats`),
  getAvailableParameters: () => axios.get(`${API_BASE}/parameters/available`),

  // Patients
  getPatients: () => axios.get(`${API_BASE}/patients`),
  getPatientDetails: (id) => axios.get(`${API_BASE}/patients/${id}`),
  getPatientTests: (id) => axios.get(`${API_BASE}/patients/${id}/tests`),
  getPatientParameters: (id) => axios.get(`${API_BASE}/patients/${id}/parameters`),
  getPatientChartData: (id) => axios.get(`${API_BASE}/patients/${id}/chart-data`),
  deletePatient: (id) => axios.delete(`${API_BASE}/patients/${id}`),
  deleteTest: (testId) => axios.delete(`${API_BASE}/tests/${testId}`),

  // Document Processing
  processDocument: (file, patientId = null) => {
    const formData = new FormData();
    formData.append('file', file);
    if (patientId) {
      formData.append('patient_id', patientId);
    }
    return axios.post(`${API_BASE}/process-document`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
  },

  processDocumentsBatch: (files) => {
    const formData = new FormData();
    files.forEach(file => formData.append('files', file));
    return axios.post(`${API_BASE}/process-documents-batch`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
  },

  // Export
  exportExcel: () => axios.get(`${API_BASE}/export/excel`, { responseType: 'blob' }),
  exportPatientExcel: (id) => axios.get(`${API_BASE}/export/patient/${id}/excel`, { responseType: 'blob' }),
  exportPatientMarkdown: (id) => axios.get(`${API_BASE}/export/patient/${id}/markdown`, { responseType: 'blob' }),

  // Analytics
  getPopulationAnalytics: () => axios.get(`${API_BASE}/analytics/population`),

  // Health
  healthCheck: () => axios.get(`${API_BASE}/health`)
};

// Case Studies API
api.studies = {
  list: () => axios.get(`${API_BASE}/studies`),
  get: (studyId) => axios.get(`${API_BASE}/studies/${studyId}`),
  stats: (studyId) => axios.get(`${API_BASE}/studies/${studyId}/stats`),
  create: (payload) => axios.post(`${API_BASE}/studies/create`, payload),
  upload: (studyId, file) => {
    const formData = new FormData();
    formData.append('file', file);
    return axios.post(`${API_BASE}/studies/${studyId}/upload`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  uploadBatch: (studyId, files) => {
    const formData = new FormData();
    files.forEach(f => formData.append('files', f));
    return axios.post(`${API_BASE}/studies/${studyId}/upload-batch`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  patients: {
    list: (studyId) => axios.get(`${API_BASE}/studies/${studyId}/patients`),
    add: (studyId, patientCode, groupId = null) =>
      axios.post(`${API_BASE}/studies/${studyId}/patients/add`, {
        patient_code: patientCode,
        group_id: groupId
      }),
    addById: (studyId, patientId, groupId = null) =>
      axios.post(`${API_BASE}/studies/${studyId}/patients/${patientId}/add`, { group_id: groupId }),
    remove: (studyId, patientId) => axios.delete(`${API_BASE}/studies/${studyId}/patients/${patientId}`),
  },
  groups: {
    list: (studyId) => axios.get(`${API_BASE}/studies/${studyId}/groups`),
    create: (studyId, payload) => axios.post(`${API_BASE}/studies/${studyId}/groups/create`, payload),
    addPatients: (studyId, groupId, ids) => axios.post(`${API_BASE}/studies/${studyId}/groups/${groupId}/add-patients`, { patient_ids: ids }),
    removePatient: (studyId, groupId, patientId) => axios.delete(`${API_BASE}/studies/${studyId}/groups/${groupId}/patients/${patientId}`),
  },
  parameters: {
    available: (studyId) => axios.get(`${API_BASE}/studies/${studyId}/available-parameters`),
    select: (studyId, parameters) => axios.post(`${API_BASE}/studies/${studyId}/select-parameters`, { parameters }),
    selected: (studyId) => axios.get(`${API_BASE}/studies/${studyId}/selected-parameters`),
  },
  analytics: {
    correlation: (studyId, payload) => axios.post(`${API_BASE}/studies/${studyId}/analytics/correlation`, payload),
    groupComparison: (studyId, payload) => axios.post(`${API_BASE}/studies/${studyId}/analytics/group-comparison`, payload),
    trends: (studyId, payload) => axios.post(`${API_BASE}/studies/${studyId}/analytics/trends`, payload),
    outliers: (studyId, parameter, method = 'iqr') => axios.get(`${API_BASE}/studies/${studyId}/analytics/outliers/${parameter}?method=${method}`),
    full: (studyId, payload) => axios.post(`${API_BASE}/studies/${studyId}/analytics/full`, payload),
  },
  findings: {
    get: (studyId) => axios.get(`${API_BASE}/studies/${studyId}/findings`),
  },
  export: {
    preview: (studyId) => axios.get(`${API_BASE}/studies/${studyId}/export/preview`),
    json: (studyId) => axios.get(`${API_BASE}/studies/${studyId}/export/json`),
    excel: (studyId) => axios.get(`${API_BASE}/studies/${studyId}/export/excel`, { responseType: 'blob' }),
    csv: (studyId) => axios.get(`${API_BASE}/studies/${studyId}/export/csv`, { responseType: 'blob' }),
  },
};

// ═══════════════════════════════════════════════════════════════
// COMPARISON & ANALYTICS API
// ═══════════════════════════════════════════════════════════════
api.comparison = {
  crossStudy: (studyIds, parameters) =>
    axios.post(`${API_BASE}/comparison/cross-study`, { study_ids: studyIds, parameters }),

  statisticalTest: (testType, groups, groupNames = null) =>
    axios.post(`${API_BASE}/comparison/statistical-test`, {
      test_type: testType,
      groups,
      group_names: groupNames
    }),

  correlationMatrix: (studyId, parameters = null) =>
    axios.post(`${API_BASE}/comparison/correlation-matrix`, {
      study_id: studyId,
      parameters
    }),

  cohortMatching: (studyId, patientId, topN = 5) =>
    axios.get(`${API_BASE}/comparison/cohort-matching/${studyId}/${patientId}?top_n=${topN}`),
};

// ═══════════════════════════════════════════════════════════════
// AI CHAT API
// ═══════════════════════════════════════════════════════════════
api.chat = {
  sendMessage: (message, studyId = null, patientId = null, context = null) =>
    axios.post(`${API_BASE}/chat/message`, {
      message,
      study_id: studyId,
      patient_id: patientId,
      context
    }),

  getHistory: (studyId = null, patientId = null, limit = 50) =>
    axios.post(`${API_BASE}/chat/history`, {
      study_id: studyId,
      patient_id: patientId,
      limit
    }),

  clearHistory: (studyId) =>
    axios.delete(`${API_BASE}/chat/history/${studyId}`),

  getSuggestions: (studyId) =>
    axios.get(`${API_BASE}/chat/suggestions/${studyId}`),
};

// ═══════════════════════════════════════════════════════════════
// AI ANALYSIS API
// ═══════════════════════════════════════════════════════════════
api.aiAnalysis = {
  analyzeParameters: (analysisData) =>
    axios.post(`${API_BASE}/ai/analyze-parameters`, analysisData),
};
