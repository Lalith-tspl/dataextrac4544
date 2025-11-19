import React, { useState } from 'react';
import { GitCompare, BarChart3, Grid3x3, Users } from 'lucide-react';
import CrossStudyTab from './tabs/CrossStudyTab';
import StatisticalTestsTab from './tabs/StatisticalTestsTab';
import CorrelationMatrixTab from './tabs/CorrelationMatrixTab';
import CohortMatchingTab from './tabs/CohortMatchingTab';

const ComparisonDashboard = () => {
  const [activeSubTab, setActiveSubTab] = useState('cross-study');

  const tabs = [
    { id: 'cross-study', label: 'Cross-Study Analysis', icon: GitCompare },
    { id: 'statistical', label: 'Statistical Tests', icon: BarChart3 },
    { id: 'correlation', label: 'Correlation Matrix', icon: Grid3x3 },
    { id: 'cohort', label: 'Cohort Matching', icon: Users },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-r from-purple-50 to-blue-50 rounded-xl p-6 border border-purple-200">
        <h2 className="text-2xl font-bold text-gray-900 mb-2">Smart Parameter Comparison</h2>
        <p className="text-gray-600">
          Advanced analytics for cross-study analysis, statistical testing, and cohort matching
        </p>
      </div>

      {/* Sub-navigation */}
      <div className="bg-white rounded-xl border border-gray-200 p-2">
        <div className="flex flex-wrap gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveSubTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${
                  activeSubTab === tab.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-50 text-gray-700 hover:bg-gray-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="font-medium text-sm">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Content */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        {activeSubTab === 'cross-study' && <CrossStudyTab />}
        {activeSubTab === 'statistical' && <StatisticalTestsTab />}
        {activeSubTab === 'correlation' && <CorrelationMatrixTab />}
        {activeSubTab === 'cohort' && <CohortMatchingTab />}
      </div>
    </div>
  );
};

export default ComparisonDashboard;
