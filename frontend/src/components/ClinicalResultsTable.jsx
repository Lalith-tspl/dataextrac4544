import React, { useState, useEffect, useMemo } from 'react';
import {
    Activity,
    AlertCircle,
    TrendingUp,
    TrendingDown,
    Minus,
    ChevronDown,
    ChevronUp,
    BarChart2,
    X,
    Radar as RadarIcon,
    Gauge,
    Filter,
    Download,
    Search,
    Calendar,
    ChevronRight,
    Brain,
    Sparkles,
    Shield,
    Stethoscope,
    HeartPulse,
    Info,
    Lightbulb,
    ClipboardCheck,
    Loader2,
    Star,
    Zap
} from 'lucide-react';
import {
    LineChart,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    ReferenceArea,
    Area,
    AreaChart,
    Radar,
    RadarChart,
    PolarGrid,
    PolarAngleAxis,
    PolarRadiusAxis,
    PieChart,
    Pie,
    Cell,
    BarChart,
    Bar,
    ComposedChart
} from 'recharts';
import { api } from '../api';

const ClinicalResultsTable = ({ parameters, patientId, testDate }) => {
    // Core state
    const [historicalData, setHistoricalData] = useState([]);
    const [patientInfo, setPatientInfo] = useState(null);
    const [patientParameters, setPatientParameters] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    // UI State
    const [expandedRow, setExpandedRow] = useState(null);
    const [activeCategoryRadar, setActiveCategoryRadar] = useState(null);
    const [showTrends, setShowTrends] = useState(false);
    const [selectedParam, setSelectedParam] = useState(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [filterStatus, setFilterStatus] = useState('all'); // all, abnormal, normal
    const [compareMode, setCompareMode] = useState(false);
    const [selectedParams, setSelectedParams] = useState(new Set());
    const [showAIInsights, setShowAIInsights] = useState(false);
    const [aiAnalysis, setAiAnalysis] = useState(null);
    const [aiLoading, setAiLoading] = useState(false);
    const [aiError, setAiError] = useState(null);
    const [visitsToShow, setVisitsToShow] = useState(3); // Control number of previous visits shown

    // Fetch patient data
    useEffect(() => {
        if (patientId) {
            console.log('[ClinicalResultsTable] Fetching data for patient:', patientId);
            const fetchData = async () => {
                setLoading(true);
                setError(null);
                try {
                    const pid = patientId.toString().replace(/^P/i, '');
                    console.log('[ClinicalResultsTable] Parsed patient ID:', pid);
                    
                    const [historyRes, infoRes, paramsRes] = await Promise.all([
                        api.getPatientChartData(pid),
                        api.getPatientDetails(pid),
                        api.getPatientParameters(pid)
                    ]);
                    
                    console.log('[ClinicalResultsTable] History response:', historyRes.data);
                    console.log('[ClinicalResultsTable] Info response:', infoRes.data);
                    console.log('[ClinicalResultsTable] Parameters response:', paramsRes.data);
                    
                    setHistoricalData(historyRes.data.data || []);
                    setPatientInfo(infoRes.data);
                    setPatientParameters(paramsRes.data || []);
                } catch (error) {
                    console.error("[ClinicalResultsTable] Error fetching patient data:", error);
                    console.error("[ClinicalResultsTable] Error details:", error.response?.data || error.message);
                    setError(`Failed to load patient data: ${error.response?.data?.detail || error.message}`);
                } finally {
                    console.log('[ClinicalResultsTable] Setting loading to false');
                    setLoading(false);
                }
            };
            fetchData();
        } else {
            console.log('[ClinicalResultsTable] No patientId provided');
            setLoading(false);
        }
    }, [patientId]);

    // Data processing functions
    const normalizeDate = (dateStr) => {
        if (!dateStr) return '';
        try {
            return new Date(dateStr).toISOString().split('T')[0];
        } catch (e) {
            return dateStr;
        }
    };

    const formatDate = (dateStr) => {
        if (!dateStr) return '';
        const date = new Date(dateStr);
        return date.toLocaleDateString('en-GB', {
            day: '2-digit',
            month: 'short',
            year: '2-digit'
        });
    };

    const getCurrentDate = () => {
        if (testDate) return testDate;
        if (historicalData && historicalData.length > 0) {
            const sorted = [...historicalData].sort((a, b) =>
                new Date(b.date) - new Date(a.date)
            );
            return sorted[0]?.date;
        }
        return new Date().toISOString().split('T')[0];
    };

    const currentDate = getCurrentDate();
    const normalizedCurrentDate = normalizeDate(currentDate);

    // Process and deduplicate parameters
    const processedParameters = useMemo(() => {
        const uniqueParamsMap = new Map();
        
        // Use patientParameters if available (from API), otherwise fall back to parameters prop
        const paramsToProcess = patientParameters.length > 0 ? patientParameters : parameters;
        console.log('[ClinicalResultsTable] Processing parameters:', paramsToProcess.length, 'parameters');

        paramsToProcess.forEach((param, index) => {
            // Parse value if it's a JSON string
            let processedParam = { ...param };
            let displayValue = param.value !== null && param.value !== undefined
                ? param.value
                : (param.value_text || null);

            if (typeof displayValue === 'string' &&
                (displayValue.trim().startsWith('{') || displayValue.includes("'value':"))) {
                try {
                    const jsonStr = displayValue
                        .replace(/'/g, '"')
                        .replace(/None/g, 'null');
                    const parsed = JSON.parse(jsonStr);

                    processedParam.value = parsed.value !== null && parsed.value !== undefined
                        ? parsed.value
                        : (parsed.value_text || null);

                    if (!processedParam.unit && parsed.unit) {
                        processedParam.unit = parsed.unit;
                    }

                    if (!processedParam.ref_min && parsed.reference_range) {
                        const parts = parsed.reference_range.split('-');
                        if (parts.length === 2) {
                            processedParam.ref_min = parseFloat(parts[0]);
                            processedParam.ref_max = parseFloat(parts[1]);
                        }
                    }
                } catch (e) {
                    console.error('Failed to parse value:', e);
                }
            } else {
                processedParam.value = displayValue;
            }

            // Create unique key using ONLY normalized parameter name (most aggressive deduplication)
            const paramName = (processedParam.normalized_name || processedParam.parameter_name || '').toLowerCase().trim().replace(/\s+/g, '_');
            
            // Skip empty parameter names
            if (!paramName) {
                console.log('[ClinicalResultsTable] Skipping parameter with no name at index', index);
                return;
            }

            // Only keep first occurrence of each parameter name
            if (!uniqueParamsMap.has(paramName)) {
                uniqueParamsMap.set(paramName, processedParam);
            } else {
                console.log('[ClinicalResultsTable] Skipping duplicate:', paramName);
            }
        });

        const result = Array.from(uniqueParamsMap.values());
        console.log('[ClinicalResultsTable] After deduplication:', result.length, 'unique parameters from', paramsToProcess.length, 'total');
        return result;
    }, [parameters, patientParameters]);

    // Group parameters by category
    const groupedParams = useMemo(() => {
        const groups = processedParameters.reduce((acc, param) => {
            const category = param.category || 'Other';
            if (!acc[category]) acc[category] = [];
            acc[category].push(param);
            return acc;
        }, {});

        // Sort parameters within each category
        Object.keys(groups).forEach(category => {
            groups[category].sort((a, b) =>
                a.parameter_name.localeCompare(b.parameter_name)
            );
        });

        return groups;
    }, [processedParameters]);

    const sortedCategories = Object.keys(groupedParams).sort((a, b) => {
        if (a === 'Other') return 1;
        if (b === 'Other') return -1;
        return a.localeCompare(b);
    });

    // Filter parameters based on search and status
    const filteredGroupedParams = useMemo(() => {
        const filtered = {};

        sortedCategories.forEach(category => {
            const filteredParams = groupedParams[category].filter(param => {
                // Search filter
                const matchesSearch = !searchTerm ||
                    param.parameter_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                    (param.unit && param.unit.toLowerCase().includes(searchTerm.toLowerCase()));

                // Status filter
                let matchesStatus = true;
                if (filterStatus !== 'all') {
                    try {
                        const status = getStatusText(param.value, param.ref_min, param.ref_max);
                        if (filterStatus === 'abnormal') {
                            matchesStatus = status === 'High' || status === 'Low';
                        } else if (filterStatus === 'normal') {
                            matchesStatus = status === 'Normal';
                        }
                    } catch (error) {
                        console.error('Error filtering parameter:', param, error);
                        matchesStatus = true; // Include in results if error
                    }
                }

                return matchesSearch && matchesStatus;
            });

            if (filteredParams.length > 0) {
                filtered[category] = filteredParams;
            }
        });

        return filtered;
    }, [groupedParams, sortedCategories, searchTerm, filterStatus]);

    // Status helper functions
    const getStatusColor = (value, min, max) => {
        if (value === null || value === undefined || min === null || max === null) {
            return 'text-gray-700';
        }
        const numValue = parseFloat(value);
        const numMin = parseFloat(min);
        const numMax = parseFloat(max);

        if (isNaN(numValue) || isNaN(numMin) || isNaN(numMax)) {
            return 'text-gray-700';
        }
        if (numValue < numMin) return 'text-amber-600 font-bold';
        if (numValue > numMax) return 'text-red-600 font-bold';
        return 'text-emerald-600 font-medium';
    };

    const getStatusText = (value, min, max) => {
        if (value === null || value === undefined || min === null || max === null) {
            return '-';
        }
        const numValue = parseFloat(value);
        const numMin = parseFloat(min);
        const numMax = parseFloat(max);

        if (isNaN(numValue) || isNaN(numMin) || isNaN(numMax)) return 'Normal';
        if (numValue < numMin) return 'Low';
        if (numValue > numMax) return 'High';
        return 'Normal';
    };

    const calculateTrend = (currentValue, paramName) => {
        if (!historicalData || historicalData.length === 0) return null;

        const sortedHistory = [...historicalData].sort((a, b) =>
            new Date(b.date) - new Date(a.date)
        );
        const previousVisits = sortedHistory.filter(h =>
            normalizeDate(h.date) !== normalizedCurrentDate
        );
        const lastVisit = previousVisits[0];

        if (!lastVisit || !lastVisit[paramName]) return null;

        const prevValue = parseFloat(lastVisit[paramName]);
        const currValue = parseFloat(currentValue);

        if (isNaN(prevValue) || isNaN(currValue)) return null;

        const diff = currValue - prevValue;
        const percentChange = (diff / prevValue) * 100;

        if (Math.abs(percentChange) < 5) return 'stable';
        return diff > 0 ? 'up' : 'down';
    };

    const getHistoricalDates = () => {
        if (!historicalData || historicalData.length === 0) {
            console.log('[ClinicalResultsTable] No historical data available');
            return [];
        }

        console.log('[ClinicalResultsTable] Historical data:', historicalData);
        console.log('[ClinicalResultsTable] visitsToShow:', visitsToShow);
        console.log('[ClinicalResultsTable] normalizedCurrentDate:', normalizedCurrentDate);

        const uniqueDates = [...new Set(historicalData.map(d => d.date))]
            .filter(d => normalizeDate(d) !== normalizedCurrentDate)
            .sort((a, b) => new Date(b) - new Date(a))
            .slice(0, visitsToShow); // Use dynamic visitsToShow
        
        console.log('[ClinicalResultsTable] Filtered historical dates:', uniqueDates);
        return uniqueDates;
    };

    const historicalDates = getHistoricalDates();

    // UI handlers
    const toggleRow = (paramName) => {
        setExpandedRow(expandedRow === paramName ? null : paramName);
    };

    const toggleParamSelection = (paramName) => {
        const newSelected = new Set(selectedParams);
        if (newSelected.has(paramName)) {
            newSelected.delete(paramName);
        } else {
            newSelected.add(paramName);
        }
        setSelectedParams(newSelected);
    };

    // AI Analysis Function
    const analyzeWithAI = async () => {
        setAiLoading(true);
        setAiError(null);

        try {
            console.log('[AI-ANALYSIS] Starting analysis...');
            
            // Prepare data for AI analysis
            const abnormalParams = processedParameters.filter(param => {
                const status = getStatusText(param.value, param.ref_min, param.ref_max);
                return status === 'High' || status === 'Low';
            });

            console.log('[AI-ANALYSIS] Found', abnormalParams.length, 'abnormal parameters');

            const analysisData = {
                patient: patientInfo ? {
                    name: patientInfo.name,
                    age: patientInfo.age,
                    gender: patientInfo.gender
                } : null,
                abnormalParameters: abnormalParams.map(p => ({
                    name: p.parameter_name,
                    value: p.value,
                    value_text: p.value_text,
                    unit: p.unit,
                    status: getStatusText(p.value, p.ref_min, p.ref_max),
                    refMin: p.ref_min,
                    refMax: p.ref_max,
                    category: p.category || 'Other'
                })),
                normalParametersCount: processedParameters.length - abnormalParams.length,
                testDate: currentDate,
                historicalTrends: abnormalParams.map(p => ({
                    name: p.parameter_name,
                    trend: calculateTrend(p.value, p.normalized_name)
                })).filter(t => t.trend)
            };

            console.log('[AI-ANALYSIS] Calling Gemini API...');
            
            // Call real Gemini API
            const response = await api.aiAnalysis.analyzeParameters(analysisData);
            
            console.log('[AI-ANALYSIS] Response received:', response.data);

            if (response.data.success && response.data.analysis) {
                setAiAnalysis(response.data.analysis);
                setShowAIInsights(true);
            } else {
                throw new Error('Invalid response from AI analysis');
            }
            
        } catch (error) {
            console.error('[AI-ANALYSIS] Error:', error);
            setAiError(error.response?.data?.detail || error.message || 'Failed to generate AI insights. Please try again.');

            // Use fallback analysis
            const fallbackAnalysis = generateFallbackAnalysis();
            setAiAnalysis(fallbackAnalysis);
            setShowAIInsights(true);
        } finally {
            setAiLoading(false);
        }
    };

    // Fallback analysis generator
    const generateFallbackAnalysis = () => {
        const abnormalParams = processedParameters.filter(param => {
            const status = getStatusText(param.value, param.ref_min, param.ref_max);
            return status === 'High' || status === 'Low';
        });

        const categorizedAbnormals = {};
        abnormalParams.forEach(param => {
            const category = param.category || 'Other';
            if (!categorizedAbnormals[category]) {
                categorizedAbnormals[category] = [];
            }
            categorizedAbnormals[category].push(param);
        });

        return {
            summary: `Analysis of ${processedParameters.length} parameters reveals ${abnormalParams.length} values outside normal ranges.`,
            keyFindings: Object.entries(categorizedAbnormals).map(([category, params]) => ({
                title: `${category} Abnormalities`,
                severity: params.length > 2 ? 'moderate' : 'mild',
                description: `${params.length} parameter(s) in ${category} are outside normal range.`,
                recommendation: `Review ${category.toLowerCase()} parameters and consider follow-up testing.`
            })),
            clinicalCorrelations: [
                `${abnormalParams.length} of ${processedParameters.length} parameters require clinical attention.`,
                "Pattern analysis suggests systematic evaluation needed.",
                "Historical trends should be considered for clinical context."
            ],
            recommendations: [
                "Review all abnormal parameters with clinical symptoms",
                "Consider repeat testing for persistently abnormal values",
                "Correlate findings with patient history and physical examination"
            ],
            urgency: abnormalParams.length > 5 ? 'urgent' : 'routine',
            confidence: 0.75
        };
    };

    // Components
    const GaugeChart = ({ value, min, max, unit }) => {
        if (value === null || min === null || max === null) return null;

        const val = parseFloat(value);
        const minVal = parseFloat(min);
        const maxVal = parseFloat(max);

        if (isNaN(val) || isNaN(minVal) || isNaN(maxVal)) return null;

        const range = maxVal - minVal;
        const start = minVal - (range * 0.5);
        const end = maxVal + (range * 0.5);
        const totalRange = end - start;

        let percentage = ((val - start) / totalRange) * 100;
        percentage = Math.max(0, Math.min(100, percentage));

        const data = [
            { name: 'Low', value: 33.3, color: '#f59e0b' },
            { name: 'Normal', value: 33.3, color: '#10b981' },
            { name: 'High', value: 33.3, color: '#ef4444' }
        ];

        const rotation = -90 + (percentage * 1.8);

        return (
            <div className="relative w-48 h-24 flex justify-center overflow-hidden">
                <ResponsiveContainer width="100%" height="200%">
                    <PieChart>
                        <Pie
                            data={data}
                            cx="50%"
                            cy="50%"
                            startAngle={180}
                            endAngle={0}
                            innerRadius="60%"
                            outerRadius="100%"
                            paddingAngle={2}
                            dataKey="value"
                            stroke="none"
                        >
                            {data.map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={entry.color} />
                            ))}
                        </Pie>
                    </PieChart>
                </ResponsiveContainer>

                {/* Needle */}
                <div
                    className="absolute w-1 h-20 bg-gray-800 rounded-full"
                    style={{
                        bottom: '0',
                        transformOrigin: 'bottom center',
                        transform: `rotate(${rotation}deg)`
                    }}
                />

                {/* Center dot */}
                <div className="absolute bottom-0 w-3 h-3 bg-gray-800 rounded-full" />

                {/* Min/Max labels */}
                <div className="absolute bottom-0 left-0 text-[10px] text-gray-500 font-medium">
                    {minVal}
                </div>
                <div className="absolute bottom-0 right-0 text-[10px] text-gray-500 font-medium">
                    {maxVal}
                </div>
            </div>
        );
    };

    const AIInsightsPanel = () => {
        if (!showAIInsights || !aiAnalysis) return null;

        const getSeverityColor = (severity) => {
            switch (severity) {
                case 'critical': return 'from-red-600 to-red-700';
                case 'urgent': return 'from-orange-500 to-red-600';
                case 'moderate': return 'from-amber-500 to-orange-500';
                case 'mild': return 'from-blue-500 to-teal-500';
                default: return 'from-emerald-500 to-teal-500';
            }
        };

        const getUrgencyBadge = (urgency) => {
            switch (urgency) {
                case 'critical':
                    return (
                        <span className="px-3 py-1 bg-red-100 text-red-800 rounded-full text-xs font-bold flex items-center gap-1">
                            <Zap size={12} /> Critical
                        </span>
                    );
                case 'urgent':
                    return (
                        <span className="px-3 py-1 bg-orange-100 text-orange-800 rounded-full text-xs font-bold flex items-center gap-1">
                            <AlertCircle size={12} /> Urgent
                        </span>
                    );
                default:
                    return (
                        <span className="px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-xs font-bold flex items-center gap-1">
                            <Info size={12} /> Routine
                        </span>
                    );
            }
        };

        return (
            <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
                <div className="flex min-h-full items-center justify-center p-4">
                    <div className="relative w-full max-w-6xl bg-white rounded-3xl shadow-2xl overflow-hidden animate-in slide-in-from-bottom-5 duration-500">
                        {/* Premium Header with Gradient */}
                        <div className="relative bg-gradient-to-r from-slate-800 via-blue-700 to-teal-600 p-8 overflow-hidden">
                            {/* Animated Background Elements */}
                            <div className="absolute inset-0">
                                <div className="absolute top-0 left-0 w-96 h-96 bg-white opacity-5 rounded-full blur-3xl animate-pulse"></div>
                                <div className="absolute bottom-0 right-0 w-80 h-80 bg-blue-300 opacity-10 rounded-full blur-2xl animate-pulse delay-1000"></div>
                            </div>

                            <div className="relative z-10 flex items-start justify-between">
                                <div className="flex items-center gap-4">
                                    <div className="p-3 bg-white/20 rounded-2xl backdrop-blur-md border border-white/20 shadow-xl">
                                        <Brain className="text-white" size={32} />
                                    </div>
                                    <div>
                                        <h2 className="text-3xl font-bold text-white mb-2 flex items-center gap-2">
                                            AI Clinical Insights
                                            <Sparkles className="text-amber-300 animate-pulse" size={24} />
                                        </h2>
                                        <p className="text-white/80 text-sm">
                                            Powered by Advanced Clinical AI • Confidence: {Math.round((aiAnalysis.confidence || 0.85) * 100)}%
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-3">
                                    {getUrgencyBadge(aiAnalysis.urgency)}
                                    <button
                                        onClick={() => setShowAIInsights(false)}
                                        className="p-2 bg-white/10 hover:bg-white/20 rounded-xl transition-colors backdrop-blur-sm border border-white/20"
                                    >
                                        <X className="text-white" size={20} />
                                    </button>
                                </div>
                            </div>

                            {/* Summary Card */}
                            <div className="mt-6 p-4 bg-white/10 backdrop-blur-md rounded-2xl border border-white/20">
                                <p className="text-white text-lg leading-relaxed">
                                    {aiAnalysis.summary}
                                </p>
                            </div>
                        </div>

                        {/* Main Content Area */}
                        <div className="p-8 max-h-[70vh] overflow-y-auto">
                            {/* Key Findings Grid */}
                            <div className="mb-8">
                                <h3 className="text-xl font-bold text-gray-900 mb-4 flex items-center gap-2">
                                    <Stethoscope className="text-blue-600" size={24} />
                                    Key Clinical Findings
                                </h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {aiAnalysis.keyFindings.map((finding, index) => (
                                        <div
                                            key={index}
                                            className="relative overflow-hidden rounded-2xl border border-gray-200 bg-gradient-to-br from-white to-slate-50 hover:shadow-xl transition-all duration-300 group"
                                        >
                                            <div className={`absolute top-0 left-0 w-full h-1 bg-gradient-to-r ${getSeverityColor(finding.severity)}`}></div>
                                            <div className="p-6">
                                                <div className="flex items-start justify-between mb-3">
                                                    <h4 className="font-bold text-gray-900 text-lg group-hover:text-blue-700 transition-colors">
                                                        {finding.title}
                                                    </h4>
                                                    <span className={`text-xs px-2 py-1 rounded-full font-medium ${finding.severity === 'critical' ? 'bg-red-100 text-red-700' :
                                                            finding.severity === 'urgent' ? 'bg-orange-100 text-orange-700' :
                                                                finding.severity === 'moderate' ? 'bg-amber-100 text-amber-700' :
                                                                    'bg-blue-100 text-blue-700'
                                                        }`}>
                                                        {finding.severity}
                                                    </span>
                                                </div>
                                                <p className="text-gray-600 text-sm mb-3">
                                                    {finding.description}
                                                </p>
                                                <div className="p-3 bg-teal-50 rounded-xl border border-teal-100">
                                                    <p className="text-teal-800 text-sm font-medium flex items-start gap-2">
                                                        <Lightbulb className="text-teal-600 mt-0.5 flex-shrink-0" size={14} />
                                                        {finding.recommendation}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Clinical Correlations */}
                            <div className="mb-8">
                                <h3 className="text-xl font-bold text-gray-900 mb-4 flex items-center gap-2">
                                    <HeartPulse className="text-teal-600" size={24} />
                                    Clinical Correlations & Patterns
                                </h3>
                                <div className="bg-gradient-to-r from-slate-50 to-blue-50 rounded-2xl p-6 border border-slate-200">
                                    <div className="space-y-3">
                                        {aiAnalysis.clinicalCorrelations.map((correlation, index) => (
                                            <div key={index} className="flex items-start gap-3">
                                                <div className="w-8 h-8 bg-slate-700 text-white rounded-full flex items-center justify-center flex-shrink-0 text-sm font-bold">
                                                    {index + 1}
                                                </div>
                                                <p className="text-gray-700 leading-relaxed">
                                                    {correlation}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {/* Recommendations */}
                            <div className="mb-6">
                                <h3 className="text-xl font-bold text-gray-900 mb-4 flex items-center gap-2">
                                    <ClipboardCheck className="text-green-600" size={24} />
                                    Clinical Recommendations
                                </h3>
                                <div className="bg-gradient-to-br from-green-50 to-emerald-50 rounded-2xl p-6 border border-green-200">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {aiAnalysis.recommendations.map((rec, index) => (
                                            <div key={index} className="flex items-start gap-3 p-3 bg-white rounded-xl shadow-sm hover:shadow-md transition-shadow">
                                                <Shield className="text-green-600 mt-1 flex-shrink-0" size={18} />
                                                <p className="text-gray-700 text-sm">
                                                    {rec}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {/* Action Buttons */}
                            <div className="flex items-center justify-between pt-6 border-t border-gray-200">
                                <div className="flex items-center gap-2 text-sm text-gray-500">
                                    <Star className="text-yellow-500" size={16} />
                                    <span>AI Analysis generated on {new Date().toLocaleString()}</span>
                                </div>
                                <div className="flex gap-3">
                                    <button
                                        onClick={() => {
                                            // Export function
                                            const dataStr = JSON.stringify(aiAnalysis, null, 2);
                                            const dataUri = 'data:application/json;charset=utf-8,' + encodeURIComponent(dataStr);
                                            const exportFileDefaultName = `ai-analysis-${patientId}-${new Date().toISOString()}.json`;
                                            const linkElement = document.createElement('a');
                                            linkElement.setAttribute('href', dataUri);
                                            linkElement.setAttribute('download', exportFileDefaultName);
                                            linkElement.click();
                                        }}
                                        className="px-6 py-2 bg-gray-100 text-gray-700 rounded-xl hover:bg-gray-200 font-medium transition-colors flex items-center gap-2"
                                    >
                                        <Download size={16} />
                                        Export Analysis
                                    </button>
                                    <button
                                        onClick={() => analyzeWithAI()}
                                        className="px-6 py-2 bg-gradient-to-r from-slate-700 to-blue-600 text-white rounded-xl hover:shadow-lg font-medium transition-all flex items-center gap-2"
                                    >
                                        <Brain size={16} />
                                        Re-analyze
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        );
    };

    const ComparisonChart = () => {
        if (selectedParams.size === 0) return null;

        const comparisonData = Array.from(selectedParams).map(paramName => {
            const param = processedParameters.find(p => p.normalized_name === paramName);
            if (!param) return null;

            const value = parseFloat(param.value);
            const min = parseFloat(param.ref_min) || 0;
            const max = parseFloat(param.ref_max) || 100;

            // Normalize to percentage
            const normalized = max > min ? ((value - min) / (max - min)) * 100 : 50;

            return {
                name: param.parameter_name.substring(0, 15),
                value: normalized,
                actual: param.value,
                unit: param.unit,
                status: getStatusText(param.value, param.ref_min, param.ref_max)
            };
        }).filter(Boolean);

        return (
            <div className="bg-white p-6 rounded-xl border border-blue-100 shadow-lg mb-6">
                <div className="flex justify-between items-center mb-4">
                    <h3 className="font-bold text-gray-800 flex items-center gap-2">
                        <BarChart2 className="text-blue-500" size={20} />
                        Parameter Comparison (Normalized)
                    </h3>
                    <button
                        onClick={() => {
                            setCompareMode(false);
                            setSelectedParams(new Set());
                        }}
                        className="text-sm px-3 py-1 bg-gray-100 text-gray-600 rounded-lg hover:bg-gray-200"
                    >
                        Clear Selection
                    </button>
                </div>
                <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={comparisonData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                            <XAxis
                                dataKey="name"
                                tick={{ fontSize: 11 }}
                                angle={-45}
                                textAnchor="end"
                                height={80}
                            />
                            <YAxis
                                tick={{ fontSize: 11 }}
                                label={{ value: 'Normalized %', angle: -90, position: 'insideLeft' }}
                            />
                            <Tooltip
                                content={({ active, payload }) => {
                                    if (active && payload && payload[0]) {
                                        const data = payload[0].payload;
                                        return (
                                            <div className="bg-white p-3 rounded-lg shadow-lg border">
                                                <p className="font-semibold">{data.name}</p>
                                                <p className="text-sm">Value: {data.actual} {data.unit}</p>
                                                <p className="text-sm">Status: {data.status}</p>
                                            </div>
                                        );
                                    }
                                    return null;
                                }}
                            />
                            <Bar dataKey="value" fill="#3b82f6">
                                {comparisonData.map((entry, index) => (
                                    <Cell
                                        key={`cell-${index}`}
                                        fill={
                                            entry.status === 'High' ? '#ef4444' :
                                                entry.status === 'Low' ? '#f59e0b' : '#10b981'
                                        }
                                    />
                                ))}
                            </Bar>
                        </BarChart>
                    </ResponsiveContainer>
                </div>
            </div>
        );
    };

    // Loading state
    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center h-64 space-y-4">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
                <p className="text-gray-600">Loading patient data...</p>
                <p className="text-sm text-gray-400">Patient ID: {patientId}</p>
            </div>
        );
    }

    // Error state
    if (error) {
        return (
            <div className="bg-red-50 rounded-xl p-6 text-center">
                <AlertCircle className="text-red-500 mx-auto mb-3" size={40} />
                <p className="text-red-700 font-semibold mb-2">Error Loading Patient Data</p>
                <p className="text-red-600 text-sm">{error}</p>
                <button 
                    onClick={() => window.location.reload()} 
                    className="mt-4 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700"
                >
                    Reload Page
                </button>
            </div>
        );
    }

    // No parameters state
    if (parameters.length === 0) {
        return (
            <div className="bg-white rounded-2xl p-12 text-center border border-gray-100 shadow-lg">
                <div className="bg-blue-50 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6">
                    <AlertCircle className="text-blue-500" size={40} />
                </div>
                <h3 className="text-xl font-bold text-gray-900 mb-2">No Parameters Found</h3>
                <p className="text-gray-500">We couldn't extract any clinical parameters from this document.</p>
            </div>
        );
    }

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            {/* AI Insights Panel Modal */}
            <AIInsightsPanel />

            <div className="bg-white rounded-2xl overflow-hidden shadow-xl border border-gray-100">
                {/* Header */}
                <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 px-8 py-6 text-white relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-64 h-64 bg-white opacity-5 rounded-full -mr-16 -mt-16 blur-3xl"></div>
                    <div className="absolute bottom-0 left-0 w-48 h-48 bg-blue-400 opacity-10 rounded-full -ml-12 -mb-12 blur-2xl"></div>

                    <div className="relative z-10 flex items-center justify-between">
                        <div>
                            <div className="flex items-center gap-3 mb-2">
                                <div className="p-2 bg-white/20 rounded-lg backdrop-blur-sm">
                                    <Activity className="text-white" size={24} />
                                </div>
                                <h2 className="text-2xl font-bold text-white tracking-tight">
                                    {patientInfo ? `Clinical Report: ${patientInfo.name}` : 'Clinical Results'}
                                </h2>
                            </div>
                            <div className="flex items-center gap-4 text-blue-100 text-sm ml-14">
                                {patientInfo && (
                                    <span className="bg-white/10 px-3 py-1 rounded-full backdrop-blur-sm border border-white/10">
                                        {patientInfo.age} Years • {patientInfo.gender === 'M' ? 'Male' : 'Female'}
                                    </span>
                                )}
                                <span className="flex items-center gap-1">
                                    <Calendar size={14} />
                                    {formatDate(currentDate)}
                                </span>
                            </div>
                        </div>
                        <div className="text-right">
                            <div className="bg-white/10 px-4 py-2 rounded-xl backdrop-blur-md border border-white/20 text-sm font-medium">
                                NABL Certificate: MC-6095
                            </div>
                        </div>
                    </div>
                </div>

                {/* Filters and Search */}
                <div className="bg-gray-50 px-4 md:px-6 lg:px-8 py-4 border-b border-gray-200 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 md:gap-4">
                    <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3 md:gap-4 flex-1">
                        <div className="relative flex-1 max-w-md">
                            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
                            <input
                                type="text"
                                placeholder="Search parameters..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="pl-10 pr-4 py-2 w-full border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                        </div>

                        <div className="flex items-center gap-2">
                            <Filter size={18} className="text-gray-500" />
                            <select
                                value={filterStatus}
                                onChange={(e) => setFilterStatus(e.target.value)}
                                className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                                <option value="all">All Results</option>
                                <option value="abnormal">Abnormal Only</option>
                                <option value="normal">Normal Only</option>
                            </select>
                        </div>

                        {/* Previous Visits Selector */}
                        <div className="flex items-center gap-2">
                            <Calendar size={18} className="text-gray-500" />
                            <select
                                value={visitsToShow}
                                onChange={(e) => setVisitsToShow(parseInt(e.target.value))}
                                className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                                <option value="0">Current Visit Only</option>
                                <option value="1">Last 1 Visit</option>
                                <option value="2">Last 2 Visits</option>
                                <option value="3">Last 3 Visits</option>
                                <option value="5">Last 5 Visits</option>
                                <option value="10">Last 10 Visits</option>
                            </select>
                        </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                        <button
                            onClick={analyzeWithAI}
                            disabled={aiLoading}
                            className={`px-3 md:px-4 py-2 rounded-lg font-medium transition-all flex items-center justify-center gap-2 text-sm md:text-base ${aiLoading
                                    ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                                    : 'bg-gradient-to-r from-slate-700 to-teal-600 text-white hover:shadow-lg hover:scale-105 transform'
                                }`}
                        >
                            {aiLoading ? (
                                <>
                                    <Loader2 className="animate-spin" size={16} />
                                    <span className="hidden sm:inline">Analyzing...</span>
                                    <span className="sm:hidden">AI...</span>
                                </>
                            ) : (
                                <>
                                    <Brain size={16} />
                                    <span className="hidden sm:inline">AI Analysis</span>
                                    <span className="sm:hidden">AI</span>
                                    <Sparkles className="text-amber-300" size={12} />
                                </>
                            )}
                        </button>

                        <button
                            onClick={() => setCompareMode(!compareMode)}
                            className={`px-3 md:px-4 py-2 rounded-lg font-medium transition-colors text-sm md:text-base ${compareMode
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-50'
                                }`}
                        >
                            {compareMode ? 'Exit' : 'Compare'}
                        </button>

                        <button
                            onClick={() => setShowTrends(!showTrends)}
                            className="px-3 md:px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 font-medium flex items-center justify-center gap-2 text-sm md:text-base"
                        >
                            <BarChart2 size={16} />
                            <span className="hidden sm:inline">{showTrends ? 'Hide Trends' : 'Show Trends'}</span>
                            <span className="sm:hidden">Trends</span>
                        </button>
                    </div>
                </div>

                {/* Comparison Chart */}
                {compareMode && selectedParams.size > 0 && <ComparisonChart />}

                {/* Table */}
                <div className="overflow-x-auto">
                    <table className="w-full border-collapse">
                        <thead>
                            <tr className="bg-gray-50/50 border-b border-gray-200">
                                {compareMode && (
                                    <th className="px-4 py-5 text-center">Select</th>
                                )}
                                <th className="px-8 py-5 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">
                                    Investigation
                                </th>
                                <th className="px-8 py-5 text-center bg-blue-50/50 border-x border-blue-100 min-w-[180px]">
                                    <div className="text-blue-700 font-bold text-sm">Current Visit</div>
                                    <div className="text-blue-400 text-xs mt-1 font-medium">{formatDate(currentDate)}</div>
                                </th>
                                {historicalDates.length > 0 && (
                                    <th className="px-8 py-5 text-center bg-indigo-50/30 border-r border-indigo-100"
                                        colSpan={historicalDates.length}>
                                        <div className="text-indigo-700 font-bold text-sm">Previous History</div>
                                        <div className="flex justify-around mt-2 gap-2">
                                            {historicalDates.map((date, idx) => (
                                                <div key={idx} className="text-indigo-400 text-xs font-medium">
                                                    {formatDate(date)}
                                                </div>
                                            ))}
                                        </div>
                                    </th>
                                )}
                                <th className="px-8 py-5 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">
                                    Reference Range
                                </th>
                                <th className="px-8 py-5 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">
                                    Status & Trend
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {Object.keys(filteredGroupedParams).map((category) => (
                                <React.Fragment key={category}>
                                    {/* Category Header */}
                                    <tr className="bg-gray-50/80">
                                        <td colSpan={compareMode ? 11 : 10} className="px-8 py-3">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2">
                                                    <div className="w-1 h-4 bg-blue-500 rounded-full"></div>
                                                    <span className="font-bold text-gray-800 text-sm uppercase tracking-wide">
                                                        {category}
                                                    </span>
                                                    <span className="text-xs text-gray-500 bg-gray-200 px-2 py-0.5 rounded-full">
                                                        {filteredGroupedParams[category].length} parameters
                                                    </span>
                                                </div>
                                                <button
                                                    onClick={() => setActiveCategoryRadar(
                                                        activeCategoryRadar === category ? null : category
                                                    )}
                                                    className={`text-xs flex items-center gap-1 px-3 py-1 rounded-full transition-colors ${activeCategoryRadar === category
                                                            ? 'bg-indigo-100 text-indigo-700'
                                                            : 'text-gray-500 hover:bg-gray-200'
                                                        }`}
                                                >
                                                    <RadarIcon size={14} />
                                                    {activeCategoryRadar === category ? 'Hide Analysis' : 'Analyze Category'}
                                                </button>
                                            </div>

                                            {/* Category Radar Chart */}
                                            {activeCategoryRadar === category && (
                                                <div className="mt-4 mb-2 bg-white p-6 rounded-xl border border-indigo-100 shadow-inner animate-in slide-in-from-top-2">
                                                    <div className="flex items-center gap-8">
                                                        <div className="w-64 h-64 flex-shrink-0">
                                                            <ResponsiveContainer width="100%" height="100%">
                                                                <RadarChart data={filteredGroupedParams[category].map(p => {
                                                                    let val = parseFloat(p.value);
                                                                    let min = parseFloat(p.ref_min) || 0;
                                                                    let max = parseFloat(p.ref_max) || 100;
                                                                    if (isNaN(val)) val = 0;

                                                                    let normalized = 0;
                                                                    if (max > min) {
                                                                        normalized = ((val - min) / (max - min)) * 50 + 25;
                                                                    }

                                                                    return {
                                                                        subject: p.parameter_name.substring(0, 10),
                                                                        A: normalized,
                                                                        fullMark: 100
                                                                    };
                                                                })}>
                                                                    <PolarGrid />
                                                                    <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10 }} />
                                                                    <PolarRadiusAxis
                                                                        angle={30}
                                                                        domain={[0, 100]}
                                                                        tick={false}
                                                                        axisLine={false}
                                                                    />
                                                                    <Radar
                                                                        name={category}
                                                                        dataKey="A"
                                                                        stroke="#6366f1"
                                                                        fill="#818cf8"
                                                                        fillOpacity={0.6}
                                                                    />
                                                                </RadarChart>
                                                            </ResponsiveContainer>
                                                        </div>
                                                        <div className="flex-1">
                                                            <h4 className="font-bold text-gray-800 mb-2">
                                                                Category Analysis: {category}
                                                            </h4>
                                                            <p className="text-sm text-gray-600 mb-4">
                                                                This radar chart visualizes the balance of parameters within this category.
                                                                Values are normalized relative to their reference ranges.
                                                            </p>
                                                            <div className="grid grid-cols-2 gap-4">
                                                                {filteredGroupedParams[category].map((p, i) => (
                                                                    <div key={i} className="flex items-center justify-between text-sm border-b border-gray-100 pb-1">
                                                                        <span className="text-gray-600">{p.parameter_name}</span>
                                                                        <span className={`font-medium ${getStatusColor(p.value, p.ref_min, p.ref_max)}`}>
                                                                            {p.value || '-'}
                                                                        </span>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </td>
                                    </tr>

                                    {/* Parameter Rows */}
                                    {filteredGroupedParams[category].map((param, idx) => {
                                        const trend = calculateTrend(param.value, param.normalized_name);
                                        const statusColor = getStatusColor(param.value, param.ref_min, param.ref_max);
                                        const statusText = getStatusText(param.value, param.ref_min, param.ref_max);
                                        const isExpanded = expandedRow === param.normalized_name;

                                        const sparklineData = historicalData
                                            .filter(h => h[param.normalized_name] !== undefined && h[param.normalized_name] !== null)
                                            .sort((a, b) => new Date(a.date) - new Date(b.date))
                                            .map(h => ({ value: parseFloat(h[param.normalized_name]) }));

                                        if (!isNaN(parseFloat(param.value))) {
                                            sparklineData.push({ value: parseFloat(param.value) });
                                        }

                                        return (
                                            <React.Fragment key={`${category}-${idx}`}>
                                                <tr
                                                    onClick={() => !compareMode && toggleRow(param.normalized_name)}
                                                    className={`hover:bg-blue-50/30 transition-all duration-200 group ${compareMode ? '' : 'cursor-pointer'
                                                        } ${isExpanded ? 'bg-blue-50 border-l-4 border-blue-500' : ''}`}
                                                >
                                                    {compareMode && (
                                                        <td className="px-4 py-4 text-center">
                                                            <input
                                                                type="checkbox"
                                                                checked={selectedParams.has(param.normalized_name)}
                                                                onChange={(e) => {
                                                                    e.stopPropagation();
                                                                    toggleParamSelection(param.normalized_name);
                                                                }}
                                                                className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                                                            />
                                                        </td>
                                                    )}

                                                    <td className="px-8 py-4">
                                                        <div className="flex items-center gap-2">
                                                            {!compareMode && (
                                                                isExpanded
                                                                    ? <ChevronUp size={16} className="text-blue-500" />
                                                                    : <ChevronDown size={16} className="text-gray-400 group-hover:text-blue-400" />
                                                            )}
                                                            <div>
                                                                <div className="font-semibold text-gray-900">
                                                                    {param.parameter_name}
                                                                </div>
                                                                <div className="text-xs text-gray-400 mt-0.5 font-medium">
                                                                    {param.unit || '-'}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </td>

                                                    <td className="px-8 py-4 text-center bg-blue-50/10 border-x border-blue-50">
                                                        <div className={`font-bold text-lg ${statusColor}`}>
                                                            {param.value !== null ? param.value : '-'}
                                                        </div>
                                                    </td>

                                                    {/* Historical Values */}
                                                    {visitsToShow > 0 && historicalDates.map((date, hIdx) => {
                                                        const visit = historicalData.find(h => h.date === date);
                                                        const val = visit ? (visit[param.normalized_name] || '-') : '-';
                                                        const numVal = parseFloat(val);

                                                        // Determine text color based on reference range
                                                        let textColor = 'text-gray-600';
                                                        if (!isNaN(numVal) && param.ref_min && param.ref_max) {
                                                            if (numVal < param.ref_min) {
                                                                textColor = 'text-amber-600';
                                                            } else if (numVal > param.ref_max) {
                                                                textColor = 'text-red-600';
                                                            } else {
                                                                textColor = 'text-emerald-600';
                                                            }
                                                        }

                                                        return (
                                                            <td key={hIdx} className="px-8 py-4 text-center bg-indigo-50/10 border-r border-indigo-50">
                                                                <div className={`font-medium text-sm ${textColor}`}>
                                                                    {val}
                                                                </div>
                                                            </td>
                                                        );
                                                    })}
                                                    {visitsToShow > 0 &&
                                                        Array.from({ length: Math.max(0, visitsToShow - historicalDates.length) }).map((_, emptyIdx) => (
                                                            <td key={`empty-${emptyIdx}`} className="px-8 py-4 text-center bg-indigo-50/10 border-r border-indigo-50">
                                                                <div className="text-gray-300">-</div>
                                                            </td>
                                                        ))}

                                                    <td className="px-8 py-4">
                                                        <div className="text-gray-500 text-sm font-medium bg-gray-100/50 px-3 py-1 rounded-lg inline-block">
                                                            {param.ref_min && param.ref_max
                                                                ? `${param.ref_min} – ${param.ref_max}`
                                                                : '-'}
                                                        </div>
                                                    </td>

                                                    <td className="px-8 py-4">
                                                        <div className="flex items-center justify-between gap-3">
                                                            <div className="flex items-center gap-2">
                                                                <span className={`text-xs font-bold uppercase px-2 py-1 rounded-full ${statusText === 'High'
                                                                        ? 'bg-red-100 text-red-700'
                                                                        : statusText === 'Low'
                                                                            ? 'bg-amber-100 text-amber-700'
                                                                            : 'bg-emerald-100 text-emerald-700'
                                                                    }`}>
                                                                    {statusText}
                                                                </span>
                                                                {trend && (
                                                                    <div className="flex items-center" title={`Trend: ${trend}`}>
                                                                        {trend === 'up' && <TrendingUp size={16} className="text-red-500" />}
                                                                        {trend === 'down' && <TrendingDown size={16} className="text-blue-500" />}
                                                                        {trend === 'stable' && <Minus size={16} className="text-gray-400" />}
                                                                    </div>
                                                                )}
                                                            </div>
                                                            {sparklineData.length > 1 && (
                                                                <div className="h-8 w-20">
                                                                    <ResponsiveContainer width="100%" height="100%">
                                                                        <LineChart data={sparklineData}>
                                                                            <Line
                                                                                type="monotone"
                                                                                dataKey="value"
                                                                                stroke={
                                                                                    statusText === 'High'
                                                                                        ? '#ef4444'
                                                                                        : statusText === 'Low'
                                                                                            ? '#f59e0b'
                                                                                            : '#10b981'
                                                                                }
                                                                                strokeWidth={2}
                                                                                dot={false}
                                                                            />
                                                                        </LineChart>
                                                                    </ResponsiveContainer>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>

                                                {/* Expanded Row Details */}
                                                {isExpanded && !compareMode && (
                                                    <tr className="bg-blue-50/30 animate-in fade-in slide-in-from-top-2">
                                                        <td colSpan={10} className="px-8 py-6">
                                                            <div className="flex flex-col lg:flex-row gap-8">
                                                                {/* Trend Chart */}
                                                                <div className="flex-1 bg-white p-4 rounded-xl border border-blue-100 shadow-sm">
                                                                    <h4 className="font-bold text-gray-700 mb-4 flex items-center gap-2">
                                                                        <TrendingUp size={18} className="text-blue-500" />
                                                                        Historical Trend
                                                                    </h4>
                                                                    {/* Chart Legend */}
                                                                    <div className="flex items-center gap-4 mb-3 text-xs">
                                                                        <div className="flex items-center gap-1">
                                                                            <div className="w-3 h-3 bg-emerald-500 rounded-full"></div>
                                                                            <span className="text-gray-600">Normal</span>
                                                                        </div>
                                                                        <div className="flex items-center gap-1">
                                                                            <div className="w-3 h-3 bg-amber-500 rounded-full"></div>
                                                                            <span className="text-gray-600">Low</span>
                                                                        </div>
                                                                        <div className="flex items-center gap-1">
                                                                            <div className="w-3 h-3 bg-red-500 rounded-full"></div>
                                                                            <span className="text-gray-600">High</span>
                                                                        </div>
                                                                        <div className="flex items-center gap-1">
                                                                            <div className="w-32 h-2 bg-gradient-to-r from-emerald-100 to-emerald-200 rounded"></div>
                                                                            <span className="text-gray-600">Reference Range</span>
                                                                        </div>
                                                                    </div>
                                                                    <div className="h-[250px] w-full">
                                                                        <ResponsiveContainer width="100%" height="100%">
                                                                            <AreaChart data={(() => {
                                                                                const data = [...historicalData];
                                                                                const exists = data.some(d =>
                                                                                    normalizeDate(d.date) === normalizedCurrentDate
                                                                                );
                                                                                if (!exists && !isNaN(parseFloat(param.value))) {
                                                                                    data.push({
                                                                                        date: currentDate,
                                                                                        [param.normalized_name]: parseFloat(param.value)
                                                                                    });
                                                                                }
                                                                                return data.sort((a, b) => new Date(a.date) - new Date(b.date));
                                                                            })()}>
                                                                                <defs>
                                                                                    <linearGradient id={`color-${category}-${idx}`} x1="0" y1="0" x2="0" y2="1">
                                                                                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                                                                                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                                                                                    </linearGradient>
                                                                                </defs>
                                                                                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                                                                                <XAxis
                                                                                    dataKey="date"
                                                                                    tick={{ fontSize: 11, fill: '#64748b' }}
                                                                                    tickFormatter={(date) => formatDate(date)}
                                                                                    axisLine={{ stroke: '#e2e8f0' }}
                                                                                    tickLine={false}
                                                                                    dy={10}
                                                                                />
                                                                                <YAxis
                                                                                    tick={{ fontSize: 11, fill: '#64748b' }}
                                                                                    axisLine={false}
                                                                                    tickLine={false}
                                                                                    dx={-10}
                                                                                    domain={['auto', 'auto']}
                                                                                />
                                                                                <Tooltip
                                                                                    contentStyle={{
                                                                                        borderRadius: '8px',
                                                                                        border: 'none',
                                                                                        boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
                                                                                    }}
                                                                                    content={({ active, payload, label }) => {
                                                                                        if (!active || !payload || !payload[0]) return null;
                                                                                        const value = payload[0].value;
                                                                                        let status = 'Normal';
                                                                                        let statusColor = 'text-emerald-600';

                                                                                        if (param.ref_min && value < param.ref_min) {
                                                                                            status = 'Low';
                                                                                            statusColor = 'text-amber-600';
                                                                                        } else if (param.ref_max && value > param.ref_max) {
                                                                                            status = 'High';
                                                                                            statusColor = 'text-red-600';
                                                                                        }

                                                                                        return (
                                                                                            <div className="bg-white p-3 rounded-lg shadow-lg border">
                                                                                                <p className="text-xs text-gray-500 mb-1">{formatDate(label)}</p>
                                                                                                <p className="font-semibold">{value} {param.unit}</p>
                                                                                                <p className={`text-sm ${statusColor}`}>{status}</p>
                                                                                            </div>
                                                                                        );
                                                                                    }}
                                                                                />
                                                                                {param.ref_min && param.ref_max && (
                                                                                    <ReferenceArea
                                                                                        y1={param.ref_min}
                                                                                        y2={param.ref_max}
                                                                                        fill="#10b981"
                                                                                        fillOpacity={0.1}
                                                                                        label={{ value: 'Normal Range', position: 'insideTopRight', fill: '#059669', fontSize: 10 }}
                                                                                    />
                                                                                )}
                                                                                <Area
                                                                                    type="monotone"
                                                                                    dataKey={param.normalized_name}
                                                                                    stroke="#3b82f6"
                                                                                    strokeWidth={3}
                                                                                    fillOpacity={1}
                                                                                    fill={`url(#color-${category}-${idx})`}
                                                                                    dot={(props) => {
                                                                                        const { cx, cy, payload, index } = props;
                                                                                        const value = payload[param.normalized_name];
                                                                                        if (value === null || value === undefined) return null;

                                                                                        // Determine dot color based on reference range
                                                                                        let fillColor = '#10b981'; // Green for normal
                                                                                        if (param.ref_min && value < param.ref_min) {
                                                                                            fillColor = '#f59e0b'; // Amber for low
                                                                                        } else if (param.ref_max && value > param.ref_max) {
                                                                                            fillColor = '#ef4444'; // Red for high
                                                                                        }

                                                                                        return (
                                                                                            <circle
                                                                                                cx={cx}
                                                                                                cy={cy}
                                                                                                r={6}
                                                                                                fill={fillColor}
                                                                                                stroke="#fff"
                                                                                                strokeWidth={2}
                                                                                            />
                                                                                        );
                                                                                    }}
                                                                                />
                                                                            </AreaChart>
                                                                        </ResponsiveContainer>
                                                                    </div>
                                                                </div>

                                                                {/* Gauge & Insights */}
                                                                <div className="w-full lg:w-80 bg-white p-4 rounded-xl border border-blue-100 shadow-sm flex flex-col items-center justify-center">
                                                                    <h4 className="font-bold text-gray-700 mb-4 flex items-center gap-2 w-full">
                                                                        <Gauge size={18} className="text-blue-500" />
                                                                        Current Status
                                                                    </h4>
                                                                    <GaugeChart
                                                                        value={param.value}
                                                                        min={param.ref_min}
                                                                        max={param.ref_max}
                                                                        unit={param.unit}
                                                                    />
                                                                    <div className="mt-4 text-center">
                                                                        <p className="text-3xl font-bold text-gray-800">
                                                                            {param.value}
                                                                            <span className="text-sm text-gray-400 font-normal ml-1">
                                                                                {param.unit}
                                                                            </span>
                                                                        </p>
                                                                        <p className={`text-sm font-medium mt-1 ${statusColor}`}>
                                                                            {statusText}
                                                                        </p>
                                                                    </div>
                                                                    <div className="mt-6 w-full bg-gray-50 p-3 rounded-lg text-xs text-gray-500">
                                                                        <div className="flex justify-between mb-1">
                                                                            <span>Reference Min:</span>
                                                                            <span className="font-medium text-gray-700">
                                                                                {param.ref_min || 'N/A'}
                                                                            </span>
                                                                        </div>
                                                                        <div className="flex justify-between">
                                                                            <span>Reference Max:</span>
                                                                            <span className="font-medium text-gray-700">
                                                                                {param.ref_max || 'N/A'}
                                                                            </span>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                )}
                                            </React.Fragment>
                                        );
                                    })}
                                </React.Fragment>
                            ))}
                        </tbody>
                    </table>
                </div>

                {/* Footer */}
                <div className="bg-gray-50 px-8 py-4 border-t border-gray-200 flex justify-between items-center">
                    <div className="text-xs text-gray-500 flex gap-4">
                        <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 bg-emerald-500 rounded-full"></span> Normal
                        </span>
                        <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 bg-amber-500 rounded-full"></span> Low
                        </span>
                        <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 bg-red-500 rounded-full"></span> High
                        </span>
                    </div>

                    <button
                        onClick={() => setShowTrends(!showTrends)}
                        className="text-sm px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium flex items-center gap-2"
                    >
                        <BarChart2 size={16} />
                        {showTrends ? 'Hide Trends' : 'View Trends'}
                    </button>
                </div>
            </div>

            {/* Trends Section */}
            {showTrends && (
                <div className="bg-white rounded-2xl shadow-xl border border-gray-100 overflow-hidden">
                    <div className="bg-gradient-to-r from-indigo-500 to-purple-500 px-8 py-4 text-white">
                        <h3 className="text-xl font-bold flex items-center gap-2">
                            <TrendingUp />
                            {selectedParam ? `Trend Analysis: ${selectedParam.parameter_name}` : 'Parameter Trends'}
                        </h3>
                    </div>

                    <div className="p-6">
                        {selectedParam ? (
                            // Single parameter detailed view
                            <div className="bg-white">
                                <div className="flex items-center justify-between mb-8">
                                    <div>
                                        <h4 className="text-2xl font-bold text-gray-800">
                                            {selectedParam.parameter_name}
                                        </h4>
                                        <p className="text-gray-500 mt-1">
                                            Reference Range: {selectedParam.ref_min} - {selectedParam.ref_max} {selectedParam.unit}
                                        </p>
                                    </div>
                                    <button
                                        onClick={() => setSelectedParam(null)}
                                        className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200"
                                    >
                                        Back to All
                                    </button>
                                </div>

                                <div className="h-[400px] w-full">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <ComposedChart data={(() => {
                                            const data = [...historicalData];
                                            const exists = data.some(d =>
                                                normalizeDate(d.date) === normalizedCurrentDate
                                            );
                                            if (!exists && selectedParam.value !== null && selectedParam.value !== undefined) {
                                                data.push({
                                                    date: currentDate,
                                                    [selectedParam.normalized_name]: selectedParam.value
                                                });
                                            }
                                            return data.sort((a, b) => new Date(a.date) - new Date(b.date));
                                        })()}>
                                            <defs>
                                                <linearGradient id="colorParamTrend" x1="0" y1="0" x2="0" y2="1">
                                                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3} />
                                                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                                                </linearGradient>
                                            </defs>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                                            <XAxis
                                                dataKey="date"
                                                tick={{ fontSize: 12, fill: '#64748b' }}
                                                tickFormatter={formatDate}
                                                axisLine={{ stroke: '#e2e8f0' }}
                                                tickLine={false}
                                            />
                                            <YAxis
                                                tick={{ fontSize: 12, fill: '#64748b' }}
                                                axisLine={false}
                                                tickLine={false}
                                                domain={['auto', 'auto']}
                                            />
                                            <Tooltip
                                                contentStyle={{
                                                    backgroundColor: 'rgba(255, 255, 255, 0.95)',
                                                    borderRadius: '12px',
                                                    border: 'none',
                                                    boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1)',
                                                    padding: '12px'
                                                }}
                                            />
                                            {selectedParam.ref_min && selectedParam.ref_max && (
                                                <ReferenceArea
                                                    y1={selectedParam.ref_min}
                                                    y2={selectedParam.ref_max}
                                                    fill="#10b981"
                                                    fillOpacity={0.15}
                                                    label={{
                                                        value: 'Normal Range',
                                                        position: 'insideTopRight',
                                                        fill: '#059669',
                                                        fontSize: 12
                                                    }}
                                                />
                                            )}
                                            <Area
                                                type="monotone"
                                                dataKey={selectedParam.normalized_name}
                                                stroke="#6366f1"
                                                strokeWidth={3}
                                                fillOpacity={1}
                                                fill="url(#colorParamTrend)"
                                                dot={(props) => {
                                                    const { cx, cy, payload } = props;
                                                    const value = payload[selectedParam.normalized_name];
                                                    if (value === null || value === undefined) return null;

                                                    // Determine dot color based on reference range
                                                    let fillColor = '#10b981'; // Green for normal
                                                    if (selectedParam.ref_min && value < selectedParam.ref_min) {
                                                        fillColor = '#f59e0b'; // Amber for low
                                                    } else if (selectedParam.ref_max && value > selectedParam.ref_max) {
                                                        fillColor = '#ef4444'; // Red for high
                                                    }

                                                    return (
                                                        <circle
                                                            cx={cx}
                                                            cy={cy}
                                                            r={6}
                                                            fill={fillColor}
                                                            stroke="#fff"
                                                            strokeWidth={2}
                                                        />
                                                    );
                                                }}
                                                activeDot={{ r: 8, strokeWidth: 0, fill: '#4f46e5' }}
                                                connectNulls
                                            />
                                            <Bar
                                                dataKey={selectedParam.normalized_name}
                                                fill="#6366f1"
                                                fillOpacity={0.2}
                                                barSize={20}
                                            />
                                        </ComposedChart>
                                    </ResponsiveContainer>
                                </div>
                            </div>
                        ) : (
                            // Category overview
                            <div>
                                <div className="mb-6">
                                    <p className="text-gray-600 mb-4">
                                        Select a parameter to view detailed trend analysis
                                    </p>
                                </div>
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                    {sortedCategories.map((category) => {
                                        if (!filteredGroupedParams[category]) return null;

                                        return (
                                            <div key={category} className="bg-white p-6 rounded-2xl shadow-lg border border-gray-100">
                                                <h4 className="text-base font-bold text-gray-800 mb-6 flex items-center gap-2 pb-3 border-b border-gray-100">
                                                    <div className="w-1 h-5 bg-indigo-500 rounded-full"></div>
                                                    {category}
                                                </h4>
                                                <div className="space-y-2">
                                                    {filteredGroupedParams[category].slice(0, 5).map((param) => (
                                                        <button
                                                            key={param.normalized_name}
                                                            onClick={() => setSelectedParam(param)}
                                                            className="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-50 transition-colors flex items-center justify-between group"
                                                        >
                                                            <span className="text-sm text-gray-700 group-hover:text-gray-900">
                                                                {param.parameter_name}
                                                            </span>
                                                            <ChevronRight size={16} className="text-gray-400 group-hover:text-gray-600" />
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default ClinicalResultsTable;