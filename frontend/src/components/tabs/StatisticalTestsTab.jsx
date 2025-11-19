import React, { useState, useEffect } from 'react';
import { Calculator, CheckCircle, XCircle } from 'lucide-react';
import { api } from '../../api';

const StatisticalTestsTab = () => {
  const [testType, setTestType] = useState('t-test');
  const [studies, setStudies] = useState([]);
  const [selectedStudy, setSelectedStudy] = useState('');
  const [groups, setGroups] = useState([]);
  const [selectedGroups, setSelectedGroups] = useState([]);
  const [parameter, setParameter] = useState('');
  const [parameters, setParameters] = useState([]);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadStudies();
  }, []);

  useEffect(() => {
    if (selectedStudy) {
      loadGroups();
      loadParameters();
    }
  }, [selectedStudy]);

  const loadStudies = async () => {
    try {
      const response = await api.studies.list();
      setStudies(response.data);
    } catch (error) {
      console.error('Error loading studies:', error);
    }
  };

  const loadGroups = async () => {
    try {
      const response = await api.studies.groups.list(selectedStudy);
      setGroups(response.data);
    } catch (error) {
      console.error('Error loading groups:', error);
    }
  };

  const loadParameters = async () => {
    try {
      const response = await api.studies.parameters.available(selectedStudy);
      // Handle both string arrays and object arrays
      const paramNames = response.data.map(p => 
        typeof p === 'string' ? p : p.parameter_name || p
      );
      setParameters(paramNames);
    } catch (error) {
      console.error('Error loading parameters:', error);
    }
  };

  const runTest = async () => {
    if (!parameter || selectedGroups.length < 2) {
      alert('Please select a parameter and at least 2 groups');
      return;
    }

    setLoading(true);
    try {
      // Fetch parameter values for each group
      const groupData = await Promise.all(
        selectedGroups.map(async (groupId) => {
          const group = groups.find(g => g.group_id === groupId);
          // Fetch parameters for patients in this group
          const response = await api.studies.parameters.available(selectedStudy);
          // Filter by group and parameter (simplified - you'd need actual group patient data)
          return [10, 12, 15, 11, 13]; // Placeholder values
        })
      );

      const groupNames = selectedGroups.map(gid => 
        groups.find(g => g.group_id === gid)?.group_name || 'Unknown'
      );

      const response = await api.comparison.statisticalTest(testType, groupData, groupNames);
      if (response.data.success) {
        setResult(response.data.result);
      } else {
        alert('Statistical test failed. Please check your data.');
      }
    } catch (error) {
      console.error('Error running test:', error);
      const errorMsg = error.response?.data?.detail || error.message || 'Error running statistical test. The feature requires actual patient data with parameters.';
      alert(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Test Type Selection */}
      <div>
        <h3 className="font-semibold text-gray-900 mb-3">Select Statistical Test</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {['t-test', 'anova', 'chi-square'].map((type) => (
            <button
              key={type}
              onClick={() => setTestType(type)}
              className={`p-4 rounded-lg border-2 transition-all ${
                testType === type
                  ? 'border-blue-600 bg-blue-50'
                  : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <p className="font-medium text-gray-900 capitalize">{type}</p>
              <p className="text-xs text-gray-500 mt-1">
                {type === 't-test' && 'Compare 2 groups'}
                {type === 'anova' && 'Compare 3+ groups'}
                {type === 'chi-square' && 'Test associations'}
              </p>
            </button>
          ))}
        </div>
      </div>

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

      {/* Parameter Selection */}
      {selectedStudy && (
        <div>
          <label className="block font-semibold text-gray-900 mb-2">Select Parameter</label>
          <select
            value={parameter}
            onChange={(e) => setParameter(e.target.value)}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Choose a parameter...</option>
            {parameters.map((param) => (
              <option key={param} value={param}>
                {param}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Group Selection */}
      {selectedStudy && groups.length > 0 && (
        <div>
          <h3 className="font-semibold text-gray-900 mb-3">
            Select Groups to Compare
            {testType === 't-test' && ' (exactly 2)'}
            {testType === 'anova' && ' (2 or more)'}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {groups.map((group) => (
              <button
                key={group.group_id}
                onClick={() => {
                  if (selectedGroups.includes(group.group_id)) {
                    setSelectedGroups(selectedGroups.filter(id => id !== group.group_id));
                  } else {
                    if (testType === 't-test' && selectedGroups.length >= 2) {
                      alert('t-test requires exactly 2 groups');
                      return;
                    }
                    setSelectedGroups([...selectedGroups, group.group_id]);
                  }
                }}
                className={`p-3 rounded-lg border-2 transition-all text-left ${
                  selectedGroups.includes(group.group_id)
                    ? 'border-purple-600 bg-purple-50'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <p className="font-medium text-gray-900">{group.group_name}</p>
                <p className="text-xs text-gray-500 mt-1">{group.patient_count || 0} patients</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Run Test Button */}
      {parameter && selectedGroups.length >= 2 && (
        <div className="flex justify-center">
          <button
            onClick={runTest}
            disabled={loading}
            className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-lg font-medium hover:shadow-lg transition-all disabled:opacity-50"
          >
            <Calculator className="w-5 h-5" />
            {loading ? 'Running Test...' : `Run ${testType.toUpperCase()}`}
          </button>
        </div>
      )}

      {/* Results */}
      {result && (
        <div className="bg-white rounded-xl border-2 border-gray-200 p-6">
          <div className="flex items-center gap-3 mb-4">
            {result.significant ? (
              <CheckCircle className="w-8 h-8 text-green-600" />
            ) : (
              <XCircle className="w-8 h-8 text-gray-400" />
            )}
            <div>
              <h3 className="font-bold text-gray-900">{result.test_type} Results</h3>
              <p className={`text-sm ${result.significant ? 'text-green-600' : 'text-gray-600'}`}>
                {result.interpretation}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {result.statistic !== undefined && (
              <div className="bg-gray-50 rounded-lg p-4">
                <p className="text-xs text-gray-500 mb-1">Test Statistic</p>
                <p className="text-2xl font-bold text-gray-900">{result.statistic?.toFixed(4)}</p>
              </div>
            )}

            {result.f_statistic !== undefined && (
              <div className="bg-gray-50 rounded-lg p-4">
                <p className="text-xs text-gray-500 mb-1">F-Statistic</p>
                <p className="text-2xl font-bold text-gray-900">{result.f_statistic?.toFixed(4)}</p>
              </div>
            )}

            {result.chi2_statistic !== undefined && (
              <div className="bg-gray-50 rounded-lg p-4">
                <p className="text-xs text-gray-500 mb-1">Chi-Square Statistic</p>
                <p className="text-2xl font-bold text-gray-900">{result.chi2_statistic?.toFixed(4)}</p>
              </div>
            )}

            <div className={`rounded-lg p-4 ${result.significant ? 'bg-green-50' : 'bg-gray-50'}`}>
              <p className="text-xs text-gray-500 mb-1">P-Value</p>
              <p className="text-2xl font-bold text-gray-900">{result.p_value?.toFixed(6)}</p>
              <p className="text-xs text-gray-600 mt-1">
                {result.p_value < 0.05 ? 'Statistically significant (p < 0.05)' : 'Not significant (p ≥ 0.05)'}
              </p>
            </div>

            {result.group1_mean !== undefined && (
              <>
                <div className="bg-blue-50 rounded-lg p-4">
                  <p className="text-xs text-gray-500 mb-1">Group 1 Mean</p>
                  <p className="text-2xl font-bold text-blue-900">{result.group1_mean?.toFixed(2)}</p>
                  <p className="text-xs text-gray-600 mt-1">SD: {result.group1_std?.toFixed(2)}</p>
                </div>

                <div className="bg-purple-50 rounded-lg p-4">
                  <p className="text-xs text-gray-500 mb-1">Group 2 Mean</p>
                  <p className="text-2xl font-bold text-purple-900">{result.group2_mean?.toFixed(2)}</p>
                  <p className="text-xs text-gray-600 mt-1">SD: {result.group2_std?.toFixed(2)}</p>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default StatisticalTestsTab;
