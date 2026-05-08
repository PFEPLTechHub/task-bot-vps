import React from 'react'
import ReactDOM from 'react-dom/client'
import { SharedView } from './SharedView'
import './index.css'

// Extract share token from URL path
function getShareTokenFromPath() {
  const path = window.location.pathname
  const match = path.match(/\/shared\/([a-f0-9]+)/)
  return match ? match[1] : null
}

function App() {
  const shareToken = getShareTokenFromPath()
  
  if (!shareToken) {
    return React.createElement('div', { className: 'min-h-screen bg-gray-50 flex items-center justify-center' },
      React.createElement('div', { className: 'text-center' },
        React.createElement('div', { className: 'text-red-600 text-6xl mb-4' }, '🔒'),
        React.createElement('h1', { className: 'text-2xl font-bold text-gray-900 mb-2' }, 'Invalid Share Link'),
        React.createElement('p', { className: 'text-gray-600 mb-4' }, 'This share link is invalid or malformed.'),
        React.createElement('p', { className: 'text-sm text-gray-500' }, 'Please check the link and try again.')
      )
    )
  }

  return React.createElement(SharedView, { shareToken: shareToken })
}

ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App))
