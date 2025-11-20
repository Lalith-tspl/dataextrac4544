import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft, User, Calendar, Activity, FileText, Image as ImageIcon, Download,
  Phone, Mail, MessageSquare, Share2, Clock, TrendingUp, TrendingDown,
  AlertCircle, CheckCircle, XCircle, MoreVertical, Filter, Search,
  ChevronDown, ChevronUp, Star, Tag, Plus, Edit2, Trash2, Eye,
  Grid, List, Calendar as CalendarIcon, Heart, Thermometer,
  Droplets, Wind, Shield, Bell, Printer, Send
} from 'lucide-react';
import { api } from '../api';

const PatientDashboard = ({ studyId, patientId, onBack }) => {
  // Core state
  const [patient, setPatient] = useState(null);
  const [parameters, setParameters] = useState([]);
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);

  // Enhanced state
  const [viewMode, setViewMode] = useState('grid'); // grid, list, timeline
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all'); // all, normal, abnormal
  const [patientHistory, setPatientHistory] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [tags, setTags] = useState(['Diabetic', 'Regular Checkup']);
  const [criticalParams, setCriticalParams] = useState([]);
  const [notes, setNotes] = useState('');
  const [showAddNote, setShowAddNote] = useState(false);

  useEffect(() => {
    if (studyId && patientId) {
      fetchPatientData();
      fetchPatientHistory();
      checkCriticalValues();
    }
  }, [studyId, patientId]);

  const fetchPatientData = async () => {
    try {
      // Fetch all patients and find the specific one
      const patientsRes = await api.studies.patients.list(studyId);
      const foundPatient = patientsRes.data.find(p => p.patient_id === patientId);
      setPatient(foundPatient);

      // Fetch all files and filter by patient
      const filesRes = await api.studies.get(studyId);
      const patientFiles = (filesRes.data.files || []).filter(f => f.patient_id === patientId);
      setFiles(patientFiles);

      // Fetch parameters for this patient
      const paramsRes = await api.studies.parameters.available(studyId);
      setParameters(paramsRes.data || []);

      setLoading(false);
    } catch (error) {
      console.error('Error fetching patient data:', error);
      setLoading(false);
    }
  };

  const fetchPatientHistory = async () => {
    try {
      // Simulated history data - replace with actual API call
      const history = [
        {
          date: '2025-06-17',
          event: 'Blood Test',
          status: 'completed',
          results: 'normal',
          doctor: 'Dr. Smith',
          notes: 'Routine checkup, all values within normal range'
        },
        {
          date: '2025-06-09',
          event: 'Follow-up Consultation',
          status: 'completed',
          results: 'improved',
          doctor: 'Dr. Smith',
          notes: 'Patient showing improvement in glucose levels'
        },
        {
          date: '2025-05-20',
          event: 'Initial Consultation',
          status: 'completed',
          results: 'abnormal',
          doctor: 'Dr. Johnson',
          notes: 'Elevated glucose levels, prescribed medication'
        },
      ];
      setPatientHistory(history);
    } catch (error) {
      console.error('Error fetching history:', error);
    }
  };

  const checkCriticalValues = () => {
    // Check for critical parameter values
    const critical = parameters.filter(p => {
      if (!p.value || !p.ref_min || !p.ref_max) return false;
      const val = parseFloat(p.value);
      const min = parseFloat(p.ref_min);
      const max = parseFloat(p.ref_max);
      return val < min * 0.7 || val > max * 1.3; // 30% outside range
    });
    setCriticalParams(critical);

    // Generate notifications
    if (critical.length > 0) {
      setNotifications([
        {
          type: 'critical',
          message: `${critical.length} critical values detected`,
          timestamp: new Date()
        }
      ]);
    }
  };

  // Enhanced data processing
  const filteredParameters = useMemo(() => {
    let filtered = parameters;

    if (searchTerm) {
      filtered = filtered.filter(p =>
        p.parameter_name.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    if (filterCategory !== 'all') {
      filtered = filtered.filter(p => p.category === filterCategory);
    }

    if (filterStatus !== 'all') {
      filtered = filtered.filter(p => {
        if (!p.value || !p.ref_min || !p.ref_max) return filterStatus === 'normal';
        const val = parseFloat(p.value);
        const isNormal = val >= parseFloat(p.ref_min) && val <= parseFloat(p.ref_max);
        return filterStatus === 'normal' ? isNormal : !isNormal;
      });
    }

    return filtered;
  }, [parameters, searchTerm, filterCategory, filterStatus]);

  const categories = useMemo(() => {
    const cats = new Set(parameters.map(p => p.category || 'Other'));
    return ['all', ...Array.from(cats)];
  }, [parameters]);

  const statusCounts = useMemo(() => {
    const normal = parameters.filter(p => {
      if (!p.value || !p.ref_min || !p.ref_max) return true;
      const val = parseFloat(p.value);
      return val >= parseFloat(p.ref_min) && val <= parseFloat(p.ref_max);
    }).length;

    const abnormal = parameters.length - normal;

    return { normal, abnormal, total: parameters.length };
  }, [parameters]);

  // UI Components
  const QuickActionButton = ({ icon: Icon, label, onClick, color = 'blue' }) => (
    <button
      onClick={onClick}
      className={`p-3 bg-white rounded-xl shadow-md hover:shadow-lg transition-all hover:scale-105 border border-gray-200 group`}
      title={label}
    >
      <Icon className={`w-5 h-5 text-${color}-600 group-hover:text-${color}-700`} />
    </button>
  );

  const StatCard = ({ title, value, icon: Icon, trend, color = 'blue', subtitle, alert }) => (
    <div className={`bg-gradient-to-br from-${color}-50 to-${color}-100 rounded-xl p-4 border border-${color}-200 hover:shadow-lg transition-all relative`}>
      {alert && (
        <div className="absolute -top-1 -right-1">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
          </span>
        </div>
      )}
      <div className="flex items-center justify-between mb-2">
        <span className={`text-xs text-${color}-700 font-medium uppercase`}>{title}</span>
        <Icon className={`w-4 h-4 text-${color}-600`} />
      </div>
      <div className={`text-2xl font-bold text-${color}-900 mb-1`}>{value}</div>
      {subtitle && <p className={`text-xs text-${color}-600`}>{subtitle}</p>}
      {trend && (
        <div className="flex items-center gap-1 mt-2">
          {trend > 0 ? (
            <TrendingUp className="w-4 h-4 text-green-500" />
          ) : (
            <TrendingDown className="w-4 h-4 text-red-500" />
          )}
          <span className={`text-xs font-medium ${trend > 0 ? 'text-green-600' : 'text-red-600'}`}>
            {Math.abs(trend)}%
          </span>
        </div>
      )}
    </div>
  );

  const TimelineView = () => (
    <div className="bg-white rounded-xl shadow-md p-6">
      <h3 className="text-lg font-bold text-gray-900 mb-6 flex items-center gap-2">
        <Clock className="w-5 h-5 text-blue-600" />
        Patient History Timeline
      </h3>
      <div className="space-y-4">
        {patientHistory.map((event, idx) => (
          <div key={idx} className="flex gap-4">
            <div className="relative">
              <div className={`w-4 h-4 rounded-full ${event.results === 'critical' ? 'bg-red-500' :
                  event.results === 'abnormal' ? 'bg-amber-500' :
                    event.results === 'improved' ? 'bg-blue-500' :
                      'bg-green-500'
                }`}></div>
              {idx < patientHistory.length - 1 && (
                <div className="absolute left-2 top-4 w-0.5 h-24 bg-gray-300"></div>
              )}
            </div>
            <div className="flex-1 bg-gray-50 rounded-lg p-4 hover:shadow-md transition-shadow">
              <div className="flex justify-between items-start mb-2">
                <div>
                  <h4 className="font-semibold text-gray-900">{event.event}</h4>
                  <p className="text-sm text-gray-500 mt-1">{event.date} • {event.doctor}</p>
                </div>
                <span className={`px-2 py-1 rounded-full text-xs font-medium ${event.results === 'critical' ? 'bg-red-100 text-red-700' :
                    event.results === 'abnormal' ? 'bg-amber-100 text-amber-700' :
                      event.results === 'improved' ? 'bg-blue-100 text-blue-700' :
                        'bg-green-100 text-green-700'
                  }`}>
                  {event.results}
                </span>
              </div>
              {event.notes && (
                <p className="text-sm text-gray-600 mt-2 italic">{event.notes}</p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const ListView = () => (
    <div className="bg-white rounded-xl shadow-md overflow-hidden">
      <div className="p-6 border-b border-gray-200">
        <h3 className="text-lg font-bold text-gray-900">All Parameters</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Parameter</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Value</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Reference</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Category</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {filteredParameters.map((param, idx) => {
              const isAbnormal = param.value && param.ref_min && param.ref_max &&
                (parseFloat(param.value) < parseFloat(param.ref_min) ||
                  parseFloat(param.value) > parseFloat(param.ref_max));

              return (
                <tr key={idx} className={isAbnormal ? 'bg-red-50' : 'hover:bg-gray-50'}>
                  <td className="px-6 py-4 text-sm font-medium text-gray-900">
                    {param.parameter_name}
                  </td>
                  <td className={`px-6 py-4 text-sm font-bold ${isAbnormal ? 'text-red-600' : 'text-green-600'
                    }`}>
                    {param.value || '-'} {param.unit}
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-500">
                    {param.ref_min && param.ref_max ? `${param.ref_min} - ${param.ref_max}` : '-'}
                  </td>
                  <td className="px-6 py-4">
                    <span className={`px-2 py-1 rounded-full text-xs font-medium ${isAbnormal ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'
                      }`}>
                      {isAbnormal ? 'Abnormal' : 'Normal'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-500">
                    {param.category || 'Other'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-b-4 border-blue-500 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading patient data...</p>
        </div>
      </div>
    );
  }

  if (!patient) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center">
          <AlertCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-gray-700 mb-2">Patient not found</h2>
          <button onClick={onBack} className="text-blue-600 hover:underline">
            Go back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-blue-50">
      {/* Enhanced Header */}
      <div className="bg-white shadow-lg border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="flex items-center gap-4 flex-1">
              <button
                onClick={onBack}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <ArrowLeft className="w-5 h-5 text-gray-600" />
              </button>

              <div className="relative">
                <div className="w-20 h-20 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center shadow-xl">
                  <User className="w-10 h-10 text-white" />
                </div>
                {criticalParams.length > 0 && (
                  <div className="absolute -top-1 -right-1">
                    <span className="relative flex h-4 w-4">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-4 w-4 bg-red-500"></span>
                    </span>
                  </div>
                )}
              </div>

              <div className="flex-1">
                <h1 className="text-3xl font-bold text-gray-900 mb-1">{patient.name}</h1>
                <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600">
                  <span className="flex items-center gap-1">
                    <Calendar className="w-4 h-4" />
                    {patient.age} years old
                  </span>
                  <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded-full font-medium">
                    {patient.gender}
                  </span>
                  <span className="px-2 py-1 bg-purple-100 text-purple-700 rounded-full font-medium">
                    ID: {patient.patient_id}
                  </span>
                </div>

                {/* Tags */}
                <div className="flex flex-wrap gap-2 mt-3">
                  {tags.map((tag, idx) => (
                    <span key={idx} className="px-3 py-1 bg-gray-100 text-gray-700 rounded-full text-xs font-medium flex items-center gap-1">
                      <Tag className="w-3 h-3" />
                      {tag}
                    </span>
                  ))}
                  <button className="px-3 py-1 bg-blue-50 text-blue-600 rounded-full text-xs font-medium hover:bg-blue-100 flex items-center gap-1">
                    <Plus className="w-3 h-3" />
                    Add Tag
                  </button>
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="flex items-center gap-3">
              <QuickActionButton icon={Phone} label="Call Patient" color="green" onClick={() => console.log('Call')} />
              <QuickActionButton icon={Mail} label="Send Email" color="blue" onClick={() => console.log('Email')} />
              <QuickActionButton icon={MessageSquare} label="Add Note" color="purple" onClick={() => setShowAddNote(true)} />
              <QuickActionButton icon={Calendar} label="Schedule" color="orange" onClick={() => console.log('Schedule')} />
              <QuickActionButton icon={Printer} label="Print" color="gray" onClick={() => window.print()} />
              <button className="px-4 py-2 bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-lg hover:shadow-lg transition-all flex items-center gap-2">
                <Download className="w-4 h-4" />
                Export Report
              </button>
            </div>
          </div>

          {/* Critical Alerts */}
          {criticalParams.length > 0 && (
            <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-xl flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-red-600 animate-pulse" />
              <span className="text-red-800 font-medium">
                {criticalParams.length} critical parameter{criticalParams.length > 1 ? 's' : ''} detected:
                {criticalParams.slice(0, 3).map((p, i) => (
                  <span key={i} className="ml-2 font-normal">
                    {p.parameter_name}{i < Math.min(criticalParams.length - 1, 2) ? ',' : ''}
                  </span>
                ))}
                {criticalParams.length > 3 && <span className="ml-1">...</span>}
              </span>
            </div>
          )}

          {/* Stats Cards */}
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <StatCard
              title="Total Tests"
              value={statusCounts.total}
              icon={Activity}
              color="blue"
            />
            <StatCard
              title="Normal"
              value={statusCounts.normal}
              icon={CheckCircle}
              color="green"
            />
            <StatCard
              title="Abnormal"
              value={statusCounts.abnormal}
              icon={XCircle}
              color="red"
              alert={statusCounts.abnormal > 0}
            />
            <StatCard
              title="Critical"
              value={criticalParams.length}
              icon={AlertCircle}
              color="orange"
              alert={criticalParams.length > 0}
            />
            <StatCard
              title="Files"
              value={files.length}
              icon={FileText}
              color="purple"
            />
            <StatCard
              title="Last Visit"
              value={patientHistory[0]?.date ? new Date(patientHistory[0].date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : 'N/A'}
              icon={Calendar}
              color="indigo"
            />
          </div>
        </div>
      </div>

      {/* Filters & View Controls */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <div className="bg-white rounded-xl shadow-md p-4 mb-6">
          <div className="flex flex-col lg:flex-row items-center justify-between gap-4">
            {/* Search and Filters */}
            <div className="flex items-center gap-3 flex-1 w-full lg:w-auto">
              <div className="relative flex-1 lg:max-w-md">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
                <input
                  type="text"
                  placeholder="Search parameters, files..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10 pr-4 py-2 w-full border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {categories.map(cat => (
                  <option key={cat} value={cat}>
                    {cat === 'all' ? 'All Categories' : cat}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">All Status</option>
                <option value="normal">Normal Only</option>
                <option value="abnormal">Abnormal Only</option>
              </select>
            </div>

            {/* View Mode Toggles */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => setViewMode('grid')}
                className={`p-2 rounded-lg transition-colors ${viewMode === 'grid' ? 'bg-blue-100 text-blue-600' : 'text-gray-600 hover:bg-gray-100'
                  }`}
              >
                <Grid className="w-5 h-5" />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`p-2 rounded-lg transition-colors ${viewMode === 'list' ? 'bg-blue-100 text-blue-600' : 'text-gray-600 hover:bg-gray-100'
                  }`}
              >
                <List className="w-5 h-5" />
              </button>
              <button
                onClick={() => setViewMode('timeline')}
                className={`p-2 rounded-lg transition-colors ${viewMode === 'timeline' ? 'bg-blue-100 text-blue-600' : 'text-gray-600 hover:bg-gray-100'
                  }`}
              >
                <Clock className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Main Content based on View Mode */}
        {viewMode === 'timeline' ? (
          <TimelineView />
        ) : viewMode === 'list' ? (
          <ListView />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Parameters Section */}
            <div className="bg-white rounded-xl shadow-md overflow-hidden">
              <div className="p-6 border-b border-gray-200 bg-gradient-to-r from-purple-50 to-blue-50">
                <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <Activity className="w-5 h-5 text-purple-600" />
                  Lab Parameters
                  <span className="px-2 py-1 bg-purple-100 text-purple-700 rounded-full text-xs font-medium">
                    {filteredParameters.length}
                  </span>
                </h3>
              </div>

              {filteredParameters.length === 0 ? (
                <p className="text-gray-500 text-center py-12">No parameters found</p>
              ) : (
                <div className="p-4 space-y-2 max-h-[500px] overflow-y-auto">
                  {filteredParameters.map((param, idx) => {
                    const isAbnormal = param.value && param.ref_min && param.ref_max &&
                      (parseFloat(param.value) < parseFloat(param.ref_min) ||
                        parseFloat(param.value) > parseFloat(param.ref_max));
                    const isCritical = criticalParams.some(cp => cp.parameter_name === param.parameter_name);

                    return (
                      <div key={idx} className={`
                                                flex items-center justify-between p-3 rounded-lg transition-all border
                                                ${isCritical ? 'bg-red-50 border-red-300' :
                          isAbnormal ? 'bg-amber-50 border-amber-200' :
                            'bg-gray-50 border-gray-200 hover:bg-gray-100'}
                                            `}>
                        <div className="flex items-center gap-3">
                          <div className={`w-2 h-2 rounded-full ${isCritical ? 'bg-red-500 animate-pulse' :
                              isAbnormal ? 'bg-amber-500' : 'bg-green-500'
                            }`}></div>
                          <div>
                            <p className="font-medium text-gray-900">{param.parameter_name}</p>
                            <div className="flex items-center gap-2 mt-1">
                              {param.unit && (
                                <span className="text-xs text-gray-500">Unit: {param.unit}</span>
                              )}
                              {param.category && (
                                <span className="text-xs px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full">
                                  {param.category}
                                </span>
                              )}
                              {param.ref_min && param.ref_max && (
                                <span className="text-xs text-gray-500">
                                  Ref: {param.ref_min}-{param.ref_max}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          {param.value && (
                            <span className={`text-lg font-bold ${isCritical ? 'text-red-600' :
                                isAbnormal ? 'text-amber-600' : 'text-green-600'
                              }`}>
                              {param.value}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Files Section */}
            <div className="bg-white rounded-xl shadow-md overflow-hidden">
              <div className="p-6 border-b border-gray-200 bg-gradient-to-r from-blue-50 to-purple-50">
                <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <ImageIcon className="w-5 h-5 text-blue-600" />
                  Medical Records
                  <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded-full text-xs font-medium">
                    {files.length}
                  </span>
                </h3>
              </div>

              {files.length === 0 ? (
                <div className="text-center py-12">
                  <FileText className="w-16 h-16 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-500">No files uploaded</p>
                  <button className="mt-3 text-blue-600 hover:text-blue-700 text-sm font-medium">
                    Upload First File
                  </button>
                </div>
              ) : (
                <div className="p-4 space-y-2 max-h-[500px] overflow-y-auto">
                  {files.map((file, idx) => (
                    <div key={idx} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors group">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className="p-2 bg-blue-100 rounded-lg">
                          <FileText className="w-5 h-5 text-blue-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-gray-900 truncate">{file.filename}</p>
                          <p className="text-xs text-gray-500">
                            {file.uploaded_at && new Date(file.uploaded_at).toLocaleDateString()}
                            {file.size && ` • ${(file.size / 1024).toFixed(1)} KB`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button className="p-2 hover:bg-blue-100 rounded-lg transition-colors" title="View">
                          <Eye className="w-4 h-4 text-blue-600" />
                        </button>
                        <button className="p-2 hover:bg-green-100 rounded-lg transition-colors" title="Download">
                          <Download className="w-4 h-4 text-green-600" />
                        </button>
                        <button className="p-2 hover:bg-red-100 rounded-lg transition-colors" title="Delete">
                          <Trash2 className="w-4 h-4 text-red-600" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Additional Info Section */}
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl shadow-md p-6">
            <h3 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
              <User className="w-5 h-5 text-blue-600" />
              Patient Information
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="p-3 bg-gray-50 rounded-lg">
                <p className="text-xs text-gray-500 mb-1">Full Name</p>
                <p className="font-semibold text-gray-900">{patient.name}</p>
              </div>
              <div className="p-3 bg-gray-50 rounded-lg">
                <p className="text-xs text-gray-500 mb-1">Age</p>
                <p className="font-semibold text-gray-900">{patient.age} years</p>
              </div>
              <div className="p-3 bg-gray-50 rounded-lg">
                <p className="text-xs text-gray-500 mb-1">Gender</p>
                <p className="font-semibold text-gray-900">{patient.gender}</p>
              </div>
              <div className="p-3 bg-gray-50 rounded-lg">
                <p className="text-xs text-gray-500 mb-1">Patient ID</p>
                <p className="font-semibold text-gray-900">{patient.patient_id}</p>
              </div>
              <div className="p-3 bg-gray-50 rounded-lg">
                <p className="text-xs text-gray-500 mb-1">Group</p>
                <p className="font-semibold text-gray-900">{patient.group_name || 'Ungrouped'}</p>
              </div>
              <div className="p-3 bg-gray-50 rounded-lg">
                <p className="text-xs text-gray-500 mb-1">Added Date</p>
                <p className="font-semibold text-gray-900">
                  {new Date(patient.added_at).toLocaleDateString()}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-md p-6">
            <h3 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
              <Heart className="w-5 h-5 text-red-600" />
              Vital Signs (Latest)
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex items-center gap-3 p-3 bg-red-50 rounded-lg">
                <Heart className="w-8 h-8 text-red-500" />
                <div>
                  <p className="text-xs text-gray-600">Heart Rate</p>
                  <p className="text-xl font-bold text-gray-900">72 bpm</p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg">
                <Droplets className="w-8 h-8 text-blue-500" />
                <div>
                  <p className="text-xs text-gray-600">Blood Pressure</p>
                  <p className="text-xl font-bold text-gray-900">120/80</p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 bg-orange-50 rounded-lg">
                <Thermometer className="w-8 h-8 text-orange-500" />
                <div>
                  <p className="text-xs text-gray-600">Temperature</p>
                  <p className="text-xl font-bold text-gray-900">98.6°F</p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 bg-cyan-50 rounded-lg">
                <Wind className="w-8 h-8 text-cyan-500" />
                <div>
                  <p className="text-xs text-gray-600">SpO2</p>
                  <p className="text-xl font-bold text-gray-900">98%</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Add Note Modal */}
      {showAddNote && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl p-6 max-w-md w-full">
            <h3 className="text-lg font-bold text-gray-900 mb-4">Add Note</h3>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
              rows="4"
              placeholder="Enter your notes here..."
            />
            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={() => setShowAddNote(false)}
                className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  console.log('Save note:', notes);
                  setShowAddNote(false);
                  setNotes('');
                }}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                Save Note
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PatientDashboard;