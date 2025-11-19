import React, { useState, useEffect } from 'react';
import { Grid3x3 } from 'lucide-react';
import { api } from '../../api';

const CorrelationMatrixTab = () => {
  const [studies, setStudies] = useState([]);
  const [selectedStudy, setSelectedStudy] = useState('');
  const [matrixData, setMatrixData] = useState(null);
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

  const generateMatrix = async () => {
    if (!selectedStudy) {
      alert('Please select a study');
      return;
    }

    setLoading(true);
    try {
      const response = await api.comparison.correlationMatrix(selectedStudy);
      if (response.data.success) {
        setMatrixData(response.data);
      } else {
        alert(response.data.message || 'No data available for correlation matrix');
      }
    } catch (error) {
      console.error('Error generating matrix:', error);
      const errorMsg = error.response?.data?.detail || error.message || 'Error generating correlation matrix. Requires study with multiple parameters.';
      alert(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  const getCorrelationColor = (value) => {
    if (value === 1) return 'bg-blue-900 text-white';
    if (value >= 0.7) return 'bg-blue-600 text-white';
    if (value >= 0.4) return 'bg-blue-400 text-white';
    if (value >= 0.1) return 'bg-blue-200 text-gray-900';
    if (value >= -0.1) return 'bg-gray-100 text-gray-900';
    if (value >= -0.4) return 'bg-red-200 text-gray-900';
    if (value >= -0.7) return 'bg-red-400 text-white';
    return 'bg-red-600 text-white';
  };

  return (
    <div className="space-y-6">
      {/* Study Selection */}
      <div>
        <label className="block font-semibold text-gray-900 mb-2">Select Study</label>
        <select
          value={selectedStudy}
          onChange={(e) => setSelectedStudy(e.target.value)}
          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
        >
          <option value="">Choose a study...</option>
          {studies.map((study) => (
            <option key={study.study_id} value={study.study_id}>
              {study.study_name}
            </option>
          ))}
        </select>
      </div>

      {/* Generate Button */}
      {selectedStudy && (
        <div className="flex justify-center">
          <button
            onClick={generateMatrix}
            disabled={loading}
            className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-lg font-medium hover:shadow-lg transition-all disabled:opacity-50"
          >
            <Grid3x3 className="w-5 h-5" />
            {loading ? 'Generating...' : 'Generate Correlation Matrix'}
          </button>
        </div>
      )}

      {/* Matrix Display */}
      {matrixData && matrixData.parameters && (
        <div className="bg-white rounded-xl border border-gray-200 p-6 overflow-x-auto">
          <h3 className="font-bold text-gray-900 mb-4">Correlation Matrix</h3>
          
          {/* Legend */}
          <div className="mb-4 flex items-center gap-2 text-xs">
            <span className="font-medium">Correlation:</span>
            <div className="flex items-center gap-1">
              <div className="w-4 h-4 bg-red-600"></div>
              <span>-1.0</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-4 h-4 bg-gray-100 border border-gray-300"></div>
              <span>0.0</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-4 h-4 bg-blue-900"></div>
              <span>+1.0</span>
            </div>
          </div>

          <table className="w-full text-xs">
            <thead>
              <tr>
                <th className="p-2 border border-gray-200 bg-gray-50"></th>
                {matrixData.parameters.map((param) => (
                  <th key={param} className="p-2 border border-gray-200 bg-gray-50 font-medium text-gray-700 min-w-[80px]">
                    <div className="transform -rotate-45 origin-left whitespace-nowrap">
                      {param.substring(0, 15)}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrixData.parameters.map((param1) => (
                <tr key={param1}>
                  <td className="p-2 border border-gray-200 bg-gray-50 font-medium text-gray-700 whitespace-nowrap">
                    {param1.substring(0, 15)}
                  </td>
                  {matrixData.parameters.map((param2) => {
                    const cellData = matrixData.matrix.find(
                      (m) => m.x === param1 && m.y === param2
                    );
                    const value = cellData ? cellData.value : 0;
                    
                    return (
                      <td
                        key={param2}
                        className={`p-2 border border-gray-200 text-center font-medium ${getCorrelationColor(value)}`}
                        title={`${param1} vs ${param2}: ${value.toFixed(3)}`}
                      >
                        {value.toFixed(2)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>

          <p className="text-xs text-gray-500 mt-4">
            * Hover over cells to see exact correlation values
          </p>
        </div>
      )}
    </div>
  );
};

export default CorrelationMatrixTab;
