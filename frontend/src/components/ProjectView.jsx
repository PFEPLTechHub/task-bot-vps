import React from 'react'
import { getPriorityStyle, PRIORITY_STYLE_MAP } from '../utils/taskDisplay'
import { highlightSearchTerm } from '../utils/searchHighlight'

export function ProjectView({ tasks, onItemClick, projects, readOnly = false, showPriorityColors = false, showImageTags = true, view = 'project', searchQuery = '' }) {
  // Check if there are no tasks at all
  if (tasks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-8">
        <svg className="w-24 h-24 text-gray-300 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
        </svg>
        <h3 className="text-xl font-semibold text-gray-700 mb-2">No Tasks Found</h3>
        <p className="text-gray-500 text-center max-w-md">
          There are no tasks matching your current filters. Try changing the status filter or check back later.
        </p>
      </div>
    )
  }
  
  // Group tasks by project_name (null/empty -> 'No Project' or 'CC Tasks' for CC view)
  const noProjectLabel = view === 'cc' ? 'CC Tasks' : 'No Project'
  const groups = {}
  tasks.forEach(t => {
    const k = t.project_name || noProjectLabel
    if (!groups[k]) groups[k] = []
    groups[k].push(t)
  })
  
  // Sort: No Project/CC Tasks last, others alphabetically
  const keys = Object.keys(groups).sort((a, b) => {
    if (a === noProjectLabel) return 1
    if (b === noProjectLabel) return -1
    return a.localeCompare(b)
  })
  
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-4 gap-6 px-6 pb-6 pt-3">
      {keys.map(k => (
        <div key={k} className="card">
          <div className="bg-gray-50 px-4 py-3 border-b border-gray-200 rounded-t-xl">
            <h3 className="font-semibold text-gray-900">{k}</h3>
            <span className="text-sm text-gray-600">({groups[k].length} tasks)</span>
          </div>
          
          <div className="p-4 space-y-3 max-h-[600px] scroll-area scroll-area--paper-thin">
            {groups[k].length ? (
              groups[k].map(t => {
                const { style: priorityStyle } = getPriorityStyle(t.priority)
                const defaultStyle = PRIORITY_STYLE_MAP.none
                const colorClasses = showPriorityColors ? priorityStyle.card : defaultStyle.card
                const hoverClasses = readOnly
                  ? 'hover:bg-gray-100'
                  : showPriorityColors
                    ? priorityStyle.hover
                    : defaultStyle.hover
                const interactionClass = readOnly ? 'cursor-default' : 'cursor-pointer'
                const hasImage = Boolean(t.image_path || t.image_thumbnail_path)

                // Get assignee name for CC View
                const assigneeName = t.employee_first_name && t.employee_last_name 
                  ? `${t.employee_first_name} ${t.employee_last_name}`.trim()
                  : t.employee_name || t.employee_username || 'Unknown'

                return (
                  <div
                    key={t.id}
                    className={`p-3 rounded-lg border transition-all duration-200 ${colorClasses} ${hoverClasses} ${interactionClass}`}
                    onClick={() => onItemClick(t)}
                  >
                    {view === 'cc' && (
                      <div className="mb-2 pb-2 border-b border-gray-200">
                        <span className="text-xs font-semibold text-blue-600 bg-blue-50 px-2 py-1 rounded">
                          👤 Assigned to: {assigneeName}
                        </span>
                      </div>
                    )}
                    <p className="text-gray-900 text-sm leading-relaxed whitespace-pre-wrap break-words">
                      {searchQuery && searchQuery.trim().length >= 2 
                        ? highlightSearchTerm(t.description || '', searchQuery)
                        : t.description
                      }
                    </p>
                    {showImageTags && hasImage && (
                      <span className="inline-block mt-2 text-xs text-gray-600">📷 Image attached</span>
                    )}
                  </div>
                )
              })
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