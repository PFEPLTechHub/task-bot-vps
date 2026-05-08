import React, { useState, useRef, useEffect } from 'react'
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragOverlay, useDroppable } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { FolderKanban } from 'lucide-react'
import { getPriorityStyle, PRIORITY_STYLE_MAP } from '../utils/taskDisplay'
import { TeamMemberAvatar } from './TeamMemberAvatar'
import { highlightSearchTerm } from '../utils/searchHighlight'

// Helper function to check if task has TaskManager tag
// Since descriptions are cleaned in App.jsx, we check for hasTaskTrackerTag flag, stage_number, or the tag in description
function hasTaskTrackerTag(task) {
  if (!task) return false
  // First check for the flag set in App.jsx (most reliable)
  if (task.hasTaskTrackerTag === true) {
    return true
  }
  // Check if stage_number exists (it's only set for TaskManager tasks)
  // Note: stage_number can be 0, so we check for null/undefined specifically
  if (task.stage_number !== null && task.stage_number !== undefined && task.stage_number !== 0) {
    return true
  }
  // Fallback: check description for tag (in case tag wasn't cleaned or stage_number extraction failed)
  if (task.description) {
    return /\[TaskManager:\d+\s+Stage:\d+\s+Task\]/.test(task.description)
  }
  return false
}

// Helper function to extract stage number from task
// Uses stage_number property if available (set before description cleaning), 
// otherwise tries to extract from description
function extractStageNumber(task) {
  if (!task) return null
  
  // First check if stage_number was already extracted and stored
  if (task.stage_number !== null && task.stage_number !== undefined) {
    return task.stage_number
  }
  
  // Fallback: try to extract from description (in case tag wasn't cleaned)
  if (!task.description) return null
  
  const match = task.description.match(/\[TaskManager:(\d+)\s+Stage:(\d+)\s+Task\]/)
  if (!match) return null
  
  const taskManagerId = parseInt(match[1], 10)
  const stageId = parseInt(match[2], 10)
  
  try {
    const key = `task_manager_${taskManagerId}_stages`
    const stored = localStorage.getItem(key)
    if (!stored) return null
    
    const stages = JSON.parse(stored)
    if (!Array.isArray(stages) || stages.length === 0) return null
    
    const stage = stages.find(s => s.id === stageId)
    if (!stage) return null
    
    const sortedStages = [...stages].sort((a, b) => (a.order || 0) - (b.order || 0))
    const stageIndex = sortedStages.findIndex(s => s.id === stageId)
    
    return stageIndex >= 0 ? stageIndex + 1 : null
  } catch (error) {
    console.error('Error extracting stage number:', error)
    return null
  }
}

// Helper function to get status tag styling - subtle design
function getStatusTagStyle(status) {
  // Very subtle - just background, no border needed
  return 'bg-gray-100'
}

// Helper function to get status label
function getStatusLabel(status) {
  const labels = {
    overdue: 'Overdue',
    in_progress: 'In Progress',
    pending: 'Pending',
    completed: 'Completed'
  }
  return labels[status] || status
}

// Sortable Task Item Component
function SortableTaskItem({ task, index, onItemClick, showTaskNumbers, showPriorityColors, showImageTags, showStageTags = true, readOnly = false, showGlobalAssignmentTag = false, searchQuery = '', showStatusTag = false }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id, disabled: readOnly })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  const { style: priorityStyle } = getPriorityStyle(task.priority)
  const defaultStyle = PRIORITY_STYLE_MAP.none

  const interactionClass = readOnly ? 'cursor-default' : 'cursor-pointer'
  const baseClasses = 'p-3 rounded-lg border transition-all duration-200'
  const colorClasses = showPriorityColors ? priorityStyle.card : defaultStyle.card
  const hoverClasses = readOnly
    ? 'hover:bg-gray-100'
    : showPriorityColors
      ? priorityStyle.hover
      : defaultStyle.hover

  const indicatorClasses = showPriorityColors ? priorityStyle.indicator : defaultStyle.indicator
  const hasImage = Boolean(task.image_path || task.image_thumbnail_path)

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`${baseClasses} ${colorClasses} ${hoverClasses} ${interactionClass}`}
      onClick={() => onItemClick(task)}
      {...(readOnly ? {} : attributes)}
      {...(readOnly ? {} : listeners)}
    >
      <div className="flex items-start gap-3">
        {showTaskNumbers && (
          <div className="flex-shrink-0">
            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold ${indicatorClasses}`}>
              {index + 1}
            </div>
          </div>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-gray-900 text-sm leading-relaxed whitespace-pre-wrap break-words">
            {searchQuery && searchQuery.trim().length >= 2 
              ? highlightSearchTerm(task.description || '', searchQuery)
              : task.description
            }
          </p>
          {showGlobalAssignmentTag && (
            <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200">
              <span className="text-xs font-medium text-blue-700">🌐 Global Assignment</span>
            </div>
          )}
          {showStageTags && hasTaskTrackerTag(task) && (
            <div className="mt-1.5 text-xs text-gray-500 flex items-center gap-1">
              <FolderKanban size={12} className="text-orange-600" />
              <span className="font-medium text-orange-600">task tracker</span>
            </div>
          )}
          {showImageTags && hasImage && (
            <span className="inline-block mt-2 text-xs text-gray-600">📷 Image attached</span>
          )}
          {showStatusTag && task.status && (
            <div className="mt-1.5 inline-flex items-center">
              <span className={`px-1.5 py-0.5 rounded text-xs font-normal text-gray-500 ${getStatusTagStyle(task.status)}`}>
                {getStatusLabel(task.status)}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function EmployeeView({ tasks, onItemClick, onDropAssign, team, showTaskNumbers = true, showPriorityColors = false, showImageTags = true, showUserAvatars = true, showStageTags = true, onReorderTasks, readOnly = false, currentUserId = null, showNonTeamMemberTag = true, memberFilter = true, globalFilter = true, searchQuery = '', status = 'all' }) {
  
  const [activeId, setActiveId] = useState(null)
  const [showMoreCompleted, setShowMoreCompleted] = useState({}) // Track which employees have expanded completed tasks
  
  // Reset expanded state when status changes
  useEffect(() => {
    setShowMoreCompleted({})
  }, [status])
  
  // Identify team member IDs (from initial team list - these are actual team members)
  const teamMemberIds = new Set(team.map(m => m.id))
  
  // Group tasks by employee_id
  const idToTasks = {}
  tasks.forEach(t => {
    const empId = t.employee_id
    if (!idToTasks[empId]) {
      idToTasks[empId] = []
    }
    idToTasks[empId].push(t)
  })

  // Create a map of employees who actually have tasks
  const allEmployees = {}
  
  // Only add employees/managers who have tasks assigned to them
  Object.keys(idToTasks).forEach(empId => {
    const empIdInt = parseInt(empId)
    // Try to find the employee in the team list first
    const teamMember = team.find(m => m.id === empIdInt)
    
    // Check if this is a non-team member
    // A non-team member is someone who:
    // - Has ONLY external tasks (all tasks have is_external_assignee === 1), AND
    // - Has no team tasks (is_external_assignee === 0)
    // This works even if they're in the team list (unified scope includes non-team members)
    const employeeTasks = idToTasks[empId]
    // Handle both number (0/1) and boolean (true/false) formats
    const hasExternalTasks = employeeTasks.some(t => t.is_external_assignee === 1 || t.is_external_assignee === true)
    const hasTeamTasks = employeeTasks.some(t => t.is_external_assignee === 0 || t.is_external_assignee === false)
    // Non-team member: has external tasks but NO team tasks (all their tasks are external)
    const isNonTeamMember = hasExternalTasks && !hasTeamTasks
    
    
    if (teamMember) {
      // Found in team list - use team data, but preserve isNonTeamMember flag
      allEmployees[empId] = {
        id: teamMember.id,
        name: teamMember.name,
        role: teamMember.role,
        profile_image: teamMember.profile_image || null,
        tasks: employeeTasks,
        isNonTeamMember: isNonTeamMember // Use calculated value, not false
      }
    } else {
      // Not in team list - use task data (fallback)
      const firstTask = employeeTasks[0]
      const name = firstTask.employee_name || firstTask.employee_username || `Employee ${empId}`
      allEmployees[empId] = {
        id: empIdInt,
        name: name,
        role: firstTask.employee_role || 3, // Default to employee role
        profile_image: firstTask.employee_profile_image || null,
        tasks: employeeTasks,
        isNonTeamMember: isNonTeamMember
      }
    }
  })

  // Sort employees: team manager first, then "No Person", then team members, then non-team members (including non-team managers)
  const sortedEmployees = Object.values(allEmployees).sort((a, b) => {
    // Get current user role to identify manager
    const isManagerA = a.role === 1 || a.role === 'manager' || a.role === 0 || a.role === 'admin'
    const isManagerB = b.role === 1 || b.role === 'manager' || b.role === 0 || b.role === 'admin'
    
    const isNoPersonA = a.name === 'No Person' || a.name === 'No'
    const isNoPersonB = b.name === 'No Person' || b.name === 'No'
    
    const isNonTeamA = a.isNonTeamMember === true
    const isNonTeamB = b.isNonTeamMember === true
    
    // Team manager = manager who is NOT a non-team member
    const isTeamManagerA = isManagerA && !isNonTeamA
    const isTeamManagerB = isManagerB && !isNonTeamB
    
    // 1. Team Manager always comes first (non-team member managers are treated as non-team members)
    if (isTeamManagerA && !isTeamManagerB) return -1
    if (isTeamManagerB && !isTeamManagerA) return 1
    
    // If both are team managers, sort alphabetically
    if (isTeamManagerA && isTeamManagerB) {
      return a.name.localeCompare(b.name)
    }
    
    // 2. "No Person" comes second (after team managers)
    if (isNoPersonA && !isNoPersonB) return -1
    if (isNoPersonB && !isNoPersonA) return 1
    
    // 3. Team members come before non-team members (non-team member managers are included here)
    if (!isNonTeamA && isNonTeamB) return -1  // Team member comes before non-team member
    if (isNonTeamA && !isNonTeamB) return 1   // Non-team member comes after team member
    
    // 4. Within same category (team members or non-team members), sort alphabetically
    return a.name.localeCompare(b.name)
  })

  // Drag and drop sensors with reduced activation distance for better responsiveness
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 1, // Reduced from 3 to 1 for better responsiveness
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  // Handle drag start
  const handleDragStart = (event) => {
    setActiveId(event.active.id)
  }

  // Handle drag end for both reordering and assignment
  const handleDragEnd = (event) => {
    if (readOnly) {
      setActiveId(null)
      return
    }
    
    const { active, over } = event
    setActiveId(null)

    if (!over || active.id === over.id) return

    const activeTask = tasks.find(t => t.id === active.id)
    if (!activeTask) return

    // Check if we're dropping on another task or on an employee column
    const overTask = tasks.find(t => t.id === over.id)
    
    if (overTask) {
      // Dropping on another task
      if (activeTask.employee_id === overTask.employee_id) {
        // Same employee - reorder
        const employeeId = activeTask.employee_id
        const employeeTasks = idToTasks[employeeId] || []
        
        const oldIndex = employeeTasks.findIndex(t => t.id === active.id)
        const newIndex = employeeTasks.findIndex(t => t.id === over.id)

        if (oldIndex !== -1 && newIndex !== -1) {
          const reorderedTasks = arrayMove(employeeTasks, oldIndex, newIndex)
          
          if (onReorderTasks) {
            onReorderTasks(employeeId, reorderedTasks.map(t => t.id))
          }
        }
      } else {
        // Different employee - assign to the over task's employee
        if (onDropAssign) {
          onDropAssign(active.id, overTask.employee_id)
        }
      }
    } else {
      // Dropping on employee column (empty space)
      const targetEmployeeId = parseInt(over.id, 10)
      if (!isNaN(targetEmployeeId) && targetEmployeeId !== activeTask.employee_id) {
        if (onDropAssign) {
          onDropAssign(active.id, targetEmployeeId)
        }
      }
    }
  }

  // Check if there are no tasks at all
  if (tasks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-8">
        <svg className="w-24 h-24 text-gray-300 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
        <h3 className="text-xl font-semibold text-gray-700 mb-2">No Tasks Found</h3>
        <p className="text-gray-500 text-center max-w-md">
          There are no tasks matching your current filters. Try changing the status filter or check back later.
        </p>
      </div>
    )
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-4 gap-6 px-6 pb-6 pt-3">
        {sortedEmployees
          .filter(employee => {
            // Filter cards based on memberFilter and globalFilter
            // If nothing is checked (both false), show all cards
            if (!memberFilter && !globalFilter) {
              return true
            }
            
            // Check if employee has global tasks (for showing team member cards when Global is ON)
            const hasGlobalTasks = employee.tasks.some(t => t.is_external_assignee === 1 || t.is_external_assignee === true)
            
            // Show card if:
            // - Member filter is ON and employee is a team member (not non-team), OR
            // - Global filter is ON and employee is a non-team member, OR
            // - Global filter is ON and employee is a team member WITH global tasks
            return (memberFilter && !employee.isNonTeamMember) || 
                   (globalFilter && employee.isNonTeamMember) ||
                   (globalFilter && !employee.isNonTeamMember && hasGlobalTasks)
          })
          .map(employee => {
            // Filter tasks within the card based on filters
            let displayTasks = employee.tasks
            
            // If Global filter is ON and Member is OFF, and this is a team member card, only show global tasks
            if (globalFilter && !memberFilter && !employee.isNonTeamMember) {
              displayTasks = employee.tasks.filter(t => t.is_external_assignee === 1 || t.is_external_assignee === true)
            }
            // IMPORTANT: When Global is OFF, do NOT filter tasks within team member cards
            // This allows managers to see that their members have external tasks
            // Only filter when Member is ON and Global is OFF for team members (show only member tasks)
            else if (memberFilter && !globalFilter && !employee.isNonTeamMember) {
              // When Member is ON and Global is OFF, show all tasks (don't filter out global tasks)
              // This way managers can see external tasks assigned to their members
              displayTasks = employee.tasks
            }
            // If both filters are ON or both OFF, show all tasks
            // For non-team members, always show all their tasks (they only have global tasks anyway)
            
            // Apply status filtering and ordering
            let allOrderedTasks = []
            let totalCompletedCount = 0
            
            if (status !== 'all') {
              displayTasks = displayTasks.filter(t => t.status === status)
              allOrderedTasks = displayTasks
            } else {
              // When status is "all", order tasks: Overdue -> In Progress -> Pending -> Completed
              const overdue = displayTasks.filter(t => t.status === 'overdue')
              const inProgress = displayTasks.filter(t => t.status === 'in_progress')
              const pending = displayTasks.filter(t => t.status === 'pending')
              const completed = displayTasks.filter(t => t.status === 'completed')
              
              // Sort completed tasks by completion date (most recent first)
              const sortedCompleted = [...completed].sort((a, b) => {
                const dateA = a.completed_at ? new Date(a.completed_at) : new Date(0)
                const dateB = b.completed_at ? new Date(b.completed_at) : new Date(0)
                return dateB - dateA
              })
              
              totalCompletedCount = sortedCompleted.length
              
              // Store full ordered list for expansion
              allOrderedTasks = [...overdue, ...inProgress, ...pending, ...sortedCompleted]
              
              // Initially show only first 10 completed (or all if less than 10)
              const completedToShow = sortedCompleted.slice(0, 10)
              displayTasks = [...overdue, ...inProgress, ...pending, ...completedToShow]
            }
            
            return { 
              ...employee, 
              tasks: displayTasks, 
              allOrderedTasks: allOrderedTasks,
              totalCompletedCount: totalCompletedCount
            }
          })
          .filter(employee => employee.tasks.length > 0) // Only show cards that have tasks after filtering
          .map(employee => (
          <div
            key={employee.id}
            className="card"
            data-employee-id={employee.id}
            id={employee.id} // Add ID for drop detection (kept as-is)
          >
            <div className="bg-gray-50 px-4 py-3 border-b border-gray-200 rounded-t-xl">
              <div className="flex items-center gap-3">
                {showUserAvatars && <TeamMemberAvatar employee={employee} />}
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-gray-900">{employee.name}</h3>
                    {showNonTeamMemberTag && employee.isNonTeamMember && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-purple-50 text-purple-700 border border-purple-200">
                        Non Team Member
                      </span>
                    )}
                  </div>
                  <span className="text-sm text-gray-600">({employee.tasks.length} tasks)</span>
                </div>
              </div>
            </div>
            
           <EmployeeDropZone employeeId={employee.id}>
              {/* Removed inner overflow-y-auto & max-height to avoid double scrollbar */}
              <div className="p-4 space-y-3">
                {employee.tasks.length > 0 ? (
                  <>
                    {(() => {
                      // When status is "all", handle completed tasks expansion
                      let tasksToShow = employee.tasks
                      const isExpanded = showMoreCompleted[employee.id] || false
                      const hasMoreCompleted = status === 'all' && employee.totalCompletedCount > 10 && !isExpanded
                      
                      if (status === 'all' && isExpanded && employee.allOrderedTasks) {
                        // Show all tasks when expanded
                        tasksToShow = employee.allOrderedTasks
                      }
                      
                      return (
                        <SortableContext items={tasksToShow.map(t => t.id)} strategy={verticalListSortingStrategy}>
                          {tasksToShow.map((t, index) => {
                            // Show "Global Assignment" tag if:
                            // 1. Task is assigned TO current user AND is external, OR
                            // 2. Task is in a non-team member card (all tasks in non-team member cards are external by definition)
                            // Handle both number (0/1) and boolean (true/false) formats
                            const isExternal = t.is_external_assignee === 1 || t.is_external_assignee === true
                            
                            // Show tag if:
                            // - Task is external AND assigned to current user, OR
                            // - Employee is a non-team member (all their tasks are external assignments)
                            const showGlobalTag = 
                              (currentUserId && parseInt(t.employee_id) === parseInt(currentUserId) && isExternal) ||
                              (employee.isNonTeamMember === true)
                            
                            return (
                              <SortableTaskItem
                                key={t.id}
                                task={t}
                                index={index}
                                onItemClick={onItemClick}
                                showTaskNumbers={showTaskNumbers}
                                showPriorityColors={showPriorityColors}
                                showImageTags={showImageTags}
                                showStageTags={showStageTags}
                                readOnly={readOnly}
                                showGlobalAssignmentTag={showGlobalTag}
                                searchQuery={searchQuery}
                                showStatusTag={status === 'all'}
                              />
                            )
                          })}
                          {hasMoreCompleted && (
                            <button
                              onClick={() => setShowMoreCompleted(prev => ({ ...prev, [employee.id]: true }))}
                              className="w-full mt-2 px-3 py-2 text-sm font-medium text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg border border-blue-200 transition-colors"
                            >
                              Show More ({employee.totalCompletedCount - 10} more completed)
                            </button>
                          )}
                          {status === 'all' && isExpanded && employee.totalCompletedCount > 10 && (
                            <button
                              onClick={() => setShowMoreCompleted(prev => ({ ...prev, [employee.id]: false }))}
                              className="w-full mt-2 px-3 py-2 text-sm font-medium text-gray-600 hover:text-gray-700 hover:bg-gray-50 rounded-lg border border-gray-200 transition-colors"
                            >
                              Show Less
                            </button>
                          )}
                        </SortableContext>
                      )
                    })()}
                  </>
                ) : (
                  <div className="text-center py-8 text-gray-500">
                    <svg className="mx-auto h-8 w-8 text-gray-300 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                    </svg>
                    <p className="text-sm">No tasks assigned</p>
                  </div>
                )}
              </div>
            </EmployeeDropZone>
          </div>
        ))}
      </div>
      
      <DragOverlay>
        {activeId ? (
          <div className="p-3 bg-blue-50 rounded-lg border-2 border-blue-300 shadow-lg">
            <div className="flex items-start gap-3">
              {showTaskNumbers && (
                <div className="flex-shrink-0">
                  <div className="w-6 h-6 bg-blue-200 text-blue-800 rounded-full flex items-center justify-center text-xs font-semibold">
                    {(() => {
                      const task = tasks.find(t => t.id === activeId)
                      if (!task) return '?'
                      const employeeTasks = idToTasks[task.employee_id] || []
                      const index = employeeTasks.findIndex(t => t.id === activeId)
                      return index + 1
                    })()}
                  </div>
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className="text-gray-900 text-sm leading-relaxed flex-1 break-words">
                  {tasks.find(t => t.id === activeId)?.description || 'Task'}
                </p>
                {showStageTags && (() => {
                  const task = tasks.find(t => t.id === activeId)
                  const stageNumber = task ? extractStageNumber(task) : null
                  return stageNumber ? (
                    <div className="mt-1.5 text-xs text-gray-500">
                      <span className="text-gray-600">task :</span> <span className="font-medium text-orange-600">stage {stageNumber}</span>
                    </div>
                  ) : null
                })()}
              </div>
            </div>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}

// Dedicated droppable area for each employee column so drops work even when empty
function EmployeeDropZone({ employeeId, children }) {
  const { setNodeRef, isOver } = useDroppable({ id: employeeId })
  const scrollRef = useRef(null)

  // Toggle top/bottom shadow classes on scroll for the scroll-shadow helper
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return

    const updateShadows = () => {
      el.classList.toggle('has-top', el.scrollTop > 5)
      el.classList.toggle('has-bottom', el.scrollHeight - el.scrollTop - el.clientHeight > 5)
    }

    // Initial check
    updateShadows()

    el.addEventListener('scroll', updateShadows, { passive: true })
    // Also update on resize in case layout changes
    window.addEventListener('resize', updateShadows)

    return () => {
      el.removeEventListener('scroll', updateShadows)
      window.removeEventListener('resize', updateShadows)
    }
  }, [])

  return (
    <div
      ref={setNodeRef}
      className={`rounded-b-xl ${isOver ? 'ring-2 ring-blue-300 ring-offset-2 ring-offset-transparent' : ''}`}
      style={{ minHeight: 80 }}
    >
      {/* Scrollable area for tasks: use the Tailwind helpers (.scroll-area, .scroll-region-md, .scroll-shadow) */}
      <div
        ref={scrollRef}
        className="scroll-area scroll-area--paper-thin scroll-region-md scroll-shadow"
        style={{ padding: 0 }}
      >
        {children}
      </div>
    </div>
  )
}
