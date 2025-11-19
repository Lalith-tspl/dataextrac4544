import React, { useState, useEffect } from 'react';
import { Users, UserPlus, X } from 'lucide-react';
import { api } from '../../api';

const PatientsTab = ({ studyId, onPatientClick }) => {
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [adding, setAdding] = useState(false);
  const [existingPatientId, setExistingPatientId] = useState('');
  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState('');

  useEffect(() => {
    fetchPatients();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studyId]);

  const fetchPatients = async () => {
    try {
      const response = await fetch(`/api/studies/${studyId}/patients`);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const data = await response.json();
      console.log('Fetched patients:', data);
      console.log('Patients array length:', data?.length);
      setPatients(Array.isArray(data) ? data : []);
      setLoading(false);
    } catch (error) {
      console.error('Error fetching patients:', error);
      setPatients([]);
      setLoading(false);
    }
  };

  const fetchGroups = async () => {
    try {
      const response = await fetch(`/api/studies/${studyId}/groups`);
      const data = await response.json();
      setGroups(data);
    } catch (error) {
      console.error('Error fetching groups:', error);
    }
  };

  const addExistingPatient = async () => {
    if (!existingPatientId.trim()) {
      alert('Enter a patient code (e.g., P026)');
      return;
    }
    setAdding(true);
    try {
      // Use new endpoint that accepts patient_code in request body
      const response = await fetch(`/api/studies/${studyId}/patients/add`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          patient_code: existingPatientId.trim(),
          group_id: selectedGroupId || null
        })
      });
      
      const result = await response.json();
      
      if (response.ok && result.success) {
        alert(`Patient ${result.patient_name} added successfully!`);
        await fetchPatients();
        setShowAddModal(false);
        setExistingPatientId('');
        setSelectedGroupId('');
      } else {
        alert(result.message || result.detail || 'Failed to add patient');
      }
    } catch (err) {
      console.error('Error adding patient:', err);
      alert('Error adding patient: ' + err.message);
    } finally {
      setAdding(false);
    }
  };

  const handleUploadToStudy = async (e) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setAdding(true);
    try {
      const formData = new FormData();
      formData.append('file', files[0]);
      const url = selectedGroupId ? `/api/studies/${studyId}/upload?group_id=${selectedGroupId}` : `/api/studies/${studyId}/upload`;
      const response = await fetch(url, { method: 'POST', body: formData });
      const result = await response.json();
      if (result && result.success) {
        await fetchPatients();
        setShowAddModal(false);
        setSelectedGroupId('');
      } else {
        alert(result.error || 'Upload failed');
      }
    } catch (err) {
      alert('Error uploading file');
    } finally {
      setAdding(false);
      e.target.value = '';
    }
  };

  if (loading) {
    return <div className="text-center py-8">Loading patients...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-900">Study Patients</h2>
        <button onClick={() => { setShowAddModal(true); fetchGroups(); }} className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
          <UserPlus className="w-4 h-4" />
          Add Patient
        </button>
      </div>

      {patients.length === 0 ? (
        <div className="bg-white rounded-xl shadow-md p-12 text-center">
          <Users className="w-16 h-16 text-gray-300 mx-auto mb-4" />
          <h3 className="text-xl font-semibold text-gray-600 mb-2">No patients yet</h3>
          <p className="text-gray-500">Upload patient data to get started</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-md overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Name</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Age</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Gender</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Group</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Added</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {patients.map((patient) => (
                <tr 
                  key={patient.patient_id} 
                  onClick={() => onPatientClick && onPatientClick(patient.patient_id)}
                  className="hover:bg-blue-50 cursor-pointer transition-colors"
                >
                  <td className="px-6 py-4 text-sm font-medium text-gray-900">{patient.name}</td>
                  <td className="px-6 py-4 text-sm text-gray-600">{patient.age}</td>
                  <td className="px-6 py-4 text-sm text-gray-600">{patient.gender}</td>
                  <td className="px-6 py-4 text-sm text-gray-600">
                    {patient.group_id ? `Group ${patient.group_id}` : 'Ungrouped'}
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-600">
                    {new Date(patient.added_at).toLocaleDateString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showAddModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-bold text-gray-900">Add Patient to Study</h3>
              <button onClick={() => setShowAddModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Existing Patient ID</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={existingPatientId}
                    onChange={(e) => setExistingPatientId(e.target.value)}
                    placeholder="P026 or 26"
                    className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                  <select
                    value={selectedGroupId}
                    onChange={(e) => setSelectedGroupId(e.target.value)}
                    className="px-3 py-2 border border-gray-300 rounded-lg"
                  >
                    <option value="">No Group</option>
                    {groups.map((g) => (
                      <option key={g.group_id} value={g.group_id}>{g.group_name}</option>
                    ))}
                  </select>
                  <button onClick={addExistingPatient} disabled={adding} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
                    {adding ? 'Adding...' : 'Add'}
                  </button>
                </div>
                <p className="text-xs text-gray-500 mt-1">Adds an existing patient record to this study</p>
              </div>
              <div className="pt-2 border-t border-gray-200">
                <label className="block text-sm font-semibold text-gray-700 mb-2">Upload Document to Create/Associate</label>
                <label className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer">
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" onChange={handleUploadToStudy} className="hidden" />
                  Upload & Add
                </label>
                <div className="mt-2">
                  <label className="text-sm text-gray-700 mr-2">Assign to Group:</label>
                  <select
                    value={selectedGroupId}
                    onChange={(e) => setSelectedGroupId(e.target.value)}
                    className="px-3 py-2 border border-gray-300 rounded-lg"
                  >
                    <option value="">No Group</option>
                    {groups.map((g) => (
                      <option key={g.group_id} value={g.group_id}>{g.group_name}</option>
                    ))}
                  </select>
                </div>
                <p className="text-xs text-gray-500 mt-1">Processes a document and automatically associates the extracted patient</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PatientsTab;
