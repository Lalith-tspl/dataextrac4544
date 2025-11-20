import React, { useState, useEffect, useRef } from 'react';
import { Search, UserPlus, User, Check } from 'lucide-react';
import { api } from '../api';

const PatientContextSelector = ({ onSelect, selectedPatientId, patients: propPatients }) => {
  const [localPatients, setLocalPatients] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const dropdownRef = useRef(null);

  // Use prop patients if available, otherwise use local state
  const patients = propPatients || localPatients;

  useEffect(() => {
    // Only load if props are not provided
    if (!propPatients) {
      loadPatients();
    }
  }, [propPatients]);

  useEffect(() => {
    if (selectedPatientId && patients.length > 0) {
      const patient = patients.find(p => p.id === selectedPatientId);
      if (patient) setSelectedPatient(patient);
    }
  }, [selectedPatientId, patients]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const loadPatients = async () => {
    try {
      setLoading(true);
      console.log('Loading patients from API...');
      const response = await api.getPatients();
      console.log('API Response:', response);
      console.log('Patients data:', response.data);
      setLocalPatients(response.data || []);
    } catch (error) {
      console.error("Failed to load patients:", error);
      console.error("Error details:", error.response?.data || error.message);
      setLocalPatients([]); // Set empty array on error
    } finally {
      setLoading(false);
    }
  };

  const handleSelect = (patient) => {
    setSelectedPatient(patient);
    onSelect(patient ? patient.id : null); // Pass null for new patient
    setIsOpen(false);
    setSearchTerm('');
  };

  const filteredPatients = patients.filter(p => {
    const searchLower = searchTerm.toLowerCase();
    const patientId = String(p.id || p.patient_id || '').toLowerCase();
    const patientName = (p.name || '').toLowerCase();
    return patientName.includes(searchLower) || patientId.includes(searchLower);
  });

  return (
    <div className="w-full relative" ref={dropdownRef}>
      <label className="block text-sm font-semibold text-slate-800 mb-3">
        Patient Context
      </label>

      <div className="relative">
        <div
          className={`
            flex items-center justify-between w-full px-4 py-3 bg-white border-2 rounded-xl cursor-pointer transition-all
            ${isOpen ? 'border-blue-500 shadow-lg shadow-blue-100' : 'border-slate-200 hover:border-blue-300 hover:shadow-md'}
          `}
          onClick={() => setIsOpen(!isOpen)}
        >
          <div className="flex items-center gap-3">
            <div className={`p-2.5 rounded-lg ${selectedPatient ? 'bg-blue-500 text-white' : 'bg-emerald-500 text-white'}`}>
              {selectedPatient ? <User size={18} /> : <UserPlus size={18} />}
            </div>
            <div>
              <p className="font-semibold text-slate-900">
                {selectedPatient ? selectedPatient.name : "New Patient"}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedPatient
                  ? `ID: ${selectedPatient.id} • ${selectedPatient.age}y • ${selectedPatient.gender}`
                  : "Auto-extract details from document"
                }
              </p>
            </div>
          </div>
          <div className="text-slate-400">
            <svg className={`w-5 h-5 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </div>
        </div>

        {isOpen && (
          <div className="absolute z-[100] w-full mt-3 bg-white border-2 border-blue-200 rounded-xl shadow-2xl max-h-64 overflow-hidden flex flex-col">
            <div className="p-3 bg-slate-50 border-b border-slate-200 shrink-0">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input
                  type="text"
                  placeholder="Search patients..."
                  className="w-full pl-9 pr-4 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                />
              </div>
            </div>

            <div className="overflow-y-auto flex-1 max-h-52">
              <div
                className="p-3 hover:bg-slate-50 cursor-pointer flex items-center gap-3 border-b border-slate-100"
                onClick={() => handleSelect(null)}
              >
                <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg">
                  <UserPlus size={18} />
                </div>
                <div>
                  <p className="font-medium text-slate-900">New Patient</p>
                  <p className="text-xs text-slate-500">Create new record from document</p>
                </div>
                {!selectedPatient && <Check size={16} className="ml-auto text-emerald-600" />}
              </div>

              {loading ? (
                <div className="p-8 text-center">
                  <div className="inline-block w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mb-2"></div>
                  <p className="text-sm text-slate-500">Loading patients...</p>
                </div>
              ) : filteredPatients.length === 0 && searchTerm ? (
                <div className="p-8 text-center text-slate-500 text-sm">
                  No patients found matching "<span className="font-semibold">{searchTerm}</span>"
                </div>
              ) : filteredPatients.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-sm">
                  <p className="font-medium mb-1">No patients available</p>
                  <p className="text-xs">Upload documents to create patient records</p>
                </div>
              ) : (
                filteredPatients.map(patient => (
                  <div
                    key={patient.id}
                    className={`p-3 hover:bg-blue-50 cursor-pointer flex items-center gap-3 transition-colors ${selectedPatient?.id === patient.id ? 'bg-blue-50' : ''}`}
                    onClick={() => handleSelect(patient)}
                  >
                    <div className="w-10 h-10 bg-blue-500 text-white rounded-lg flex items-center justify-center font-bold text-sm">
                      {patient.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1">
                      <p className="font-semibold text-slate-900">{patient.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        ID: {patient.id || patient.patient_id} • {patient.age}y • {patient.gender}
                      </p>
                    </div>
                    {selectedPatient?.id === patient.id && (
                      <div className="w-6 h-6 bg-blue-500 rounded-full flex items-center justify-center">
                        <Check size={14} className="text-white" />
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default PatientContextSelector;
