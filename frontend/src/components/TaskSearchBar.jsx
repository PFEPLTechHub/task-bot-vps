import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Search, X } from 'lucide-react';

export function TaskSearchBar({ onSearch, searchQuery: externalQuery, debounceMs = 500 }) {
  const [localQuery, setLocalQuery] = useState(externalQuery || '');
  const debounceTimer = useRef(null);
  const inputRef = useRef(null);

  // Sync with external query (when cleared externally)
  useEffect(() => {
    if (externalQuery !== localQuery) {
      setLocalQuery(externalQuery || '');
    }
  }, [externalQuery]);

  const handleClear = useCallback(() => {
    setLocalQuery('');
    onSearch(''); // Immediately clear search
  }, [onSearch]);

  // Keyboard shortcut: Ctrl+K or / to focus search
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ctrl+K or Cmd+K (Mac) to focus search
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
      // / key to focus search (only if not typing in an input)
      else if (e.key === '/' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
        e.preventDefault();
        inputRef.current?.focus();
      }
      // Escape to clear and blur search
      else if (e.key === 'Escape' && document.activeElement === inputRef.current) {
        handleClear();
        inputRef.current?.blur();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleClear]);

  // Debounced search
  useEffect(() => {
    // Clear previous timer
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    // Don't search if query is too short (< 2 chars) or empty
    if (localQuery.trim().length < 2 && localQuery.trim().length > 0) {
      return; // Wait for more characters
    }

    // Set new timer
    debounceTimer.current = setTimeout(() => {
      onSearch(localQuery.trim());
    }, debounceMs);

    // Cleanup
    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
    };
  }, [localQuery, onSearch, debounceMs]);

  const handleChange = (e) => {
    setLocalQuery(e.target.value);
  };

  return (
    <div className="relative w-full">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={20} />
        <input
          ref={inputRef}
          type="text"
          value={localQuery}
          onChange={handleChange}
          placeholder="Search tasks... (Ctrl+K or /)"
          className="w-full pl-10 pr-10 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
        />
        {localQuery && (
          <button
            onClick={handleClear}
            className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
            aria-label="Clear search"
          >
            <X size={18} />
          </button>
        )}
      </div>
      {localQuery.trim().length > 0 && localQuery.trim().length < 2 && (
        <p className="absolute -bottom-5 left-0 text-xs text-gray-500 whitespace-nowrap">
          Type at least 2 characters
        </p>
      )}
    </div>
  );
}

