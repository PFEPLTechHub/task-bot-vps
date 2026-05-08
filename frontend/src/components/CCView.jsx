import React, { useState } from 'react'
import { Calendar, Clock, User, Mail } from 'lucide-react'

export function CCView({ tasks, onItemClick, team, showImageTags = true }) {
  const [expandedTask, setExpandedTask] = useState(null)

  if (!tasks || tasks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-6">
        <div className="text-center">
          <Mail className="mx-auto h-16 w-16 text-gray-400 mb-4" />
          <h3 className="text-xl font-medium text-gray-900 mb-2">No CC'd Tasks</h3>
          <p className="text-gray-500 mb-4">
            You are not CC'd on any tasks at the moment.
          </p>
          <p className="text-sm text-gray-400">
            When you're added as a CC on a task, it will appear here for your reference.
          </p>
        </div>
      </div>
    )
  }

  const getPriorityColor = (priority) => {
    if (!priority) return 'bg-gray-100 text-gray-700'
    const p = priority.toLowerCase()
    if (p === 'high') return 'bg-red-100 text-red-700'
    if (p === 'medium') return 'bg-yellow-100 text-yellow-700'
    if (p === 'low') return 'bg-green-100 text-green-700'
    return 'bg-gray-100 text-gray-700'
  }

  const getStatusColor = (status) => {
    switch (status) {
      case 'pending':
        return 'bg-gray-100 text-gray-700'
      case 'in_progress':
        return 'bg-blue-100 text-blue-700'
      case 'completed':
        return 'bg-green-100 text-green-700'
      case 'overdue':
        return 'bg-red-100 text-red-700'
      default:
        return 'bg-gray-100 text-gray-700'
    }
  }

  const formatStatus = (status) => {
    if (!status) return 'Unknown'
    return status
      .split('_')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ')
  }

  const getEmployeeName = (task) => {
    if (!task.employee_id) return 'Unassigned'
    // Use the employee name from the task data (already fetched from backend)
    if (task.employee_name) return task.employee_name
    if (task.employee_username) return task.employee_username
    // Fallback to team lookup if needed
    const employee = team.find(t => t.id === task.employee_id)
    return employee ? (employee.name || employee.username || `Employee ${task.employee_id}`) : `Employee ${task.employee_id}`
  }

  const formatDate = (dateString) => {
    if (!dateString) return 'No due date'
    const date = new Date(dateString)
    return date.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric', 
      year: 'numeric' 
    })
  }

  const toggleTaskExpand = (taskId) => {
    setExpandedTask(expandedTask === taskId ? null : taskId)
  }

  return (
    <div className="p-6">
      <div className="mb-6">
        <div className="flex items-center gap-2 mb-2">
          <Mail className="text-blue-600" size={24} />
          <h2 className="text-xl font-semibold text-gray-900">Tasks You're CC'd On</h2>
        </div>
        <p className="text-sm text-gray-600">
          View all tasks where you've been added for reference and updates
        </p>
      </div>

      <div className="space-y-3">
        {tasks.map(task => {
          const isExpanded = expandedTask === task.id
          
          return (
            <div
              key={task.id}
              className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden hover:shadow-md transition-shadow"
            >
              {/* Task Header - Always Visible */}
              <div
                className="p-4 cursor-pointer"
                onClick={() => toggleTaskExpand(task.id)}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start gap-3 mb-2">
                      {showImageTags && task.image_path && (
                        <div className="flex-shrink-0 mt-1">
                          <div className="w-6 h-6 bg-blue-50 rounded flex items-center justify-center">
                            <svg 
                              className="w-4 h-4 text-blue-600" 
                              fill="none" 
                              stroke="currentColor" 
                              viewBox="0 0 24 24"
                            >
                              <path 
                                strokeLinecap="round" 
                                strokeLinejoin="round" 
                                strokeWidth={2} 
                                d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" 
                              />
                            </svg>
                          </div>
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <h3 className="font-medium text-gray-900 mb-1 break-words">
                          {task.description}
                        </h3>
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${getStatusColor(task.status)}`}>
                            {formatStatus(task.status)}
                          </span>
                          {task.priority && (
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${getPriorityColor(task.priority)}`}>
                              {task.priority}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Expand/Collapse Icon */}
                  <div className="flex-shrink-0">
                    <svg
                      className={`w-5 h-5 text-gray-400 transition-transform ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 9l-7 7-7-7"
                      />
                    </svg>
                  </div>
                </div>
              </div>

              {/* Expanded Details */}
              {isExpanded && (
                <div className="px-4 pb-4 border-t border-gray-100">
                  <div className="pt-4 space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <User size={16} className="text-gray-400" />
                        <span className="font-medium">Assigned to:</span>
                        <span>{getEmployeeName(task)}</span>
                      </div>

                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <Calendar size={16} className="text-gray-400" />
                        <span className="font-medium">Due:</span>
                        <span>{formatDate(task.due_date)}</span>
                      </div>

                      {task.project_name && (
                        <div className="flex items-center gap-2 text-sm text-gray-600">
                          <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                          </svg>
                          <span className="font-medium">Project:</span>
                          <span>{task.project_name}</span>
                        </div>
                      )}

                      {task.created_at && (
                        <div className="flex items-center gap-2 text-sm text-gray-600">
                          <Clock size={16} className="text-gray-400" />
                          <span className="font-medium">Created:</span>
                          <span>{formatDate(task.created_at)}</span>
                        </div>
                      )}
                    </div>

                    {/* CC Users List */}
                    {task.ccUsers && task.ccUsers.length > 0 && (
                      <div className="pt-2 border-t border-gray-100">
                        <div className="text-xs font-medium text-gray-600 mb-2">
                          Also CC'd on this task:
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {task.ccUsers.map((ccUser, index) => (
                            <span
                              key={index}
                              className="inline-flex items-center px-2 py-1 rounded-full text-xs bg-gray-100 text-gray-700"
                            >
                              {ccUser.first_name || ccUser.username || `User ${ccUser.user_id}`}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Action Button */}
                    <div className="pt-2">
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          onItemClick(task)
                        }}
                        className="w-full sm:w-auto btn btn-primary text-sm"
                      >
                        View Details
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

