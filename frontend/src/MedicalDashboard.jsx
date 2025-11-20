import React, { useState, useEffect } from 'react';
import { LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, AreaChart, Area, ScatterChart, Scatter, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine } from 'recharts';
import { Upload, Users, Activity, TrendingUp, FileText, Download, Search, Filter, Menu, X, AlertCircle, CheckCircle, Clock, Heart, BarChart2, Eye, Sparkles, Zap, Database, RefreshCw, Folder, MessageCircle, GitCompare, Trash2, Plus, Phone, Mail, MoreVertical, List, Grid, ChevronRight, Bell, Settings, User } from 'lucide-react';
import { api } from './api';
import StudyGallery from './components/StudyGallery';
import StudyWorkspace from './components/StudyWorkspace';
import CreateStudyModal from './components/CreateStudyModal';
import CaseStudyDashboard from './components/CaseStudyDashboard';
import ComparisonDashboard from './components/ComparisonDashboard';
import AIChatPanel from './components/AIChatPanel';
import PatientContextSelector from './components/PatientContextSelector';
import ClinicalResultsTable from './components/ClinicalResultsTable';

// --- Premium UI Components ---
const GlassCard = ({ children, className = "", hoverEffect = false }) => {
  // Check if overflow-visible is in className, otherwise use overflow-hidden
  const overflowClass = className.includes('overflow-') ? '' : 'overflow-hidden';
  
  return (
    <div className={`
      relative ${overflowClass}
      bg-white/70 backdrop-blur-xl 
      border border-white/40 shadow-[0_8px_30px_rgb(0,0,0,0.04)]
      rounded-3xl transition-all duration-300
      ${hoverEffect ? 'hover:shadow-[0_8px_30px_rgba(59,130,246,0.1)] hover:-translate-y-1' : ''}
      ${className}
    `}>
      <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-400/0 via-blue-400/20 to-blue-400/0" />
      {children}
    </div>
  );
};

const StatCard = ({ icon: Icon, label, value, trend, color = "blue" }) => {
  const colors = {
    blue: "text-blue-600 bg-blue-50 ring-blue-100",
    green: "text-emerald-600 bg-emerald-50 ring-emerald-100",
    purple: "text-purple-600 bg-purple-50 ring-purple-100",
    orange: "text-orange-600 bg-orange-50 ring-orange-100",
  };

  return (
    <GlassCard hoverEffect className="p-6">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-medium text-slate-500 tracking-wide uppercase">{label}</p>
          <h3 className="text-3xl font-bold text-slate-800 mt-2 tracking-tight">{value}</h3>
          {trend && (
            <div className="flex items-center gap-1 mt-2 text-emerald-600 bg-emerald-50/50 w-fit px-2 py-0.5 rounded-full">
              <TrendingUp size={14} />
              <span className="text-xs font-bold">{trend}</span>
            </div>
          )}
        </div>
        <div className={`p-3 rounded-2xl ring-4 ring-opacity-50 ${colors[color]}`}>
          <Icon size={24} />
        </div>
      </div>
      <div className={`absolute -bottom-4 -right-4 w-24 h-24 rounded-full opacity-10 blur-2xl bg-${color}-500`} />
    </GlassCard>
  );
};

const StatusBadge = ({ status }) => {
  const styles = {
    completed: "bg-emerald-100/80 text-emerald-700 border-emerald-200",
    uploading: "bg-blue-100/80 text-blue-700 border-blue-200",
    error: "bg-red-100/80 text-red-700 border-red-200",
    critical: "bg-rose-100/80 text-rose-700 border-rose-200",
    normal: "bg-teal-100/80 text-teal-700 border-teal-200",
    unknown: "bg-slate-100/80 text-slate-600 border-slate-200",
  };

  const config = styles[status?.toLowerCase()] || styles.unknown;

  return (
    <span className={`px-3 py-1 rounded-full text-xs font-bold border backdrop-blur-md shadow-sm flex items-center gap-1.5 w-fit ${config}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
      {status?.charAt(0).toUpperCase() + status?.slice(1)}
    </span>
  );
};

const MedicalDashboard = () => {
  const [activeTab, setActiveTab] = useState('upload');
  // Start sidebar closed on mobile, open on desktop
  const [sidebarOpen, setSidebarOpen] = useState(window.innerWidth >= 1024);
  
  // Debug: Log sidebar state changes
  useEffect(() => {
    console.log('[SIDEBAR] State changed to:', sidebarOpen);
  }, [sidebarOpen]);
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [selectedPatientForTag, setSelectedPatientForTag] = useState(null);
  const [newTag, setNewTag] = useState('');
  const [patientTags, setPatientTags] = useState(() => {
    // Load tags from localStorage on init
    const saved = localStorage.getItem('patientTags');
    return saved ? JSON.parse(saved) : {};
  });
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
      console.log('[MedicalDashboard] Loading patients...');
      console.log('[MedicalDashboard] API endpoint:', '/api/patients');
      
      const response = await api.getPatients();
      
      console.log('[MedicalDashboard] ✅ Response received');
      console.log('[MedicalDashboard] Response status:', response.status);
      console.log('[MedicalDashboard] Response data:', response.data);
      console.log('[MedicalDashboard] Data type:', typeof response.data);
      console.log('[MedicalDashboard] Is array?', Array.isArray(response.data));
      
      if (response.data && Array.isArray(response.data)) {
        console.log('[MedicalDashboard] ✅ Setting', response.data.length, 'patients');
        setPatients(response.data);
      } else {
        console.warn('[MedicalDashboard] ⚠️ No patient data or invalid format');
        setPatients([]);
      }
    } catch (error) {
      console.error('[MedicalDashboard] ❌ Failed to load patients:', error);
      console.error('[MedicalDashboard] Error type:', error.name);
      console.error('[MedicalDashboard] Error message:', error.message);
      if (error.response) {
        console.error('[MedicalDashboard] Response status:', error.response.status);
        console.error('[MedicalDashboard] Response data:', error.response.data);
      } else if (error.request) {
        console.error('[MedicalDashboard] No response received. Request:', error.request);
      }
      setPatients([]);
    }
  };

  const loadStats = async () => {
    try {
      console.log('[MedicalDashboard] Loading stats...');
      const response = await api.getStats();
      console.log('[MedicalDashboard] Stats loaded:', response.data);
      setStats(response.data);
    } catch (error) {
      console.error('[MedicalDashboard] Failed to load stats:', error);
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

  // Save tags to localStorage whenever they change
  useEffect(() => {
    localStorage.setItem('patientTags', JSON.stringify(patientTags));
  }, [patientTags]);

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
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = () => setIsDragging(false);
  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    handleFileUpload({ target: { files } });
  };

  // Custom Tooltip for Charts
  const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-white/90 backdrop-blur-xl p-4 rounded-2xl shadow-xl border border-white/50">
          <p className="font-bold text-slate-700 mb-2">{label}</p>
          {payload.map((p, index) => (
            <div key={index} className="flex items-center gap-2 text-sm mb-1">
              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color }} />
              <span className="text-slate-500 capitalize">{p.name}:</span>
              <span className="font-bold text-slate-800">{p.value}</span>
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="flex h-screen bg-[#F3F6FC] text-slate-600 font-sans overflow-hidden selection:bg-blue-100">
      
      {/* --- Decorative Background Elements --- */}
      <div className="fixed top-0 left-0 w-full h-full overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[-10%] right-[-5%] w-[500px] h-[500px] bg-purple-200 rounded-full blur-[100px] opacity-30 animate-pulse" />
        <div className="absolute bottom-[-10%] left-[-5%] w-[500px] h-[500px] bg-blue-200 rounded-full blur-[100px] opacity-30" />
      </div>

      {/* Mobile Overlay */}
      {sidebarOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-20 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* --- Sidebar --- */}
      {sidebarOpen && (
        <aside
          className="
            fixed lg:relative z-30 w-64 md:w-72 lg:w-80 h-full transition-all duration-300 ease-in-out
            animate-in slide-in-from-left
          "
        >
        <div className="h-full m-4 mr-0 bg-white/80 backdrop-blur-2xl rounded-[2rem] shadow-2xl border border-white/50 flex flex-col relative overflow-hidden">
          
          {/* Logo Area */}
          <div className="p-8 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-tr from-blue-600 to-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-500/30">
                <Activity className="text-white" size={22} />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-800 leading-none">BioDocs<span className="text-blue-600">AI</span></h1>
                <p className="text-xs text-slate-400 font-medium mt-1">Medical Intelligence</p>
              </div>
            </div>
          </div>

          {/* Navigation */}
          <nav className="flex-1 px-4 py-6 space-y-2 overflow-y-auto scrollbar-hide">
            {[
              { id: 'upload', icon: Upload, label: 'Smart Upload', badge: uploadedFiles.length || null },
              { id: 'patients', icon: Users, label: 'Patient Records' },
              { id: 'studies', icon: Folder, label: 'Case Studies' },
              { id: 'visualization', icon: Activity, label: 'Analytics' },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  // Close sidebar on mobile after selection
                  if (window.innerWidth < 1024) {
                    setSidebarOpen(false);
                  }
                }}
                className={`
                  w-full flex items-center gap-4 px-5 py-4 rounded-2xl transition-all duration-200 group relative
                  ${activeTab === item.id 
                    ? 'bg-gradient-to-r from-blue-50 to-indigo-50 text-blue-600 shadow-sm' 
                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'}
                `}
              >
                <item.icon size={20} className={`transition-colors ${activeTab === item.id ? 'stroke-[2.5px]' : 'group-hover:stroke-blue-500'}`} />
                <span className="font-semibold tracking-wide">{item.label}</span>
                {item.badge && (
                  <span className="ml-auto bg-blue-600 text-white text-xs px-2 py-1 rounded-full">
                    {item.badge}
                  </span>
                )}
                {activeTab === item.id && (
                  <div className="absolute right-4 w-2 h-2 rounded-full bg-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.5)]" />
                )}
              </button>
            ))}
          </nav>

        </div>
      </aside>
      )}

      {/* Main Content */}
      <main className="flex-1 flex flex-col h-full relative z-10 overflow-hidden">
        
        {/* Header */}
        <header className="h-20 px-4 md:px-8 flex items-center justify-between shrink-0 bg-white/50 backdrop-blur-sm border-b border-white/20">
          <div className="flex items-center gap-4">
            <button 
              onClick={() => {
                console.log('[SIDEBAR] Toggle clicked, current state:', sidebarOpen);
                setSidebarOpen(!sidebarOpen);
              }}
              className="p-2.5 hover:bg-white/80 rounded-xl transition-colors bg-white shadow-sm border border-gray-200 active:scale-95"
              aria-label="Toggle sidebar"
            >
              <Menu size={22} className="text-slate-700" />
            </button>
            <div>
              <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                {activeTab === 'upload' && 'Smart Upload'}
                {activeTab === 'patients' && 'Patient Records'}
                {activeTab === 'studies' && 'Case Studies'}
                {activeTab === 'visualization' && 'Analytics Dashboard'}
                {(activeTab === 'upload' || activeTab === 'visualization') && (
                  <span className="px-2 py-0.5 bg-blue-100 text-blue-600 text-xs rounded-full font-bold">AI Powered</span>
                )}
              </h2>
              <p className="text-sm text-slate-500">
                {activeTab === 'upload' && 'AI-powered document extraction and analysis'}
                {activeTab === 'visualization' && 'Real-time patient health monitoring'}
                {activeTab === 'patients' && `Managing ${patients.length} patients`}
                {activeTab === 'studies' && 'Research and case management'}
              </p>
            </div>
          </div>
        </header>

        {/* Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto px-4 md:px-6 lg:px-8 pb-8 scrollbar-thin scrollbar-thumb-slate-200">
          {/* Upload Tab */}
          {activeTab === 'upload' && (
            <div className="w-full space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pt-8">
              
              {/* Patient Context Selector */}
              <div className="mb-6">
                <PatientContextSelector
                  onSelect={setUploadPatientId}
                  selectedPatientId={uploadPatientId}
                  patients={patients}
                />
              </div>

              {/* Hero Upload Area */}
              <div 
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`
                  relative group cursor-pointer
                  min-h-[300px] md:min-h-[400px] rounded-2xl md:rounded-[2.5rem] 
                  flex flex-col items-center justify-center text-center p-6 md:p-12
                  transition-all duration-500 ease-out
                  ${isDragging 
                    ? 'bg-blue-50 border-2 border-blue-400 scale-[1.02] shadow-xl' 
                    : 'bg-white/40 border-2 border-dashed border-slate-300 hover:bg-white/60 hover:border-blue-300 hover:shadow-2xl'}
                `}
              >
                <input
                  type="file"
                  multiple
                  accept=".pdf,.jpg,.png,.jpeg"
                  onChange={handleFileUpload}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-[5]"
                />
                
                <div className="w-24 h-24 bg-gradient-to-tr from-blue-500 to-cyan-400 rounded-3xl flex items-center justify-center shadow-xl shadow-blue-500/30 mb-8 group-hover:scale-110 transition-transform duration-500">
                  <Upload className="text-white w-10 h-10" />
                </div>
                
                <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-slate-800 mb-3 md:mb-4 group-hover:text-blue-600 transition-colors">
                  Drop medical files here
                </h2>
                <p className="text-slate-500 text-sm md:text-base lg:text-lg mb-6 md:mb-8 max-w-md mx-auto px-4">
                  AI extraction supports PDF, JPG, and PNG.
                  <br className="hidden md:block" />
                  <span className="text-blue-600 font-medium">Drag & drop</span> or browse manually.
                </p>

                <div className="flex flex-col sm:flex-row gap-3 md:gap-4 w-full sm:w-auto px-4 sm:px-0">
                  <button className="px-6 md:px-8 py-2.5 md:py-3 bg-slate-900 text-white rounded-xl font-semibold shadow-lg hover:bg-slate-800 hover:-translate-y-0.5 transition-all text-sm md:text-base">
                    Browse Files
                  </button>
                  <button className="px-6 md:px-8 py-2.5 md:py-3 bg-white text-slate-700 rounded-xl font-semibold shadow-md hover:bg-gray-50 transition-all text-sm md:text-base">
                    Use Sample
                  </button>
                </div>

                {/* Active Uploads List */}
                {uploadedFiles.length > 0 && (
                  <div className="absolute bottom-8 left-8 right-8 bg-white/90 backdrop-blur-xl p-4 rounded-2xl shadow-lg border border-white/50 flex flex-col gap-3 animate-in slide-in-from-bottom-2">
                    {uploadedFiles.map((file, idx) => (
                      <div key={idx} className="flex items-center gap-4 p-2">
                        <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
                          <FileText size={20} />
                        </div>
                        <div className="flex-1 text-left">
                          <p className="text-sm font-semibold text-slate-800">{file.file.name}</p>
                          <div className="w-full bg-slate-100 h-1.5 mt-2 rounded-full overflow-hidden">
                            <div 
                              className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 transition-all duration-1000"
                              style={{ width: `${file.progress}%` }} 
                            />
                          </div>
                        </div>
                        <StatusBadge status={file.status} />
                      </div>
                    ))}
                  </div>
                )}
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
              {uploadedFiles.some(f => f.extractedParams && f.extractedParams.length > 0) && (() => {
                // Deduplicate parameters before passing to table
                const allParams = uploadedFiles.find(f => f.extractedParams?.length > 0)?.extractedParams || [];
                const uniqueParams = [];
                const seenKeys = new Set();
                
                allParams.forEach(param => {
                  const key = (param.normalized_name || param.parameter_name || '').toLowerCase().trim().replace(/\s+/g, '_');
                  if (key && !seenKeys.has(key)) {
                    seenKeys.add(key);
                    uniqueParams.push(param);
                  }
                });
                
                console.log('[MedicalDashboard] Deduplication:', allParams.length, '→', uniqueParams.length);
                
                return (
                  <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 rounded-xl shadow-2xl overflow-hidden">
                    <ClinicalResultsTable
                      parameters={uniqueParams}
                      patientId={uploadedFiles.find(f => f.patientId)?.patientId}
                      testDate={uploadedFiles.find(f => f.extractedParams?.length > 0)?.testDate}
                    />
                  </div>
                );
              })()}
            </div>
          )}

          {/* Patient Records Tab */}
          {activeTab === 'patients' && (
            <div className="space-y-6">
              {/* Stats Dashboard */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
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
                                  <div className="flex flex-wrap gap-1">
                                    {patientTags[patient.id]?.map((tag, idx) => (
                                      <span key={idx} className="px-2 py-1 bg-blue-100 text-blue-700 text-xs rounded-full">
                                        {tag}
                                      </span>
                                    ))}
                                    <button 
                                      onClick={() => {
                                        setSelectedPatientForTag(patient);
                                        setTagModalOpen(true);
                                      }}
                                      className="text-xs text-gray-400 hover:text-blue-600 flex items-center gap-1 border border-dashed border-gray-300 rounded px-2 py-1 hover:border-blue-300 transition-colors"
                                    >
                                      <Plus size={12} /> Add Tag
                                    </button>
                                  </div>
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
      </main>

      {/* Tag Modal */}
      {tagModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 animate-in fade-in zoom-in duration-200">
            <h3 className="text-xl font-bold text-slate-800 mb-4">
              Add Tag to {selectedPatientForTag?.name}
            </h3>
            <input
              type="text"
              value={newTag}
              onChange={(e) => setNewTag(e.target.value)}
              placeholder="Enter tag name..."
              className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 mb-4"
              onKeyPress={(e) => {
                if (e.key === 'Enter' && newTag.trim()) {
                  const patientId = selectedPatientForTag.id;
                  setPatientTags(prev => ({
                    ...prev,
                    [patientId]: [...(prev[patientId] || []), newTag.trim()]
                  }));
                  setNewTag('');
                  setTagModalOpen(false);
                  setSelectedPatientForTag(null);
                }
              }}
            />
            <div className="flex gap-3">
              <button
                onClick={() => {
                  setTagModalOpen(false);
                  setSelectedPatientForTag(null);
                  setNewTag('');
                }}
                className="flex-1 px-4 py-2 bg-slate-100 text-slate-700 rounded-xl font-semibold hover:bg-slate-200 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  if (newTag.trim()) {
                    const patientId = selectedPatientForTag.id;
                    setPatientTags(prev => ({
                      ...prev,
                      [patientId]: [...(prev[patientId] || []), newTag.trim()]
                    }));
                    setNewTag('');
                    setTagModalOpen(false);
                    setSelectedPatientForTag(null);
                  }
                }}
                className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-700 transition-colors"
              >
                Add Tag
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload Processing Animation */}
      {uploadedFiles.some(f => f.status === 'uploading') && (
        <div className="fixed bottom-8 left-8 bg-white rounded-2xl shadow-2xl p-6 max-w-sm z-50 border border-slate-200 animate-in slide-in-from-left duration-500">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-4">
              <div className="relative">
                <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-blue-500 to-cyan-400 flex items-center justify-center animate-pulse">
                  <Activity className="text-white" size={24} />
                </div>
                <div className="absolute inset-0 rounded-full border-4 border-blue-500 border-t-transparent animate-spin"></div>
              </div>
              <div>
                <h4 className="font-bold text-slate-800">AI Processing</h4>
                <p className="text-sm text-slate-500">Extracting medical data...</p>
              </div>
            </div>
            <button
              onClick={() => {
                if (window.confirm('Cancel all uploads?')) {
                  setUploadedFiles(files => files.filter(f => f.status !== 'uploading'));
                }
              }}
              className="p-2 hover:bg-red-50 rounded-lg transition-colors text-red-600"
              title="Cancel Upload"
            >
              <X size={20} />
            </button>
          </div>
          <div className="space-y-2 mb-4">
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
              <span>OCR Analysis</span>
            </div>
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></div>
              <span>Parameter Detection</span>
            </div>
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <div className="w-2 h-2 bg-purple-500 rounded-full animate-pulse"></div>
              <span>Data Validation</span>
            </div>
          </div>
          <div className="pt-3 border-t border-slate-200">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{uploadedFiles.filter(f => f.status === 'uploading').length} file(s) processing</span>
              <button
                onClick={() => {
                  if (window.confirm('Cancel all uploads?')) {
                    setUploadedFiles(files => files.filter(f => f.status !== 'uploading'));
                  }
                }}
                className="text-red-600 hover:text-red-700 font-semibold"
              >
                Cancel All
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MedicalDashboard;