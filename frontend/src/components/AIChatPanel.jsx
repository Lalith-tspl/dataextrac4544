import React, { useState, useEffect, useRef } from 'react';
import { X, Send, Sparkles, MessageCircle, Trash2, Lightbulb } from 'lucide-react';
import { api } from '../api';

const AIChatPanel = ({ studyId, patientId, context, onClose }) => {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    loadHistory();
    if (studyId) {
      loadSuggestions();
    }
  }, [studyId, patientId]);

  const loadHistory = async () => {
    try {
      const response = await api.chat.getHistory(studyId, patientId, 20);
      if (response.data.success) {
        const formattedMessages = response.data.messages.reverse().map(msg => ([
          { role: 'user', content: msg.user_message, timestamp: msg.created_at },
          { role: 'ai', content: msg.ai_response, citations: msg.citations, timestamp: msg.created_at }
        ])).flat();
        setMessages(formattedMessages);
      }
    } catch (error) {
      console.error('Error loading chat history:', error);
    }
  };

  const loadSuggestions = async () => {
    try {
      const response = await api.chat.getSuggestions(studyId);
      if (response.data.success) {
        setSuggestions(response.data.suggestions.slice(0, 4));
      }
    } catch (error) {
      console.error('Error loading suggestions:', error);
    }
  };

  const sendMessage = async () => {
    if (!input.trim()) return;

    const userMessage = { role: 'user', content: input, timestamp: new Date().toISOString() };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      const response = await api.chat.sendMessage(input, studyId, patientId, context);
      
      if (response.data.success) {
        const aiMessage = {
          role: 'ai',
          content: response.data.response,
          citations: response.data.citations,
          timestamp: new Date().toISOString()
        };
        setMessages(prev => [...prev, aiMessage]);
      }
    } catch (error) {
      console.error('Error sending message:', error);
      let errorMsg = 'Sorry, I encountered an error. ';
      
      if (error.response?.status === 500) {
        errorMsg += 'The AI service may not be configured. Please check GEMINI_API_KEY in backend.';
      } else if (error.response?.data?.detail) {
        errorMsg += error.response.data.detail;
      } else {
        errorMsg += 'Please try again or contact support.';
      }
      
      const errorMessage = {
        role: 'ai',
        content: errorMsg,
        timestamp: new Date().toISOString()
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setLoading(false);
    }
  };

  const clearHistory = async () => {
    if (!studyId) return;
    
    if (window.confirm('Clear all chat history for this study?')) {
      try {
        await api.chat.clearHistory(studyId);
        setMessages([]);
      } catch (error) {
        console.error('Error clearing history:', error);
      }
    }
  };

  const handleSuggestionClick = (suggestion) => {
    setInput(suggestion);
  };

  return (
    <div className="fixed bottom-6 right-6 w-96 h-[600px] bg-white rounded-2xl shadow-2xl flex flex-col z-50 border border-gray-200">
      {/* Header */}
      <div className="bg-gradient-to-r from-purple-600 to-blue-600 text-white p-4 rounded-t-2xl flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5" />
          <h3 className="font-bold">BioDocs AI Assistant</h3>
        </div>
        <div className="flex items-center gap-2">
          {studyId && (
            <button
              onClick={clearHistory}
              className="p-1 hover:bg-white hover:bg-opacity-20 rounded transition-colors"
              title="Clear history"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={onClose}
            className="p-1 hover:bg-white hover:bg-opacity-20 rounded transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Context Badge */}
      {(studyId || patientId) && (
        <div className="px-4 py-2 bg-blue-50 border-b border-blue-100 text-xs">
          <span className="text-blue-700 font-medium">
            {studyId && '📁 Study Context'}
            {patientId && ' • 👤 Patient Context'}
          </span>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <div className="text-center py-8 text-gray-500">
            <MessageCircle className="w-12 h-12 mx-auto mb-3 text-gray-300" />
            <p className="text-sm">Ask me anything about your medical data!</p>
          </div>
        )}

        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[80%] rounded-lg p-3 ${
                msg.role === 'user'
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-100 text-gray-900'
              }`}
            >
              <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
              
              {/* Citations */}
              {msg.citations && msg.citations.length > 0 && (
                <div className="mt-2 pt-2 border-t border-gray-300">
                  <p className="text-xs text-gray-600 font-medium mb-1">Sources:</p>
                  <div className="flex flex-wrap gap-1">
                    {msg.citations.map((citation, cidx) => (
                      <span
                        key={cidx}
                        className="text-xs bg-white px-2 py-1 rounded border border-gray-200"
                      >
                        {citation.type === 'study' && '📁'}
                        {citation.type === 'patient' && '👤'}
                        {citation.type === 'parameter' && '📊'}
                        {' '}
                        {citation.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              
              <p className="text-xs mt-1 opacity-70">
                {new Date(msg.timestamp).toLocaleTimeString()}
              </p>
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-gray-100 rounded-lg p-3">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Suggestions */}
      {messages.length === 0 && suggestions.length > 0 && (
        <div className="px-4 py-2 border-t border-gray-200">
          <div className="flex items-center gap-1 mb-2">
            <Lightbulb className="w-3 h-3 text-yellow-600" />
            <p className="text-xs text-gray-600 font-medium">Suggested questions:</p>
          </div>
          <div className="space-y-1">
            {suggestions.slice(0, 3).map((suggestion, idx) => (
              <button
                key={idx}
                onClick={() => handleSuggestionClick(suggestion)}
                className="w-full text-left text-xs p-2 bg-gray-50 hover:bg-gray-100 rounded border border-gray-200 transition-colors"
              >
                {suggestion}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Input */}
      <div className="p-4 border-t border-gray-200">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && !loading && sendMessage()}
            placeholder="Ask about your data..."
            className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
            disabled={loading}
          />
          <button
            onClick={sendMessage}
            disabled={loading || !input.trim()}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default AIChatPanel;
