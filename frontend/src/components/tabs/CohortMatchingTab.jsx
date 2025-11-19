import React, { useState, useEffect } from 'react';
import { Users, Search } from 'lucide-react';
import { api } from '../../api';

const CohortMatchingTab = () => {
  const [studies, setStudies] = useState([]);
  const [selectedStudy, setSelectedStudy] = useState('');
  const [patients, setPatients] = useState([]);
  const [selectedPatient, setSelectedPatient] = useState('');
  const [similarPatients, setSimilarPatients] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadStudies();
  }, []);

  useEffect(() => {
    if (selectedStudy) {
      loadPatients();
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

  const loadPatients = async () => {
    try {
      const response = await api.studies.patients.list(selectedStudy);
      setPatients(response.data);
    } catch (error) {
      console.error('Error loading patients:', error);
    }
  };

  const findSimilar = async () => {
    if (!selectedStudy || !selectedPatient) {
      alert('Please select a study and patient');
      return;
    }

    setLoading(true);
    try {
      const response = await api.comparison.cohortMatching(selectedStudy, selectedPatient, 10);
      if (response.data.success) {
        setSimilarPatients(response.data);
      } else {
        alert(response.data.message || 'No similar patients found');
      }
    } catch (error) {
      console.error('Error finding similar patients:', error);
      const errorMsg = error.response?.data?.detail || error.message || 'Error finding similar patients';
      alert(errorMsg);
    } finally {
      setLoading(false);
    }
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

      {/* Patient Selection */}
      {selectedStudy && patients.length > 0 && (
        <div>
          <label className="block font-semibold text-gray-900 mb-2">Select Patient</label>
          <select
            value={selectedPatient}
            onChange={(e) => setSelectedPatient(e.target.value)}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Choose a patient...</option>
            {patients.map((patient) => (
              <option key={patient.patient_id} value={patient.patient_id}>
                {patient.patient_name} - {patient.age}y, {patient.gender}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Find Similar Button */}
      {selectedPatient && (
        <div className="flex justify-center">
          <button
            onClick={findSimilar}
            disabled={loading}
            className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-lg font-medium hover:shadow-lg transition-all disabled:opacity-50"
          >
            <Search className="w-5 h-5" />
            {loading ? 'Searching...' : 'Find Similar Patients'}
          </button>
        </div>
      )}

      {/* Results */}
      {similarPatients && (
        <div className="space-y-4">
          {/* Target Patient */}
          <div className="bg-gradient-to-r from-blue-50 to-purple-50 rounded-xl border-2 border-blue-200 p-6">
            <h3 className="font-bold text-gray-900 mb-3">Target Patient</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <p className="text-xs text-gray-500">Patient ID</p>
                <p className="font-medium">{similarPatients.target_patient.patient_id}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Name</p>
                <p className="font-medium">{similarPatients.target_patient.patient_name}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Age</p>
                <p className="font-medium">{similarPatients.target_patient.age} years</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Gender</p>
                <p className="font-medium">{similarPatients.target_patient.gender}</p>
              </div>
            </div>
          </div>

          {/* Similar Patients */}
          <div>
            <h3 className="font-bold text-gray-900 mb-3">Similar Patients (Ranked by Similarity)</h3>
            <div className="space-y-3">
              {similarPatients.similar_patients.map((patient, idx) => (
                <div
                  key={patient.patient_id}
                  className="bg-white rounded-lg border border-gray-200 p-4 hover:shadow-md transition-shadow"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <span className="flex items-center justify-center w-8 h-8 bg-blue-100 text-blue-700 rounded-full font-bold text-sm">
                          #{idx + 1}
                        </span>
                        <div>
                          <p className="font-medium text-gray-900">{patient.patient_name}</p>
                          <p className="text-xs text-gray-500">
                            {patient.age} years • {patient.gender}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mt-3">
                        <div className="bg-gray-50 rounded p-2">
                          <p className="text-xs text-gray-500">Similarity Score</p>
                          <p className="font-bold text-blue-600">
                            {(patient.similarity_score * 100).toFixed(1)}%
                          </p>
                        </div>
                        <div className="bg-gray-50 rounded p-2">
                          <p className="text-xs text-gray-500">Common Parameters</p>
                          <p className="font-bold text-gray-900">{patient.common_parameters}</p>
                        </div>
                        <div className="bg-gray-50 rounded p-2">
                          <p className="text-xs text-gray-500">Demographic Match</p>
                          <p className="font-bold text-gray-900">
                            {patient.demographic_match ? '✓ Yes' : '✗ No'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Similarity Bar */}
                    <div className="ml-4">
                      <div className="w-24 h-2 bg-gray-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-blue-500 to-purple-500"
                          style={{ width: `${patient.similarity_score * 100}%` }}
                        ></div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CohortMatchingTab;
