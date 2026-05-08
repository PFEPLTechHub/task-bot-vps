import React from 'react'

export function TaskTracker({ task, team = [] }) {
  if (!task) return null

  // Helper to format date
  const formatDate = (dateString) => {
    if (!dateString) return 'N/A'
    const date = new Date(dateString)
    return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short' })
  }

  // Helper to get creator name (short version)
  const getCreatorName = () => {
    if (task.creator_first_name) {
      return task.creator_first_name
    }
    if (task.assigned_by_first_name) {
      return task.assigned_by_first_name
    }
    
    // Try to find from team
    const creator = team.find(t => t.id === task.assigned_by)
    if (creator) {
      const fullName = creator.name || creator.username || ''
      return fullName.split(' ')[0] || 'Unknown'
    }
    
    return 'Unknown'
  }

  // Determine which stages are active
  const status = task.status || 'pending'
  
  // Stage completion logic - tasks that reached later stages should show all previous stages
  const stages = {
    created: true, // Always true
    progress: ['in_progress', 'overdue', 'pending_approval', 'completed', 'rejected'].includes(status),
    submitForApproval: ['pending_approval', 'completed', 'rejected'].includes(status),
    approved: status === 'completed',
    rejected: status === 'rejected' // Track rejected state
  }

  // Check if task was/is overdue
  // A task is considered overdue if:
  // 1. Current status is 'overdue', OR
  // 2. Due date has passed and task is not completed yet, OR
  // 3. Task is completed/submitted but was completed after the due date
  const wasOverdue = () => {
    if (status === 'overdue') return true
    
    if (!task.due_date) return false
    
    const dueDate = new Date(task.due_date)
    const now = new Date()
    
    // If task is completed, check if it was completed after due date
    if (status === 'completed' || status === 'pending_approval') {
      const completedDate = task.completed_at ? new Date(task.completed_at) : now
      return completedDate > dueDate
    }
    
    // For in_progress tasks, check if due date has passed
    return now > dueDate
  }

  // Status indicators
  const showOverdueIndicator = wasOverdue()
  const showRejectedIndicator = status === 'rejected'
  const showCompletedIndicator = status === 'completed'

  return (
    <div className="flex items-center gap-4 px-4 py-3 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-lg border border-blue-200 min-h-[60px]">
      {/* Timeline Container - Compact Horizontal */}
      <div className="flex items-center gap-3 flex-1 min-w-0">
        {/* Stage 1: Created */}
        <div className="flex items-center gap-1 group relative flex-shrink-0">
          <div className={`w-3 h-3 rounded-full ${
            stages.created ? 'bg-blue-600' : 'bg-gray-300'
          }`}></div>
          {/* Hover tooltip - positioned below to avoid modal clipping */}
          <div className="absolute top-full mt-2 left-1/2 transform -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-[60]">
            <div className="bg-gray-900 text-white text-xs rounded px-2 py-1.5 whitespace-nowrap shadow-lg">
              <div className="font-semibold">{formatDate(task.created_at)}</div>
              <div className="text-gray-300">By: {getCreatorName()}</div>
            </div>
          </div>
        </div>

        {/* Line to Progress */}
        <div className={`w-10 h-0.5 flex-shrink-0 ${stages.progress ? 'bg-blue-600' : 'bg-gray-300'}`}></div>

        {/* Stage 2: Progress */}
        <div className="flex items-center gap-1 group relative flex-shrink-0">
          <div className={`w-3 h-3 rounded-full ${
            stages.progress ? 'bg-blue-600' : 'bg-gray-300'
          }`}></div>
          <div className="absolute top-full mt-2 left-1/2 transform -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-[60]">
            <div className="bg-gray-900 text-white text-xs rounded px-2 py-1 whitespace-nowrap shadow-lg">
              {showOverdueIndicator ? 'Was Overdue' : 'In Progress'}
            </div>
          </div>
        </div>

        {/* Line to Submit - with state indicator */}
        <div className="flex items-center gap-1 relative flex-shrink-0 min-w-[60px]">
          <div className={`w-10 h-0.5 ${stages.submitForApproval ? 'bg-blue-600' : 'bg-gray-300'}`}></div>
          {stages.progress && stages.submitForApproval && (
            <span className="absolute -top-5 left-1/2 transform -translate-x-1/2 text-[10px] font-semibold whitespace-nowrap z-10">
              {showOverdueIndicator ? (
                <span className="text-orange-600 bg-white px-1 rounded">🟠 Overdue</span>
              ) : status === 'pending' ? (
                <span className="text-gray-600 bg-white px-1 rounded">⏸️ Pending</span>
              ) : (
                <span className="text-blue-600 bg-white px-1 rounded">▶️ In Progress</span>
              )}
            </span>
          )}
        </div>

        {/* Stage 3: Submit for Approval */}
        <div className="flex items-center gap-1 group relative flex-shrink-0">
          <div className={`w-3 h-3 rounded-full ${
            stages.submitForApproval ? 'bg-blue-600' : 'bg-gray-300'
          }`}></div>
          <div className="absolute top-full mt-2 left-1/2 transform -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-[60]">
            <div className="bg-gray-900 text-white text-xs rounded px-2 py-1 whitespace-nowrap shadow-lg">
              Submit for Approval
            </div>
          </div>
        </div>

        {/* Line to Approved/Rejected - with rejection indicator */}
        <div className="flex items-center gap-1 relative flex-shrink-0 min-w-[60px]">
          <div className={`w-10 h-0.5 ${
            stages.approved ? 'bg-green-600' : 
            stages.rejected ? 'bg-red-600' : 
            'bg-gray-300'
          }`}></div>
          {stages.rejected && (
            <span className="absolute -top-5 left-1/2 transform -translate-x-1/2 text-[10px] text-red-600 font-semibold whitespace-nowrap z-10 bg-white px-1 rounded">
              🔴 Rejected
            </span>
          )}
          {stages.approved && (
            <span className="absolute -top-5 left-1/2 transform -translate-x-1/2 text-[10px] text-green-600 font-semibold whitespace-nowrap z-10 bg-white px-1 rounded">
              ✅ Complete
            </span>
          )}
        </div>

        {/* Stage 4: Approved/Rejected */}
        <div className="flex items-center gap-1.5 group relative flex-shrink-0">
          <div className={`w-3 h-3 rounded-full ${
            stages.approved ? 'bg-green-600' : 
            stages.rejected ? 'bg-red-600' : 
            'bg-gray-300'
          }`}></div>
          {showCompletedIndicator && (
            <div className="w-4 h-4 bg-green-600 rounded flex items-center justify-center">
              <span className="text-white text-[10px] font-bold">✓</span>
            </div>
          )}
          {showRejectedIndicator && (
            <div className="w-4 h-4 bg-red-600 rounded flex items-center justify-center">
              <span className="text-white text-[10px] font-bold">✗</span>
            </div>
          )}
          <div className="absolute top-full mt-2 left-1/2 transform -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-[60]">
            <div className="bg-gray-900 text-white text-xs rounded px-2 py-1 whitespace-nowrap shadow-lg">
              {showRejectedIndicator ? 'Rejected' : stages.approved ? 'Approved' : 'Pending'}
            </div>
          </div>
        </div>
      </div>

      {/* Current Status Badge */}
      <span className={`text-xs font-semibold px-2.5 py-1 rounded whitespace-nowrap flex-shrink-0 ${
        status === 'completed' ? 'bg-green-100 text-green-800' :
        status === 'pending_approval' ? 'bg-yellow-100 text-yellow-800' :
        status === 'rejected' ? 'bg-red-100 text-red-800' :
        status === 'overdue' ? 'bg-orange-100 text-orange-800' :
        status === 'in_progress' ? 'bg-blue-100 text-blue-800' :
        'bg-gray-100 text-gray-800'
      }`}>
        {status === 'pending_approval' ? 'Pending Approval' :
         status === 'in_progress' ? 'In Progress' :
         status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    </div>
  )
}

