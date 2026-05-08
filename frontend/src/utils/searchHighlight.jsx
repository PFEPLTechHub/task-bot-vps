import React from 'react';

/**
 * Highlight search terms in text
 * @param {string} text - The text to highlight
 * @param {string} searchQuery - The search query to highlight
 * @returns {JSX.Element|string} - Text with highlighted matches
 */
export function highlightSearchTerm(text, searchQuery) {
  if (!text || !searchQuery || searchQuery.trim().length < 2) {
    return text;
  }

  const searchTerm = searchQuery.trim();
  const regex = new RegExp(`(${escapeRegex(searchTerm)})`, 'gi');
  const parts = text.split(regex);

  return parts.map((part, index) => {
    if (regex.test(part)) {
      // Reset regex lastIndex for next test
      regex.lastIndex = 0;
      return (
        <mark key={index} className="bg-yellow-200 text-yellow-900 px-0.5 rounded">
          {part}
        </mark>
      );
    }
    return part;
  });
}

/**
 * Escape special regex characters
 * @param {string} str - String to escape
 * @returns {string} - Escaped string
 */
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Highlight search terms in text (returns string with HTML)
 * Alternative version that returns HTML string instead of JSX
 * @param {string} text - The text to highlight
 * @param {string} searchQuery - The search query to highlight
 * @returns {string} - HTML string with highlighted matches
 */
export function highlightSearchTermHTML(text, searchQuery) {
  if (!text || !searchQuery || searchQuery.trim().length < 2) {
    return text;
  }

  const searchTerm = searchQuery.trim();
  const regex = new RegExp(`(${escapeRegex(searchTerm)})`, 'gi');
  
  return text.replace(regex, '<mark class="bg-yellow-200 text-yellow-900 px-0.5 rounded">$1</mark>');
}

