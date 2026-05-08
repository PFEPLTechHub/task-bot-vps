import React from 'react'
import { highlightSearchTerm } from '../utils/searchHighlight'

export function StatusView({ tasks, onItemClick, readOnly = false, showImageTags = true, searchQuery = '' }) {
  const groups = {
    overdue: tasks.filter(t => t.status === 'overdue'),
    pending: tasks.filter(t => t.status === 'pending'),
    in_progress: tasks.filter(t => t.status === 'in_progress'),
    completed: tasks.filter(t => t.status === 'completed')
  }
  
  const order = ['overdue', 'pending', 'in_progress', 'completed']
  const titles = { 
    overdue: 'Overdue', 
    pending: 'Pending', 
    in_progress: 'In Progress',
    completed: 'Completed' 
  }
  
  const statusColors = {
    overdue: 'bg-red-50 border-red-200',
    pending: 'bg-yellow-50 border-yellow-200',
    in_progress: 'bg-blue-50 border-blue-200',
    completed: 'bg-green-50 border-green-200'
  }
  
  const headerColors = {
    overdue: 'bg-red-100 text-red-900',
    pending: 'bg-yellow-100 text-yellow-900',
    in_progress: 'bg-blue-100 text-blue-900',
    completed: 'bg-green-100 text-green-900'
  }

  // Check if there are no tasks at all
  if (tasks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-8">
        <svg className="w-24 h-24 text-gray-300 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
        </svg>
        <h3 className="text-xl font-semibold text-gray-700 mb-2">No Tasks Found</h3>
        <p className="text-gray-500 text-center max-w-md">
          There are no tasks matching your current filters. Try changing the status filter or check back later.
        </p>
      </div>
    )
  }
  
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 px-6 pb-6 pt-3">
      {order.map(s => (
        <div key={s} className="card">
          <div className={`px-4 py-3 rounded-t-xl ${headerColors[s]}`}>
            <h3 className="font-semibold">{titles[s]}</h3>
            <span className="text-sm opacity-75">({groups[s].length} tasks)</span>
          </div>
          
          <div className="p-4 space-y-3 max-h-[600px] scroll-area scroll-area--paper-thin">
            {groups[s].length ? (
              groups[s].map(t => (
                <div
                  key={t.id}
                  className={`p-3 rounded-lg border cursor-pointer transition-all duration-200 hover:shadow-sm ${statusColors[s]}`}
                  onClick={() => onItemClick(t)}
                >
                  <p className="text-gray-900 text-sm leading-relaxed whitespace-pre-wrap break-words">
                    {searchQuery && searchQuery.trim().length >= 2 
                      ? highlightSearchTerm(t.description || '', searchQuery)
                      : t.description
                    }
                  </p>
                  {showImageTags && t.image_path && (
                    <span className="inline-block mt-2 text-xs text-gray-700">📷 Image attached</span>
                  )}
                </div>
              ))
            ) : (
              <div className="text-center py-8 text-gray-500">
                <svg className="mx-auto h-8 w-8 text-gray-300 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
                <p className="text-sm">No tasks</p>
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}