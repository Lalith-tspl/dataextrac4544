import React, { useState, useEffect } from 'react';
import { Plus, X, TrendingUp, TrendingDown } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { api } from '../../api';

const CrossStudyTab = () => {
  const [studies, setStudies] = useState([]);
  const [selectedStudies, setSelectedStudies] = useState([]);
  const [availableParameters, setAvailableParameters] = useState([]);
  const [selectedParameters, setSelectedParameters] = useState([]);
  const [comparisonData, setComparisonData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadStudies();
  }, []);

  const loadStudies = async () => {
    try {
      const response = await api.studies.list();
      setStudies(response.data);
    } catch (error) {
      console.error('Error loading studies:', error);
    }
  };

  const handleStudySelect = async (studyId) => {
    if (selectedStudies.includes(studyId)) {
      setSelectedStudies(selectedStudies.filter(id => id !== studyId));
    } else {
      setSelectedStudies([...selectedStudies, studyId]);
      
      // Load parameters for this study
      try {
        const response = await api.studies.parameters.available(studyId);
        // Handle both string arrays and object arrays
        const paramNames = response.data.map(p => 
          typeof p === 'string' ? p : p.parameter_name || p
        );
        const newParams = paramNames.filter(p => !availableParameters.includes(p));
        setAvailableParameters([...availableParameters, ...newParams]);
      } catch (error) {
        console.error('Error loading parameters:', error);
      }
    }
  };

  const runComparison = async () => {
    if (selectedStudies.length < 2 || selectedParameters.length === 0) {
      alert('Please select at least 2 studies and 1 parameter');
      return;
    }

    setLoading(true);
    try {
      const response = await api.comparison.crossStudy(selectedStudies, selectedParameters);
      setComparisonData(response.data);
    } catch (error) {
      console.error('Error running comparison:', error);
      alert('Error running comparison');
    } finally {
      setLoading(false);
    }
  };

  // Prepare chart data
  const prepareChartData = (parameter) => {
    if (!comparisonData) return [];

    return Object.values(comparisonData.comparison).map(study => ({
      name: study.study_name,
      mean: study.parameters[parameter]?.mean || 0,
      median: study.parameters[parameter]?.median || 0,
      std: study.parameters[parameter]?.std || 0,
    }));
  };

  return (
    <div className="space-y-6">
      {/* Study Selection */}
      <div>
        <h3 className="font-semibold text-gray-900 mb-3">Select Studies to Compare</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {studies.map((study) => (
            <button
              key={study.study_id}
              onClick={() => handleStudySelect(study.study_id)}
              className={`p-4 rounded-lg border-2 transition-all text-left ${
                selectedStudies.includes(study.study_id)
                  ? 'border-blue-600 bg-blue-50'
                  : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <p className="font-medium text-gray-900">{study.study_name}</p>
                  <p className="text-xs text-gray-500 mt-1">{study.disease_type || 'General Study'}</p>
                </div>
                {selectedStudies.includes(study.study_id) && (
                  <div className="w-5 h-5 bg-blue-600 rounded-full flex items-center justify-center">
                    <span className="text-white text-xs">✓</span>
                  </div>
                )}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Parameter Selection */}
      {selectedStudies.length > 0 && availableParameters.length > 0 && (
        <div>
          <h3 className="font-semibold text-gray-900 mb-3">Select Parameters to Compare</h3>
          <p className="text-sm text-gray-600 mb-3">
            {availableParameters.length} unique parameters found across {selectedStudies.length} studies
          </p>
          <div className="flex flex-wrap gap-2">
            {availableParameters.map((param) => (
              <button
                key={param}
                onClick={() => {
                  if (selectedParameters.includes(param)) {
                    setSelectedParameters(selectedParameters.filter(p => p !== param));
                  } else {
                    setSelectedParameters([...selectedParameters, param]);
                  }
                }}
                className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  selectedParameters.includes(param)
                    ? 'bg-purple-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {param.replace(/_/g, ' ')}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Run Comparison Button */}
      {selectedStudies.length >= 2 && selectedParameters.length > 0 && (
        <div className="flex justify-center">
          <button
            onClick={runComparison}
            disabled={loading}
            className="px-6 py-3 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-lg font-medium hover:shadow-lg transition-all disabled:opacity-50"
          >
            {loading ? 'Running Comparison...' : 'Run Cross-Study Comparison'}
          </button>
        </div>
      )}

      {/* Results */}
      {comparisonData && (
        <div className="space-y-6">
          <div className="bg-gradient-to-r from-green-50 to-blue-50 rounded-lg p-4 border border-green-200">
            <h3 className="font-bold text-gray-900 mb-2">Comparison Results</h3>
            <p className="text-sm text-gray-600">
              Comparing {comparisonData.studies_count} studies across {comparisonData.parameters_compared.length} parameters
            </p>
          </div>

          {selectedParameters.map((parameter) => {
            const chartData = prepareChartData(parameter);
            
            return (
              <div key={parameter} className="bg-white rounded-xl border border-gray-200 p-6">
                <h4 className="font-semibold text-gray-900 mb-4 capitalize">
                  {parameter.replace(/_/g, ' ')}
                </h4>

                {/* Statistics Table */}
                <div className="mb-6 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-200">
                        <th className="text-left py-2 px-3 font-medium text-gray-700">Study</th>
                        <th className="text-right py-2 px-3 font-medium text-gray-700">Mean</th>
                        <th className="text-right py-2 px-3 font-medium text-gray-700">Median</th>
                        <th className="text-right py-2 px-3 font-medium text-gray-700">Std Dev</th>
                        <th className="text-right py-2 px-3 font-medium text-gray-700">Count</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.values(comparisonData.comparison).map((study) => {
                        const paramData = study.parameters[parameter];
                        if (!paramData) return null;

                        return (
                          <tr key={study.study_id} className="border-b border-gray-100">
                            <td className="py-2 px-3 font-medium">{study.study_name}</td>
                            <td className="text-right py-2 px-3">{paramData.mean.toFixed(2)}</td>
                            <td className="text-right py-2 px-3">{paramData.median.toFixed(2)}</td>
                            <td className="text-right py-2 px-3">{paramData.std.toFixed(2)}</td>
                            <td className="text-right py-2 px-3">{paramData.count}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Chart */}
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="mean" fill="#3b82f6" name="Mean" />
                    <Bar dataKey="median" fill="#8b5cf6" name="Median" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default CrossStudyTab;
