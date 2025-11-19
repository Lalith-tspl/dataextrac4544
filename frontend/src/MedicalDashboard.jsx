import React, { useState, useEffect } from 'react';
import { LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, AreaChart, Area, ScatterChart, Scatter, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine } from 'recharts';
import { Upload, Users, Activity, TrendingUp, FileText, Download, Search, Filter, Menu, X, AlertCircle, CheckCircle, Clock, Heart, BarChart2, Eye, Sparkles, Zap, Database, RefreshCw, Folder, MessageCircle, GitCompare } from 'lucide-react';
import { api } from './api';
import StudyGallery from './components/StudyGallery';
import StudyWorkspace from './components/StudyWorkspace';
import CreateStudyModal from './components/CreateStudyModal';
import CaseStudyDashboard from './components/CaseStudyDashboard';
import ComparisonDashboard from './components/ComparisonDashboard';
import AIChatPanel from './components/AIChatPanel';

const MedicalDashboard = () => {
  const [activeTab, setActiveTab] = useState('upload');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [selectedPatient, setSelectedPatient] = useState(null);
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

  // AI Chat State
  const [chatOpen, setChatOpen] = useState(false);

  const handleFileUpload = async (e) => {
    const files = Array.from(e.target.files);
    
    for (const file of files) {
      const fileObj = {
        file,
        id: Date.now() + Math.random(),
        status: 'uploading',
        progress: 0,
        extractedParams: []
      };
      
      setUploadedFiles(prev => [...prev, fileObj]);
      
      try {
        // Real API call
        const response = await api.processDocument(file);
        
        if (response.data.success) {
          // Update file status
          setUploadedFiles(prev => prev.map(f => 
            f.id === fileObj.id 
              ? { 
                  ...f, 
                  status: 'completed', 
                  progress: 100,
                  extractedParams: response.data.extracted_parameters || []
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
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all ${
        activeTab === id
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
        className={`${
          sidebarOpen ? 'w-72' : 'w-0'
        } bg-white border-r border-gray-200 transition-all duration-300 overflow-hidden flex flex-col fixed md:relative h-full z-50 md:z-auto`}
      >
        <div className="p-6 flex-1 overflow-y-auto">
          <div className="flex items-center gap-3 mb-8">
            <div className="bg-gradient-to-br from-purple-600 to-blue-600 p-2 rounded-lg">
              <Sparkles className="text-white" size={28} />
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
            <TabButton icon={GitCompare} label="Smart Comparison" id="smart-comparison" />
            <TabButton icon={Sparkles} label="AI Visualization" id="visualization" />
            <TabButton icon={TrendingUp} label="Parameter Trends" id="trends" />
            <TabButton icon={BarChart2} label="Comparison" id="comparison" />
            <TabButton icon={FileText} label="Export Reports" id="reports" />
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
                  {activeTab === 'visualization' && '🤖 AI-Powered Visualization'}
                  {activeTab === 'trends' && '📈 Dynamic Parameter Trends'}
                  {activeTab === 'comparison' && '📊 Parameter Comparison'}
                  {activeTab === 'reports' && '� Export Reports'}
                  {(activeTab === 'upload' || activeTab === 'visualization') && (
                    <span className="hidden sm:inline text-xs bg-purple-100 text-purple-700 px-2 py-1 rounded-full">AI Powered</span>
                  )}
                </h2>
                <p className="hidden md:block text-sm text-gray-500">
                  {activeTab === 'upload' && 'AI extracts parameters dynamically from your medical reports'}
                  {activeTab === 'visualization' && 'Charts adapt automatically to extracted parameters'}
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
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCard 
                  icon={Database} 
                  label="Dynamic Parameters" 
                  value={stats.uniqueParameters} 
                  trend="Auto-extracted" 
                  color="purple"
                  subtitle="Grows with uploads"
                />
                <MetricCard icon={Users} label="Total Patients" value={stats.totalPatients} trend="+12% this month" />
                <MetricCard icon={FileText} label="Total Tests" value={stats.totalTests} trend="+8% this month" color="green" />
                <MetricCard icon={CheckCircle} label="Success Rate" value={`${stats.processed}%`} color="orange" />
              </div>

              <div className="bg-gradient-to-br from-blue-50 to-purple-50 rounded-xl p-6 border-2 border-blue-200">
                <div className="flex items-start gap-4 mb-4">
                  <Sparkles className="text-blue-600" size={32} />
                  <div>
                    <h3 className="font-bold text-gray-900 text-lg">AI-Powered Parameter Extraction</h3>
                    <p className="text-sm text-gray-600 mt-1">
                      Our AI automatically detects and extracts ALL parameters from your medical reports. 
                      Charts and visualizations are generated dynamically based on what's found.
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl p-8 border-2 border-dashed border-gray-300 hover:border-blue-500 transition-all hover:shadow-lg">
                <label className="cursor-pointer block text-center">
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.jpg,.png,.jpeg"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <Upload className="mx-auto text-gray-400 mb-4" size={48} />
                  <p className="text-lg font-semibold text-gray-700 mb-2">
                    Drop medical reports here or click to browse
                  </p>
                  <p className="text-sm text-gray-500">
                    PDF, JPG, PNG • OCR + AI Extraction • Unlimited Parameters
                  </p>
                </label>
              </div>

              {uploadedFiles.length > 0 && (
                <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
                  <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    Processing Queue ({uploadedFiles.length})
                    <RefreshCw className="animate-spin text-blue-600" size={16} />
                  </h3>
                  <div className="space-y-3">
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
                            ) : (
                              <Clock className="text-blue-600 animate-pulse" size={20} />
                            )}
                            <span className="text-sm font-medium capitalize">{fileObj.status}</span>
                          </div>
                        </div>
                        
                        {fileObj.status !== 'completed' && (
                          <div className="bg-gray-200 rounded-full h-2 mb-2">
                            <div 
                              className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                              style={{ width: `${fileObj.progress}%` }}
                            />
                          </div>
                        )}
                        
                        {fileObj.extractedParams.length > 0 && (
                          <div className="mt-3 p-3 bg-green-50 rounded-lg border border-green-200">
                            <p className="text-sm font-semibold text-green-900 mb-2">
                              ✓ Extracted {fileObj.extractedParams.length} parameters:
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {fileObj.extractedParams.slice(0, 8).map((param, idx) => (
                                <span key={idx} className="text-xs bg-white px-2 py-1 rounded border border-green-300 text-gray-700">
                                  {param.name}: {param.value} {param.unit}
                                </span>
                              ))}
                              {fileObj.extractedParams.length > 8 && (
                                <span className="text-xs text-green-700">
                                  +{fileObj.extractedParams.length - 8} more
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* AI Visualization Tab */}
          {activeTab === 'visualization' && (
            <div className="space-y-6">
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
                                  <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3}/>
                                  <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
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
                        className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                          viewMode === mode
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

          {/* Patients Tab */}
          {activeTab === 'patients' && (
            <div className="space-y-6">
              <div className="flex gap-4">
                <div className="flex-1 relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={20} />
                  <input
                    type="text"
                    placeholder="Search patients by name..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>
                <button className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors flex items-center gap-2">
                  <Filter size={18} />
                  Filter
                </button>
              </div>

              <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                <table className="w-full">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase">Patient</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase">Age/Gender</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase">Tests</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase">Parameters</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase">Last Test</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {patients.map((patient) => (
                      <tr key={patient.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-blue-600 rounded-full flex items-center justify-center text-white font-semibold">
                              {patient.name.split(' ').map(n => n[0]).join('')}
                            </div>
                            <div>
                              <p className="font-medium text-gray-900">{patient.name}</p>
                              <p className="text-xs text-gray-500">{patient.id}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <p className="text-sm text-gray-900">{patient.age}y</p>
                          <span className={`text-xs px-2 py-0.5 rounded-full ${
                            patient.gender === 'M' ? 'bg-blue-100 text-blue-700' : 'bg-pink-100 text-pink-700'
                          }`}>
                            {patient.gender === 'M' ? 'Male' : 'Female'}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <span className="bg-green-100 text-green-700 px-2 py-1 rounded-full text-sm font-medium">
                            {patient.tests}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <span className="bg-purple-100 text-purple-700 px-2 py-1 rounded-full text-sm font-medium">
                            {patient.parameters}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-600">{patient.lastTest}</td>
                        <td className="px-6 py-4">
                          <button 
                            onClick={() => {
                              setSelectedPatient(patient);
                              setActiveTab('visualization');
                            }}
                            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm flex items-center gap-2"
                          >
                            <Eye size={16} />
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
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

      {/* Floating AI Chat Button */}
      <button
        onClick={() => setChatOpen(!chatOpen)}
        className="fixed bottom-6 right-6 w-14 h-14 bg-gradient-to-br from-purple-600 to-blue-600 rounded-full shadow-lg hover:shadow-xl transition-all z-40 flex items-center justify-center"
        title="AI Assistant"
      >
        <MessageCircle className="w-6 h-6 text-white" />
      </button>

      {/* AI Chat Panel */}
      {chatOpen && (
        <AIChatPanel
          studyId={selectedStudyId}
          patientId={selectedPatient?.patient_id}
          context={{ activeTab, selectedParameters }}
          onClose={() => setChatOpen(false)}
        />
      )}
    </div>
  );
};

export default MedicalDashboard;