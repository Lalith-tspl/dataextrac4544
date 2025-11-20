import React, { useState, useEffect } from 'react';
import { LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, AreaChart, Area, ScatterChart, Scatter, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine } from 'recharts';
import { Upload, Users, Activity, TrendingUp, FileText, Download, Search, Filter, Menu, X, AlertCircle, CheckCircle, Clock, Heart, BarChart2, Eye, Sparkles, Zap, Database, RefreshCw, Folder, MessageCircle, GitCompare, Trash2, Plus, Phone, Mail, MoreVertical, List, Grid } from 'lucide-react';
import { api } from './api';
import StudyGallery from './components/StudyGallery';
import StudyWorkspace from './components/StudyWorkspace';
import CreateStudyModal from './components/CreateStudyModal';
import CaseStudyDashboard from './components/CaseStudyDashboard';
import ComparisonDashboard from './components/ComparisonDashboard';
import AIChatPanel from './components/AIChatPanel';
import PatientContextSelector from './components/PatientContextSelector';
import ClinicalResultsTable from './components/ClinicalResultsTable';

const MedicalDashboard = () => {
  const [activeTab, setActiveTab] = useState('upload');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [selectedPatients, setSelectedPatients] = useState(new Set());
  const [uploadedFiles, setUploadedFiles] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [processingStatus, setProcessingStatus] = useState({});
  const [extractedParameters, setExtractedParameters] = useState([]);
  const [dynamicCharts, setDynamicCharts] = useState([]);

  // Dynamic parameters from backend
  const [availableParameters, setAvailableParameters] = useState([]);
  const [parameterDetails, setParameterDetails] = useState([]);

  // Dynamic parameter categories based on actual extracted data
  const [parameterCategories, setParameterCategories] = useState({});

  // Real patients from backend
  const [patients, setPatients] = useState([]);

  // Dynamic test data from backend
  const [dynamicTestData, setDynamicTestData] = useState([]);

  // Dynamic reference ranges from backend
  const [referenceRanges, setReferenceRanges] = useState({});

  const [selectedParameters, setSelectedParameters] = useState([]);
  const [viewMode, setViewMode] = useState('auto'); // auto, trends, comparison, heatmap
  const [statusFilter, setStatusFilter] = useState('All Status');
  const [ageFilter, setAgeFilter] = useState('All Ages');
  const [genderFilter, setGenderFilter] = useState('All Genders');
  const [patientViewMode, setPatientViewMode] = useState('list'); // 'list' or 'grid'

  const [stats, setStats] = useState({
    totalPatients: 0,
    totalTests: 0,
    avgAge: 0,
    processed: 0,
    uniqueParameters: 0
  });

  // Case Study Management State
  const [studyView, setStudyView] = useState('gallery'); // 'gallery' or 'workspace'
  const [selectedStudyId, setSelectedStudyId] = useState(null);
  const [showCreateStudyModal, setShowCreateStudyModal] = useState(false);

  // Patient Context for Upload
  const [uploadPatientId, setUploadPatientId] = useState(null);

  // AI Chat State
  const [chatOpen, setChatOpen] = useState(false);

  // Upload section minimize state
  const [uploadSectionMinimized, setUploadSectionMinimized] = useState(false);

  const handleFileUpload = async (e) => {
    const files = Array.from(e.target.files);

    // Reset minimize state when starting new upload
    setUploadSectionMinimized(false);

    for (const file of files) {
      const fileObj = {
        file,
        id: Date.now() + Math.random(),
        status: 'uploading',
        progress: 0,
        extractedParams: []
      };

      setUploadedFiles([fileObj]); // Clear previous uploads and show only current

      try {
        // Real API call with patient context
        const response = await api.processDocument(file, uploadPatientId);

        if (response.data.success) {
          // Update file status
          setUploadedFiles(prev => prev.map(f =>
            f.id === fileObj.id
              ? {
                ...f,
                status: 'completed',
                progress: 100,
                extractedParams: response.data.extracted_parameters || [],
                patientId: response.data.patient_id,
                testDate: response.data.test_date
              }
              : f
          ));

          // Refresh data
          await loadPatients();
          await loadStats();
          await loadAvailableParameters();

          // If we have a selected patient, reload their data
          if (selectedPatient) {
            await loadPatientChartData(selectedPatient.id || selectedPatient.patient_id);
          }

          // Auto-minimize upload section after 1 second
          setTimeout(() => {
            setUploadSectionMinimized(true);
          }, 1000);
        } else {
          // Handle failure
          console.error('Upload failed:', response.data.error);
          setUploadedFiles(prev => prev.map(f =>
            f.id === fileObj.id ? { ...f, status: 'error', progress: 0, error: response.data.error } : f
          ));
        }
      } catch (error) {
        console.error('Upload failed:', error);
        setUploadedFiles(prev => prev.map(f =>
          f.id === fileObj.id ? { ...f, status: 'error', progress: 0 } : f
        ));
      }
    }
  };

  // Load functions
  const loadPatients = async () => {
    try {
      const response = await api.getPatients();
      setPatients(response.data);
    } catch (error) {
      console.error('Failed to load patients:', error);
    }
  };

  const loadStats = async () => {
    try {
      const response = await api.getStats();
      setStats(response.data);
    } catch (error) {
      console.error('Failed to load stats:', error);
    }
  };

  const loadAvailableParameters = async () => {
    try {
      const response = await api.getAvailableParameters();
      const params = response.data;
      setParameterDetails(params);

      const paramNames = params.map(p => p.name);
      setAvailableParameters(paramNames);

      // Auto-select first 4-6 parameters if none selected
      if (selectedParameters.length === 0 && paramNames.length > 0) {
        setSelectedParameters(paramNames.slice(0, Math.min(6, paramNames.length)));
      }

      // Build dynamic reference ranges from backend data
      const ranges = {};
      params.forEach(param => {
        if (param.name) {
          ranges[param.name] = {
            unit: param.unit || '',
            min: null,
            max: null
          };
        }
      });
      setReferenceRanges(ranges);

      // Group parameters by category dynamically
      const categories = {};
      params.forEach(param => {
        const category = param.category || 'Other Tests';
        if (!categories[category]) {
          categories[category] = [];
        }
        categories[category].push(param.name);
      });

      // If no categories from backend, create a default one
      if (Object.keys(categories).length === 0 && paramNames.length > 0) {
        categories['All Parameters'] = paramNames;
      }

      setParameterCategories(categories);
    } catch (error) {
      console.error('Failed to load parameters:', error);
    }
  };

  const loadPatientChartData = async (patientId) => {
    try {
      console.log('Loading chart data for patient:', patientId);
      const response = await api.getPatientChartData(patientId);
      console.log('Chart data response:', response.data);

      const chartData = response.data.data || [];
      const params = response.data.parameters || [];

      console.log('Setting chart data:', chartData);
      console.log('Setting parameters:', params);

      setDynamicTestData(chartData);
      if (params.length > 0) {
        setAvailableParameters(params);
        // Auto-select first few if none selected
        if (selectedParameters.length === 0) {
          setSelectedParameters(params.slice(0, Math.min(6, params.length)));
        }
      }

      // Also get patient parameters to extract reference ranges
      const paramsResponse = await api.getPatientParameters(patientId);
      console.log('Patient parameters:', paramsResponse.data);

      if (paramsResponse.data && paramsResponse.data.length > 0) {
        const ranges = { ...referenceRanges };
        paramsResponse.data.forEach(param => {
          if (param.normalized_name && !ranges[param.normalized_name]) {
            ranges[param.normalized_name] = {
              unit: param.unit || '',
              min: param.ref_min || null,
              max: param.ref_max || null
            };
          } else if (param.normalized_name && ranges[param.normalized_name]) {
            // Update if we have ref ranges
            if (param.ref_min) ranges[param.normalized_name].min = param.ref_min;
            if (param.ref_max) ranges[param.normalized_name].max = param.ref_max;
          }
        });
        setReferenceRanges(ranges);
        console.log('Updated reference ranges:', ranges);
      }
    } catch (error) {
      console.error('Failed to load chart data:', error);
    }
  };

  // Load data on mount
  useEffect(() => {
    loadPatients();
    loadStats();
    loadAvailableParameters();
  }, []);

  // Load chart data when patient is selected
  useEffect(() => {
    if (selectedPatient) {
      const patientId = selectedPatient.id || selectedPatient.patient_id;
      if (patientId) {
        // Extract numeric ID from format like "P001"
        const numericId = patientId.toString().replace(/\D/g, '');
        if (numericId) {
          loadPatientChartData(parseInt(numericId));
        }
      }
    }
  }, [selectedPatient]);

  const getParameterStatus = (param, value) => {
    const ref = referenceRanges[param];
    if (!ref) return 'unknown';

    if (ref.critical_low && value < ref.critical_low) return 'critical_low';
    if (ref.critical_high && value > ref.critical_high) return 'critical_high';
    if (value < ref.min) return 'low';
    if (value > ref.max) return 'high';
    return 'normal';
  };

  const generateDynamicCharts = () => {
    const charts = [];

    // If we have categories from backend, use them
    if (Object.keys(parameterCategories).length > 0) {
      Object.entries(parameterCategories).forEach(([category, params]) => {
        const availableInCategory = params.filter(p =>
          dynamicTestData.some(test => test[p] !== undefined)
        );

        if (availableInCategory.length > 0) {
          charts.push({
            category,
            parameters: availableInCategory,
            type: 'line'
          });
        }
      });
    } else if (availableParameters.length > 0 && dynamicTestData.length > 0) {
      // Fallback: create one chart with all available parameters
      const availableInData = availableParameters.filter(p =>
        dynamicTestData.some(test => test[p] !== undefined)
      );

      if (availableInData.length > 0) {
        charts.push({
          category: 'All Parameters',
          parameters: availableInData,
          type: 'line'
        });
      }
    }

    return charts;
  };

  const TabButton = ({ icon: Icon, label, id, badge }) => (
    <button
      onClick={() => setActiveTab(id)}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all ${activeTab === id
        ? 'bg-blue-50 text-blue-600 font-medium shadow-sm'
        : 'text-gray-600 hover:bg-gray-50'
        }`}
    >
      <Icon size={20} />
      <span className="flex-1 text-left">{label}</span>
      {badge && (
        <span className="bg-blue-600 text-white text-xs px-2 py-1 rounded-full">
          {badge}
        </span>
      )}
    </button>
  );

  const MetricCard = ({ icon: Icon, label, value, trend, color = 'blue', subtitle }) => (
    <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100 hover:shadow-md transition-all">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-gray-500 text-sm font-medium">{label}</p>
          <p className="text-3xl font-bold text-gray-900 mt-2">{value}</p>
          {subtitle && <p className="text-xs text-gray-500 mt-1">{subtitle}</p>}
          {trend && (
            <p className="text-green-600 text-sm mt-2 flex items-center gap-1">
              <TrendingUp size={14} />
              {trend}
            </p>
          )}
        </div>
        <div className={`bg-${color}-100 p-3 rounded-lg`}>
          <Icon className={`text-${color}-600`} size={24} />
        </div>
      </div>
    </div>
  );

  const ParameterCard = ({ param, value, trend }) => {
    const status = getParameterStatus(param, value);
    const ref = referenceRanges[param];

    const statusColors = {
      normal: 'bg-green-50 border-green-200 text-green-700',
      low: 'bg-yellow-50 border-yellow-200 text-yellow-700',
      high: 'bg-orange-50 border-orange-200 text-orange-700',
      critical_low: 'bg-red-50 border-red-200 text-red-700',
      critical_high: 'bg-red-50 border-red-200 text-red-700',
    };

    return (
      <div className={`p-4 rounded-lg border-2 ${statusColors[status] || 'bg-gray-50 border-gray-200'}`}>
        <div className="flex justify-between items-start mb-2">
          <p className="font-semibold capitalize">{param.replace(/_/g, ' ')}</p>
          {status !== 'normal' && <AlertCircle size={18} />}
        </div>
        <p className="text-2xl font-bold">{value} {ref?.unit}</p>
        {ref && (
          <p className="text-xs mt-1 opacity-70">
            Normal: {ref.min} - {ref.max} {ref.unit}
          </p>
        )}
        {trend && (
          <p className="text-xs mt-1 flex items-center gap-1">
            <TrendingUp size={12} />
            {trend}
          </p>
        )}
      </div>
    );
  };

  const DynamicChart = ({ category, parameters, data }) => {
    const colors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

    return (
      <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
        <div className="flex justify-between items-center mb-4">
          <div>
            <h3 className="font-semibold text-gray-900">{category}</h3>
            <p className="text-sm text-gray-500">{parameters.length} parameters tracked</p>
          </div>
          <Sparkles className="text-blue-600" size={20} />
        </div>

        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis dataKey="date" stroke="#6b7280" />
            <YAxis stroke="#6b7280" />
            <Tooltip
              contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
            />
            <Legend />
            {parameters.map((param, idx) => {
              const ref = referenceRanges[param];
              return (
                <React.Fragment key={param}>
                  <Line
                    type="monotone"
                    dataKey={param}
                    stroke={colors[idx % colors.length]}
                    strokeWidth={2.5}
                    dot={{ r: 5 }}
                    name={param.replace(/_/g, ' ').toUpperCase()}
                  />
                  {ref && ref.max && (
                    <ReferenceLine
                      y={ref.max}
                      stroke={colors[idx % colors.length]}
                      strokeDasharray="3 3"
                      opacity={0.3}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  };

  const ParameterSelector = () => (
    <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-gray-900">Select Parameters to Visualize</h3>
        <button
          onClick={() => setSelectedParameters(availableParameters.slice(0, 6))}
          className="text-sm text-blue-600 hover:text-blue-700"
        >
          Select Common
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
        {availableParameters.map(param => (
          <label key={param} className="flex items-center gap-2 p-2 hover:bg-gray-50 rounded cursor-pointer">
            <input
              type="checkbox"
              checked={selectedParameters.includes(param)}
              onChange={(e) => {
                if (e.target.checked) {
                  setSelectedParameters([...selectedParameters, param]);
                } else {
                  setSelectedParameters(selectedParameters.filter(p => p !== param));
                }
              }}
              className="rounded text-blue-600 focus:ring-blue-500"
            />
            <span className="text-sm text-gray-700 capitalize">{param.replace(/_/g, ' ')}</span>
          </label>
        ))}
      </div>

      <p className="text-xs text-gray-500 mt-3">
        {selectedParameters.length} parameter{selectedParameters.length !== 1 ? 's' : ''} selected
      </p>
    </div>
  );

  const dynamicChartGroups = generateDynamicCharts();

  return (
    <div className="flex h-screen bg-gray-50">
      {/* Sidebar */}
      <div
        className={`${sidebarOpen ? 'w-72' : 'w-0'
          } bg-white border-r border-gray-200 transition-all duration-300 overflow-hidden flex flex-col fixed md:relative h-full z-50 md:z-auto`}
      >
        <div className="p-6 flex-1 overflow-y-auto">
          <div className="flex items-center gap-3 mb-8">
            <div className="bg-gradient-to-br from-blue-600 to-cyan-600 p-2 rounded-lg">
              <Activity className="text-white" size={28} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">BioDocs AI</h1>
              <p className="text-xs text-gray-500">Medical Intelligence</p>
            </div>
          </div>

          <nav className="space-y-2">
            <TabButton icon={Upload} label="Upload & Process" id="upload" badge={uploadedFiles.length || null} />
            <TabButton icon={Users} label="Patient Records" id="patients" />
            <TabButton icon={Folder} label="Case Studies" id="studies" />
            <TabButton icon={Activity} label="Patient Dashboard" id="visualization" />
          </nav>

          <div className="mt-8 p-4 bg-gradient-to-br from-blue-50 to-blue-100 rounded-lg border border-blue-200">
            <div className="flex items-center gap-2 mb-2">
              <Zap className="text-blue-600" size={20} />
              <span className="font-semibold text-blue-900">Live System</span>
            </div>
            <p className="text-sm text-blue-700 mb-3">AI-powered extraction active</p>
            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-gray-600">Patients</span>
                <span className="font-semibold text-gray-900">{stats.totalPatients}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-gray-600">Parameters</span>
                <span className="font-semibold text-gray-900">{stats.uniqueParameters}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-gray-600">Tests</span>
                <span className="font-semibold text-gray-900">{stats.totalTests}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-gray-200 bg-gray-50">
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <Database size={16} />
            <span>Last sync: Just now</span>
          </div>
        </div>
      </div>

      {/* Overlay for mobile */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 z-40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main Content */}
      <div className="flex-1 overflow-auto">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
          <div className="px-4 sm:px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
              </button>
              <div>
                <h2 className="text-lg sm:text-xl md:text-2xl font-bold text-gray-900 flex items-center gap-2">
                  {activeTab === 'upload' && '📤 Upload & Process Documents'}
                  {activeTab === 'patients' && '👥 Patient Records'}
                  {activeTab === 'studies' && '📁 Case Studies'}
                  {activeTab === 'visualization' && '🏥 Patient Dashboard'}
                  {(activeTab === 'upload' || activeTab === 'visualization') && (
                    <span className="hidden sm:inline text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded-full">AI Powered</span>
                  )}
                </h2>
                <p className="hidden md:block text-sm text-gray-500">
                  {activeTab === 'upload' && 'AI extracts parameters dynamically from your medical reports'}
                  {activeTab === 'visualization' && 'Comprehensive patient health overview with historical trends'}
                  {activeTab === 'patients' && `Tracking ${availableParameters.length} unique parameters across ${patients.length} patients`}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Content Area */}
        <div className="p-4 sm:p-6">
          {/* Upload Tab */}
          {activeTab === 'upload' && (
            <div className="space-y-6">
              {/* Premium Upload Card */}
              <div className="bg-gradient-to-br from-white to-gray-50 rounded-2xl shadow-lg border border-gray-200 overflow-hidden">
                {/* Header */}
                <div className="bg-gradient-to-r from-blue-600 to-cyan-600 p-6">
                  <div className="flex items-center gap-3">
                    <div className="bg-white/20 backdrop-blur-sm p-3 rounded-xl">
                      <Upload className="text-white" size={24} />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-white">Upload Medical Documents</h3>
                      <p className="text-blue-100 text-sm">AI-powered extraction and analysis</p>
                    </div>
                  </div>
                </div>

                {/* Patient Context */}
                <div className="p-6 border-b border-gray-200 bg-white">
                  <PatientContextSelector
                    onSelect={setUploadPatientId}
                    selectedPatientId={uploadPatientId}
                    patients={patients}
                  />
                </div>

                {/* Upload Zone */}
                <div className="p-6">
                  <div className="relative bg-gradient-to-br from-blue-50 to-cyan-50 rounded-xl p-12 border-2 border-dashed border-blue-300 hover:border-blue-500 transition-all hover:shadow-md group cursor-pointer">
                    <input
                      type="file"
                      multiple
                      accept=".pdf,.jpg,.png,.jpeg"
                      onChange={handleFileUpload}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                    />
                    <div className="text-center">
                      <div className="bg-white p-5 rounded-2xl shadow-lg inline-block mb-4 group-hover:scale-110 transition-transform">
                        <Upload className="text-blue-600" size={40} />
                      </div>
                      <h3 className="text-xl font-bold text-gray-900 mb-2">
                        Drop your files here
                      </h3>
                      <p className="text-gray-600 mb-4 max-w-md mx-auto">
                        or click to browse from your computer
                      </p>
                      <div className="flex items-center justify-center gap-4 text-sm text-gray-500">
                        <div className="flex items-center gap-2">
                          <FileText size={16} />
                          <span>PDF</span>
                        </div>
                        <div className="w-1 h-1 bg-gray-400 rounded-full"></div>
                        <div className="flex items-center gap-2">
                          <FileText size={16} />
                          <span>JPG</span>
                        </div>
                        <div className="w-1 h-1 bg-gray-400 rounded-full"></div>
                        <div className="flex items-center gap-2">
                          <FileText size={16} />
                          <span>PNG</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {uploadedFiles.length > 0 && (
                <div className="bg-white rounded-2xl shadow-lg border border-gray-200 overflow-hidden">
                  <div
                    className="p-5 flex items-center justify-between cursor-pointer hover:bg-gray-50 transition-colors bg-gradient-to-r from-gray-50 to-white"
                    onClick={() => setUploadSectionMinimized(!uploadSectionMinimized)}
                  >
                    <div className="flex items-center gap-3">
                      <div className="bg-blue-100 p-2 rounded-lg">
                        <Activity className="text-blue-600" size={20} />
                      </div>
                      <div>
                        <h3 className="font-bold text-gray-900 flex items-center gap-2">
                          Processing Queue
                          {uploadedFiles.some(f => f.status === 'uploading') && (
                            <RefreshCw className="animate-spin text-blue-600" size={16} />
                          )}
                        </h3>
                        <p className="text-sm text-gray-500">{uploadedFiles.length} document{uploadedFiles.length !== 1 ? 's' : ''}</p>
                      </div>
                    </div>
                    <button className="text-gray-400 hover:text-gray-600 transition-colors">
                      {uploadSectionMinimized ? (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                      ) : (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                        </svg>
                      )}
                    </button>
                  </div>

                  {!uploadSectionMinimized && (
                    <div className="p-6 pt-0 space-y-3">
                      {uploadedFiles.map((fileObj) => (
                        <div key={fileObj.id} className="border border-gray-200 rounded-lg p-4">
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-3">
                              <FileText className="text-blue-600" size={24} />
                              <div>
                                <p className="font-medium text-gray-900">{fileObj.file.name}</p>
                                <p className="text-xs text-gray-500">{(fileObj.file.size / 1024).toFixed(2)} KB</p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {fileObj.status === 'completed' ? (
                                <CheckCircle className="text-green-600" size={20} />
                              ) : fileObj.status === 'error' ? (
                                <AlertCircle className="text-red-600" size={20} />
                              ) : (
                                <Clock className="text-blue-600 animate-pulse" size={20} />
                              )}
                              <span className={`text-sm font-medium capitalize ${fileObj.status === 'error' ? 'text-red-600' : ''}`}>
                                {fileObj.status}
                              </span>
                            </div>
                          </div>

                          {fileObj.status === 'error' && fileObj.error && (
                            <div className="mt-2 mb-2 p-3 bg-red-50 text-red-700 text-sm rounded-lg border border-red-100 flex items-start gap-2">
                              <AlertCircle size={16} className="mt-0.5 shrink-0" />
                              <span>{fileObj.error}</span>
                            </div>
                          )}

                          {fileObj.status !== 'completed' && (
                            <div className="bg-gray-200 rounded-full h-2 mb-2">
                              <div
                                className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                                style={{ width: `${fileObj.progress}%` }}
                              />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Enhanced Results Table - Always visible when data exists */}
              {uploadedFiles.some(f => f.extractedParams && f.extractedParams.length > 0) && (
                <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 rounded-xl shadow-2xl overflow-hidden">
                  <ClinicalResultsTable
                    parameters={uploadedFiles.find(f => f.extractedParams?.length > 0)?.extractedParams || []}
                    patientId={uploadedFiles.find(f => f.patientId)?.patientId}
                    testDate={uploadedFiles.find(f => f.extractedParams?.length > 0)?.testDate}
                  />
                </div>
              )}
            </div>
          )}

          {/* Patient Records Tab */}
          {activeTab === 'patients' && (
            <div className="space-y-6">
              {/* Stats Dashboard */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-gray-500 uppercase font-medium">Total Patients</p>
                      <p className="text-2xl font-bold text-gray-900 mt-1">{patients.length}</p>
                      <p className="text-xs text-green-600 mt-2 flex items-center gap-1">
                        <TrendingUp size={12} />
                        +12% from last month
                      </p>
                    </div>
                    <div className="p-3 bg-blue-100 rounded-xl">
                      <Users className="text-blue-600" size={20} />
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-gray-500 uppercase font-medium">Tests Today</p>
                      <p className="text-2xl font-bold text-gray-900 mt-1">24</p>
                      <p className="text-xs text-gray-600 mt-2">8 pending results</p>
                    </div>
                    <div className="p-3 bg-green-100 rounded-xl">
                      <Activity className="text-green-600" size={20} />
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-gray-500 uppercase font-medium">Critical Cases</p>
                      <p className="text-2xl font-bold text-red-600 mt-1">3</p>
                      <p className="text-xs text-red-600 mt-2 animate-pulse">Requires attention</p>
                    </div>
                    <div className="p-3 bg-red-100 rounded-xl">
                      <AlertCircle className="text-red-600" size={20} />
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-gray-500 uppercase font-medium">Pending Reports</p>
                      <p className="text-2xl font-bold text-amber-600 mt-1">8</p>
                      <p className="text-xs text-gray-600 mt-2">2 overdue</p>
                    </div>
                    <div className="p-3 bg-amber-100 rounded-xl">
                      <FileText className="text-amber-600" size={20} />
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="p-6 border-b border-gray-200 bg-gradient-to-r from-blue-50 to-indigo-50">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                    <div>
                      <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                        <Users className="text-blue-600" size={24} />
                        Patient Records
                        {patients.length > 0 && (
                          <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded-full text-xs font-medium">
                            {patients.length} Total
                          </span>
                        )}
                      </h3>
                      <p className="text-sm text-gray-600 mt-1">
                        Manage all patient records and their medical history
                      </p>
                    </div>

                    {/* Quick Actions */}
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => alert("Add Patient Modal - Coming Soon")}
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2"
                      >
                        <Plus size={16} />
                        Add Patient
                      </button>
                      <button
                        onClick={() => alert("Import functionality - Coming Soon")}
                        className="px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors flex items-center gap-2"
                      >
                        <Upload size={16} />
                        Import
                      </button>
                      <button
                        onClick={() => {
                          const csvContent = "data:text/csv;charset=utf-8,"
                            + "ID,Name,Age,Gender,Tests\n"
                            + patients.map(p => `${p.id},${p.name},${p.age},${p.gender},${p.tests}`).join("\n");
                          const encodedUri = encodeURI(csvContent);
                          window.open(encodedUri);
                        }}
                        className="px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors flex items-center gap-2"
                      >
                        <Download size={16} />
                        Export
                      </button>
                    </div>
                  </div>
                </div>

                {/* Filters and Search Bar */}
                <div className="p-4 bg-gray-50 border-b border-gray-200">
                  <div className="flex flex-col lg:flex-row gap-4">
                    {/* Search */}
                    <div className="flex-1 relative">
                      <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
                      <input
                        type="text"
                        placeholder="Search patients by name, ID, or condition..."
                        className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                    </div>

                    {/* Filters */}
                    <div className="flex gap-2">
                      <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        className="px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option>All Status</option>
                        <option>Critical</option>
                        <option>Normal</option>
                        <option>Recovered</option>
                      </select>

                      <select
                        value={ageFilter}
                        onChange={(e) => setAgeFilter(e.target.value)}
                        className="px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option>All Ages</option>
                        <option>0-18 (Child)</option>
                        <option>19-64 (Adult)</option>
                        <option>65+ (Senior)</option>
                      </select>

                      <select
                        value={genderFilter}
                        onChange={(e) => setGenderFilter(e.target.value)}
                        className="px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option>All Genders</option>
                        <option>Male</option>
                        <option>Female</option>
                        <option>Other</option>
                      </select>

                      <button className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors flex items-center gap-2">
                        <Filter size={16} />
                        More Filters
                      </button>
                    </div>

                    {/* View Mode Toggle */}
                    <div className="flex items-center gap-1 bg-white rounded-lg border border-gray-300 p-1">
                      <button
                        onClick={() => setPatientViewMode('list')}
                        className={`p-1.5 rounded ${patientViewMode === 'list' ? 'bg-blue-100 text-blue-600' : 'text-gray-400 hover:bg-gray-100'}`}
                      >
                        <List size={16} />
                      </button>
                      <button
                        onClick={() => setPatientViewMode('grid')}
                        className={`p-1.5 rounded ${patientViewMode === 'grid' ? 'bg-blue-100 text-blue-600' : 'text-gray-400 hover:bg-gray-100'}`}
                      >
                        <Grid size={16} />
                      </button>
                    </div>
                  </div>

                  {/* Active Filters */}
                  <div className="flex items-center gap-2 mt-3 flex-wrap">
                    <span className="text-sm text-gray-500">Active filters:</span>
                    {statusFilter !== 'All Status' && (
                      <span className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-xs font-medium flex items-center gap-1">
                        {statusFilter}
                        <button onClick={() => setStatusFilter('All Status')} className="ml-1 hover:text-blue-900">×</button>
                      </span>
                    )}
                    {ageFilter !== 'All Ages' && (
                      <span className="px-3 py-1 bg-purple-100 text-purple-700 rounded-full text-xs font-medium flex items-center gap-1">
                        {ageFilter}
                        <button onClick={() => setAgeFilter('All Ages')} className="ml-1 hover:text-purple-900">×</button>
                      </span>
                    )}
                    {genderFilter !== 'All Genders' && (
                      <span className="px-3 py-1 bg-green-100 text-green-700 rounded-full text-xs font-medium flex items-center gap-1">
                        {genderFilter}
                        <button onClick={() => setGenderFilter('All Genders')} className="ml-1 hover:text-green-900">×</button>
                      </span>
                    )}
                    {(statusFilter !== 'All Status' || ageFilter !== 'All Ages' || genderFilter !== 'All Genders') && (
                      <button
                        onClick={() => {
                          setStatusFilter('All Status');
                          setAgeFilter('All Ages');
                          setGenderFilter('All Genders');
                        }}
                        className="text-sm text-blue-600 hover:text-blue-800"
                      >
                        Clear all
                      </button>
                    )}
                  </div>
                </div>

                {/* Bulk Actions Bar */}
                {selectedPatients && selectedPatients.size > 0 && (
                  <div className="p-4 bg-blue-50 border-b border-blue-200 flex items-center justify-between">
                    <span className="text-sm font-medium text-blue-900">
                      {selectedPatients.size} patient(s) selected
                    </span>
                    <div className="flex items-center gap-2">
                      <button className="px-3 py-1 bg-white text-gray-700 rounded-lg hover:bg-gray-50 text-sm">
                        Export Selected
                      </button>
                      <button className="px-3 py-1 bg-white text-gray-700 rounded-lg hover:bg-gray-50 text-sm">
                        Send Email
                      </button>
                      <button className="px-3 py-1 bg-white text-gray-700 rounded-lg hover:bg-gray-50 text-sm">
                        Print Reports
                      </button>
                      <button className="px-3 py-1 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm">
                        Delete Selected
                      </button>
                    </div>
                  </div>
                )}

                {patients.length === 0 ? (
                  <div className="p-12 text-center">
                    <Users className="mx-auto text-gray-400 mb-4" size={48} />
                    <p className="text-gray-600 mb-4">No patients found. Upload a document to create a patient record.</p>
                    <button className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
                      Upload First Document
                    </button>
                  </div>
                ) : (
                  patientViewMode === 'list' ? (
                    <div className="overflow-x-auto">
                      <table className="w-full">
                        <thead className="bg-gray-50 border-b border-gray-200">
                          <tr>
                            <th className="w-12 px-6 py-3">
                              <input type="checkbox" className="rounded border-gray-300" />
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-100">
                              Patient ID ↓
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-100">
                              Name ↓
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                              Age
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                              Gender
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                              Status
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                              Tests
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                              Last Test
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                              Tags
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200">
                          {patients.filter(p => {
                            const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                              String(p.id).includes(searchQuery) ||
                              (p.patient_id && p.patient_id.toLowerCase().includes(searchQuery.toLowerCase()));
                            const matchesStatus = statusFilter === 'All Status' ||
                              (statusFilter === 'Critical' && p.tests > 5) ||
                              (statusFilter === 'Normal' && p.tests <= 5);
                            const matchesGender = genderFilter === 'All Genders' || p.gender === genderFilter;
                            let matchesAge = true;
                            if (ageFilter === '0-18 (Child)') matchesAge = p.age <= 18;
                            else if (ageFilter === '19-64 (Adult)') matchesAge = p.age > 18 && p.age <= 64;
                            else if (ageFilter === '65+ (Senior)') matchesAge = p.age > 64;

                            return matchesSearch && matchesStatus && matchesGender && matchesAge;
                          }).map((patient, index) => {
                            const isCritical = patient.tests > 5; // Example logic
                            const isNewPatient = index === 0; // Example logic

                            return (
                              <tr
                                key={patient.id}
                                className={`hover:bg-gray-50 transition-colors ${isCritical ? 'border-l-4 border-red-500 bg-red-50' :
                                  isNewPatient ? 'border-l-4 border-blue-500 bg-blue-50' : ''
                                  }`}
                              >
                                <td className="px-6 py-4">
                                  <input
                                    type="checkbox"
                                    className="rounded border-gray-300"
                                    checked={selectedPatients.has(patient.id)}
                                    onChange={(e) => {
                                      const newSelected = new Set(selectedPatients);
                                      if (e.target.checked) {
                                        newSelected.add(patient.id);
                                      } else {
                                        newSelected.delete(patient.id);
                                      }
                                      setSelectedPatients(newSelected);
                                    }}
                                  />
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap">
                                  <span className="text-sm font-mono text-blue-600 font-semibold">
                                    P{String(patient.id).padStart(3, '0')}
                                  </span>
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap">
                                  <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center text-white font-semibold">
                                      {patient.name.charAt(0)}
                                    </div>
                                    <div>
                                      <div className="text-sm font-medium text-gray-900">{patient.name}</div>
                                      <div className="text-xs text-gray-500">Last visit: {patient.lastTest || 'N/A'}</div>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap">
                                  <div className="text-sm text-gray-600">{patient.age} years</div>
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap">
                                  <div className="text-sm text-gray-600">{patient.gender}</div>
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap">
                                  {isCritical ? (
                                    <span className="px-2 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-800 flex items-center gap-1 w-fit">
                                      <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse"></span>
                                      Critical
                                    </span>
                                  ) : (
                                    <span className="px-2 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-800">
                                      Normal
                                    </span>
                                  )}
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap">
                                  <div className="flex items-center gap-2">
                                    <span className="px-2 py-1 text-xs font-semibold rounded-full bg-blue-100 text-blue-800">
                                      {patient.tests} test{patient.tests !== 1 ? 's' : ''}
                                    </span>
                                    {patient.tests > 3 && (
                                      <TrendingUp className="text-green-500" size={14} />
                                    )}
                                  </div>
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap">
                                  <div className="text-sm text-gray-600">{patient.lastTest}</div>
                                </td>
                                <td className="px-6 py-4">
                                  <button className="text-xs text-gray-400 hover:text-blue-600 flex items-center gap-1 border border-dashed border-gray-300 rounded px-2 py-1 hover:border-blue-300 transition-colors">
                                    <Plus size={12} /> Add Tag
                                  </button>
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap text-sm">
                                  <div className="flex items-center gap-1">
                                    <button
                                      onClick={() => {
                                        setSelectedPatient(patient);
                                        setActiveTab('visualization');
                                      }}
                                      className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                      title="View Dashboard"
                                    >
                                      <Eye size={16} />
                                    </button>
                                    <button
                                      onClick={async () => {
                                        if (window.confirm(`Delete patient ${patient.name}?`)) {
                                          try {
                                            await api.deletePatient(patient.id);
                                            await loadPatients();
                                            await loadStats();
                                          } catch (e) {
                                            alert('Failed to delete: ' + e.message);
                                          }
                                        }
                                      }}
                                      className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                      title="Delete Patient"
                                    >
                                      <Trash2 size={16} />
                                    </button>
                                    <button className="p-2 text-gray-600 hover:bg-gray-50 rounded-lg transition-colors" title="Download Report">
                                      <Download size={16} />
                                    </button>
                                    <div className="relative inline-block">
                                      <button className="p-2 text-gray-600 hover:bg-gray-50 rounded-lg transition-colors" title="More Options">
                                        <MoreVertical size={16} />
                                      </button>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                      {patients.filter(p => {
                        const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          String(p.id).includes(searchQuery) ||
                          (p.patient_id && p.patient_id.toLowerCase().includes(searchQuery.toLowerCase()));
                        const matchesStatus = statusFilter === 'All Status' ||
                          (statusFilter === 'Critical' && p.tests > 5) ||
                          (statusFilter === 'Normal' && p.tests <= 5);
                        const matchesGender = genderFilter === 'All Genders' || p.gender === genderFilter;
                        let matchesAge = true;
                        if (ageFilter === '0-18 (Child)') matchesAge = p.age <= 18;
                        else if (ageFilter === '19-64 (Adult)') matchesAge = p.age > 18 && p.age <= 64;
                        else if (ageFilter === '65+ (Senior)') matchesAge = p.age > 64;

                        return matchesSearch && matchesStatus && matchesGender && matchesAge;
                      }).map((patient) => (
                        <div key={patient.id} className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 hover:shadow-md transition-shadow">
                          <div className="flex items-start justify-between mb-4">
                            <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center text-white font-bold text-xl">
                              {patient.name.charAt(0)}
                            </div>
                            <span className={`px-2 py-1 text-xs font-semibold rounded-full ${patient.tests > 5 ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}`}>
                              {patient.tests > 5 ? 'Critical' : 'Normal'}
                            </span>
                          </div>
                          <h3 className="text-lg font-semibold text-gray-900 mb-1">{patient.name}</h3>
                          <p className="text-sm text-gray-500 mb-4">ID: P{String(patient.id).padStart(3, '0')}</p>

                          <div className="space-y-2 mb-6">
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-500">Age/Gender:</span>
                              <span className="text-gray-900 font-medium">{patient.age} / {patient.gender}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-500">Total Tests:</span>
                              <span className="text-gray-900 font-medium">{patient.tests}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-500">Last Visit:</span>
                              <span className="text-gray-900 font-medium">{patient.lastTest || 'N/A'}</span>
                            </div>
                          </div>

                          <div className="flex gap-2">
                            <button
                              onClick={() => {
                                setSelectedPatient(patient);
                                setActiveTab('visualization');
                              }}
                              className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
                            >
                              View Profile
                            </button>
                            <button className="p-2 text-gray-500 hover:bg-gray-100 rounded-lg border border-gray-200">
                              <MoreVertical size={18} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {/* Pagination */}
                {patients.length > 0 && (
                  <div className="px-6 py-4 border-t border-gray-200 flex items-center justify-between">
                    <div className="text-sm text-gray-700">
                      Showing <span className="font-medium">1</span> to <span className="font-medium">10</span> of{' '}
                      <span className="font-medium">{patients.length}</span> results
                    </div>
                    <div className="flex items-center gap-2">
                      <button className="px-3 py-1 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">
                        Previous
                      </button>
                      <button className="px-3 py-1 text-sm bg-blue-600 text-white rounded-lg">1</button>
                      <button className="px-3 py-1 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">2</button>
                      <button className="px-3 py-1 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">3</button>
                      <button className="px-3 py-1 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        {/* AI Visualization Tab */}
        {activeTab === 'visualization' && (
          <div className="space-y-6">
            {selectedPatient ? (
              <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 rounded-xl shadow-2xl overflow-hidden">
                <ClinicalResultsTable
                  parameters={availableParameters} // Pass available parameters or fetch specific patient params
                  patientId={selectedPatient.id || selectedPatient.patient_id}
                  defaultShowTrends={true}
                />
              </div>
            ) : (
              <>
                <div className="bg-gradient-to-r from-purple-50 to-blue-50 rounded-xl p-6 border border-purple-200">
                  <div className="flex items-center gap-3 mb-2">
                    <Sparkles className="text-purple-600" size={28} />
                    <h3 className="text-xl font-bold text-gray-900">Smart Visualization Engine</h3>
                  </div>
                  <p className="text-gray-600">
                    Charts automatically generated based on extracted parameters. No manual configuration needed!
                  </p>
                </div>

                <ParameterSelector />

                {selectedParameters.length === 0 ? (
                  <div className="bg-white rounded-xl p-12 text-center border border-gray-200">
                    <Eye className="mx-auto text-gray-400 mb-4" size={48} />
                    <p className="text-gray-600">Select parameters above to generate visualizations</p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {/* Multi-parameter trend chart */}
                    <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
                      <h3 className="font-semibold text-gray-900 mb-4">Selected Parameters - Combined View</h3>
                      <ResponsiveContainer width="100%" height={400}>
                        <LineChart data={dynamicTestData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                          <XAxis dataKey="date" stroke="#6b7280" />
                          <YAxis stroke="#6b7280" />
                          <Tooltip
                            contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
                          />
                          <Legend />
                          {selectedParameters.map((param, idx) => {
                            const colors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];
                            return (
                              <Line
                                key={param}
                                type="monotone"
                                dataKey={param}
                                stroke={colors[idx % colors.length]}
                                strokeWidth={3}
                                dot={{ r: 6 }}
                                name={param.replace(/_/g, ' ').toUpperCase()}
                              />
                            );
                          })}
                        </LineChart>
                      </ResponsiveContainer>
                    </div>

                    {/* Individual parameter cards with mini charts */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      {selectedParameters.map((param) => {
                        const latestValue = dynamicTestData[dynamicTestData.length - 1]?.[param];
                        const previousValue = dynamicTestData[dynamicTestData.length - 2]?.[param];
                        const trend = latestValue && previousValue
                          ? `${((latestValue - previousValue) / previousValue * 100).toFixed(1)}%`
                          : null;

                        return (
                          <div key={param} className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
                            <h4 className="font-semibold text-gray-900 mb-3 capitalize">
                              {param.replace(/_/g, ' ')}
                            </h4>
                            <ResponsiveContainer width="100%" height={150}>
                              <AreaChart data={dynamicTestData}>
                                <defs>
                                  <linearGradient id={`gradient-${param}`} x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                                  </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                                <XAxis dataKey="date" hide />
                                <YAxis hide />
                                <Tooltip />
                                <Area
                                  type="monotone"
                                  dataKey={param}
                                  stroke="#3b82f6"
                                  fill={`url(#gradient-${param})`}
                                  strokeWidth={2}
                                />
                                {referenceRanges[param]?.max && (
                                  <ReferenceLine y={referenceRanges[param].max} stroke="#ef4444" strokeDasharray="3 3" />
                                )}
                              </AreaChart>
                            </ResponsiveContainer>
                            {latestValue && (
                              <div className="mt-3">
                                <p className="text-2xl font-bold text-gray-900">
                                  {latestValue} {referenceRanges[param]?.unit}
                                </p>
                                {trend && (
                                  <p className={`text-sm ${parseFloat(trend) > 0 ? 'text-green-600' : 'text-red-600'}`}>
                                    {trend} from last test
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Dynamic Trends Tab */}
        {activeTab === 'trends' && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-gray-900">View Mode</h3>
                <div className="flex gap-2">
                  {['auto', 'trends', 'heatmap'].map(mode => (
                    <button
                      key={mode}
                      onClick={() => setViewMode(mode)}
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${viewMode === mode
                        ? 'bg-blue-600 text-white'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                        }`}
                    >
                      {mode.charAt(0).toUpperCase() + mode.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {viewMode === 'auto' && (
              <div className="space-y-6">
                {dynamicChartGroups.length > 0 ? (
                  dynamicChartGroups.map((group) => (
                    <DynamicChart
                      key={group.category}
                      category={group.category}
                      parameters={group.parameters}
                      data={dynamicTestData}
                    />
                  ))
                ) : (
                  <div className="bg-white rounded-xl p-12 text-center border-2 border-dashed border-gray-300">
                    <TrendingUp className="mx-auto text-gray-400 mb-4" size={64} />
                    <h3 className="text-xl font-semibold text-gray-900 mb-2">No Data Available</h3>
                    <p className="text-gray-600">Please select a patient with test history to view trends</p>
                  </div>
                )}
              </div>
            )}

            {viewMode === 'trends' && (
              <div className="space-y-6">
                {availableParameters.length > 0 ? (
                  availableParameters.map((param) => {
                    const paramData = dynamicTestData.filter(test => test[param] !== undefined && test[param] !== null);
                    if (paramData.length === 0) return null;

                    return (
                      <div key={param} className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
                        <h3 className="font-semibold text-gray-900 mb-4 capitalize flex items-center gap-2">
                          <TrendingUp size={20} className="text-blue-600" />
                          {param.replace(/_/g, ' ')}
                        </h3>
                        <ResponsiveContainer width="100%" height={250}>
                          <LineChart data={dynamicTestData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                            <XAxis
                              dataKey="date"
                              stroke="#374151"
                              style={{ fontSize: '12px' }}
                              angle={-45}
                              textAnchor="end"
                              height={80}
                            />
                            <YAxis
                              stroke="#374151"
                              style={{ fontSize: '12px' }}
                            />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: 'white',
                                border: '2px solid #3b82f6',
                                borderRadius: '8px',
                                padding: '12px'
                              }}
                            />
                            <Line
                              type="monotone"
                              dataKey={param}
                              stroke="#3b82f6"
                              strokeWidth={3}
                              dot={{ fill: '#3b82f6', r: 6 }}
                              name={param.replace(/_/g, ' ').toUpperCase()}
                            />
                            {referenceRanges[param] && (
                              <>
                                <ReferenceLine
                                  y={referenceRanges[param].min}
                                  stroke="#10b981"
                                  strokeDasharray="3 3"
                                  label={{ value: 'Min', position: 'right', fill: '#10b981' }}
                                />
                                <ReferenceLine
                                  y={referenceRanges[param].max}
                                  stroke="#ef4444"
                                  strokeDasharray="3 3"
                                  label={{ value: 'Max', position: 'right', fill: '#ef4444' }}
                                />
                              </>
                            )}
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    );
                  })
                ) : (
                  <div className="bg-white rounded-xl p-12 text-center border-2 border-dashed border-gray-300">
                    <TrendingUp className="mx-auto text-gray-400 mb-4" size={64} />
                    <h3 className="text-xl font-semibold text-gray-900 mb-2">No Parameters Available</h3>
                    <p className="text-gray-600">Please select a patient to view parameter trends</p>
                  </div>
                )}
              </div>
            )}

            {viewMode === 'heatmap' && (
              <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
                <h3 className="font-semibold text-gray-900 mb-4 flex items-center justify-between">
                  <span>Parameter Heatmap</span>
                  <span className="text-sm text-gray-500 font-normal">
                    Showing {Math.min(availableParameters.length, 40)} parameters
                  </span>
                </h3>
                {availableParameters.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
                    {availableParameters.slice(0, 40).map((param) => {
                      const latestValue = dynamicTestData[dynamicTestData.length - 1]?.[param];
                      const status = latestValue ? getParameterStatus(param, latestValue) : 'unknown';
                      const statusColors = {
                        normal: 'bg-green-100 border-green-300',
                        low: 'bg-yellow-100 border-yellow-300',
                        high: 'bg-orange-100 border-orange-300',
                        critical_low: 'bg-red-100 border-red-300',
                        critical_high: 'bg-red-100 border-red-300',
                        unknown: 'bg-gray-100 border-gray-300'
                      };

                      return (
                        <div
                          key={param}
                          className={`p-3 rounded-lg border-2 ${statusColors[status]} hover:scale-105 transition-transform cursor-pointer`}
                          title={`${param}: ${latestValue || 'N/A'}`}
                        >
                          <p className="text-xs font-medium text-gray-700 truncate capitalize">
                            {param.replace(/_/g, ' ')}
                          </p>
                          {latestValue && (
                            <p className="text-sm font-bold text-gray-900 mt-1">
                              {latestValue}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-12 text-center border-2 border-dashed border-gray-300 rounded-xl">
                    <Activity className="mx-auto text-gray-400 mb-4" size={64} />
                    <h3 className="text-xl font-semibold text-gray-900 mb-2">No Parameters Available</h3>
                    <p className="text-gray-600">Please select a patient to view the heatmap</p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Comparison Tab */}
        {activeTab === 'comparison' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-6">
              <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
                <h3 className="font-semibold text-gray-900 mb-4">Latest Test Results</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {availableParameters.slice(0, 12).map((param) => {
                    const latestValue = dynamicTestData[dynamicTestData.length - 1]?.[param];
                    const previousValue = dynamicTestData[dynamicTestData.length - 2]?.[param];
                    const trend = latestValue && previousValue
                      ? `${((latestValue - previousValue) / previousValue * 100).toFixed(1)}%`
                      : null;

                    return latestValue ? (
                      <ParameterCard
                        key={param}
                        param={param}
                        value={latestValue}
                        trend={trend}
                      />
                    ) : null;
                  })}
                </div>
              </div>

              <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
                <h3 className="font-semibold text-gray-900 mb-4">Parameter Comparison - Bar Chart</h3>
                <ResponsiveContainer width="100%" height={400}>
                  <BarChart data={dynamicTestData[dynamicTestData.length - 1] ?
                    Object.entries(dynamicTestData[dynamicTestData.length - 1])
                      .filter(([key]) => key !== 'date' && availableParameters.includes(key))
                      .slice(0, 10)
                      .map(([key, value]) => ({ name: key.replace(/_/g, ' '), value }))
                    : []
                  }>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="name" angle={-45} textAnchor="end" height={100} />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="value" fill="#3b82f6" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}



        {/* Reports Tab */}
        {activeTab === 'reports' && (
          <div className="space-y-6">
            <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-xl p-8 border border-blue-200">
              <h3 className="text-2xl font-bold text-gray-900 mb-2">Export Dynamic Data</h3>
              <p className="text-gray-600 mb-6">All extracted parameters included automatically</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                <button className="bg-white p-6 rounded-lg shadow-sm hover:shadow-md transition-all border border-gray-200">
                  <FileText className="text-green-600 mb-3" size={32} />
                  <p className="font-semibold text-gray-900 mb-1">Excel Export</p>
                  <p className="text-xs text-gray-500">{stats.uniqueParameters} parameters included</p>
                </button>
                <button className="bg-white p-6 rounded-lg shadow-sm hover:shadow-md transition-all border border-gray-200">
                  <FileText className="text-blue-600 mb-3" size={32} />
                  <p className="font-semibold text-gray-900 mb-1">CSV Export</p>
                  <p className="text-xs text-gray-500">Wide & long format available</p>
                </button>
                <button className="bg-white p-6 rounded-lg shadow-sm hover:shadow-md transition-all border border-gray-200">
                  <FileText className="text-orange-600 mb-3" size={32} />
                  <p className="font-semibold text-gray-900 mb-1">JSON Export</p>
                  <p className="text-xs text-gray-500">Full structured data</p>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Case Studies Tab */}
        {activeTab === 'studies' && (
          <CaseStudyDashboard />
        )}

        {/* Smart Comparison Tab */}
        {activeTab === 'smart-comparison' && (
          <ComparisonDashboard />
        )}
      </div>
    </div>

      {/* Floating AI Chat Button */ }
  <button
    onClick={() => setChatOpen(!chatOpen)}
    className="fixed bottom-6 right-6 w-14 h-14 bg-gradient-to-br from-purple-600 to-blue-600 rounded-full shadow-lg hover:shadow-xl transition-all z-40 flex items-center justify-center"
    title="AI Assistant"
  >
    <MessageCircle className="w-6 h-6 text-white" />
  </button>

  {/* AI Chat Panel */ }
  {
    chatOpen && (
      <AIChatPanel
        studyId={selectedStudyId}
        patientId={selectedPatient?.patient_id}
        context={{ activeTab, selectedParameters }}
        onClose={() => setChatOpen(false)}
      />
    )
  }
    </div >
  );
};

export default MedicalDashboard;