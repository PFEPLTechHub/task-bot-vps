import React, { useState } from 'react'
import { DndContext, closestCenter, rectIntersection, KeyboardSensor, PointerSensor, useSensor, useSensors, DragOverlay, useDroppable } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { getPriorityStyle, PRIORITY_STYLE_MAP } from '../utils/taskDisplay'

// Droppable Priority Card Component
function DroppablePriorityCard({ card, children, isOver, overId }) {
  const { setNodeRef, isOver: isDroppableOver } = useDroppable({
    id: card.key,
  })

  const isCardOver = isOver || isDroppableOver || overId === card.key

  return (
    <div
      ref={setNodeRef}
      className={`card min-h-[300px] transition-all duration-200 ${isCardOver ? 'ring-2 ring-blue-400 bg-blue-50 scale-105' : ''}`}
      data-priority={card.key}
      id={card.key}
    >
      {children}
    </div>
  )
}

// Sortable Task Item Component for Priority View
function SortableTaskItem({ task, index, onItemClick, showTaskNumbers, showPriorityColors, showImageTags, readOnly = false }) {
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

  // Safely render task description - ensure it's a string
  const renderDescription = () => {
    const description = task.description
    if (typeof description === 'string') return description
    if (typeof description === 'number') return String(description)
    return 'No description'
  }

  // Safely render employee name - ensure it's a string
  const renderEmployeeName = () => {
    const name = task.employee_name
    if (typeof name === 'string' && name) return name
    return null
  }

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
          <div className={`flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold ${indicatorClasses}`}>
            {index + 1}
          </div>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-gray-900 text-sm leading-relaxed whitespace-pre-wrap break-words">{renderDescription()}</p>
          {renderEmployeeName() && (
            <p className="text-xs text-gray-500 mt-1">Assigned to: {renderEmployeeName()}</p>
          )}
          {showImageTags && hasImage && (
            <span className="inline-block mt-2 text-xs text-gray-600">📷 Image attached</span>
          )}
        </div>
      </div>
    </div>
  )
}

export function PriorityView({ tasks, onItemClick, onDropAssign, team, showTaskNumbers = true, showPriorityColors = false, showImageTags = true, onReorderTasks, readOnly = false, selectedEmployee, setSelectedEmployee }) {
  console.log('PriorityView - tasks:', tasks)
  console.log('PriorityView - team:', team)
  
  const [activeId, setActiveId] = useState(null)
  const [overId, setOverId] = useState(null)
  
  // Validate tasks is an array
  const validTasks = Array.isArray(tasks) ? tasks : []
  
  // Debug: Log if we receive invalid tasks
  if (!Array.isArray(tasks)) {
    console.error('PriorityView received non-array tasks:', tasks)
  }
  
  // Debug: Check for any task with invalid structure
  if (Array.isArray(tasks)) {
    const invalidTasks = tasks.filter(t => !t || typeof t !== 'object' || typeof t.id === 'undefined')
    if (invalidTasks.length > 0) {
      console.error('PriorityView found invalid task objects:', invalidTasks)
    }
  }
  
  // Filter by selected employee (tasks are already filtered by status in parent)
  const employeeFilteredTasks = selectedEmployee === 'all' 
    ? validTasks 
    : validTasks.filter(task => {
        // Extra safety: ensure task is an object with an id
        if (!task || typeof task !== 'object') return false
        return task.employee_id === parseInt(selectedEmployee)
      })
  
  // Normalize priority to lowercase helper function
  const normalizePriority = (priority) => {
    if (!priority || priority === '') return 'none'
    if (typeof priority === 'string') {
      return priority.toLowerCase()
    }
    return 'none'
  }
  
  // Group tasks by priority (handle both lowercase and capitalized formats)
  // Extra validation: ensure each task is a valid object before filtering
  const validFilteredTasks = employeeFilteredTasks.filter(task => {
    return task && typeof task === 'object' && typeof task.id !== 'undefined'
  })
  
  const tasksByPriority = {
    none: validFilteredTasks.filter(task => !task.priority || task.priority === ''),
    low: validFilteredTasks.filter(task => {
      const normalized = normalizePriority(task.priority)
      return normalized === 'low'
    }),
    medium: validFilteredTasks.filter(task => {
      const normalized = normalizePriority(task.priority)
      return normalized === 'medium'
    }),
    high: validFilteredTasks.filter(task => {
      const normalized = normalizePriority(task.priority)
      return normalized === 'high'
    })
  }
  

  // Drag and drop sensors
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 1,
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

  // Handle drag over
  const handleDragOver = (event) => {
    setOverId(event.over?.id || null)
  }

  // Handle drag end for priority assignment
  const handleDragEnd = (event) => {
    if (readOnly) {
      setActiveId(null)
      setOverId(null)
      return
    }
    
    const { active, over } = event
    setActiveId(null)
    setOverId(null)

    if (!over || active.id === over.id) return

    // Use validTasks instead of tasks to ensure we're working with validated data
    const activeTask = validTasks.find(t => t && t.id === active.id)
    if (!activeTask) return

    // Get the priority of the active task and normalize it
    const activeTaskPriority = (activeTask.priority || 'none').toLowerCase()
    
    // Check if we're dropping on a task within the same priority level
    const overTask = validTasks.find(t => t && t.id === over.id)
    let isReordering = false
    let priorityCard = activeTaskPriority
    
    if (overTask) {
      const overTaskPriority = (overTask.priority || 'none').toLowerCase()
      // If both tasks have the same priority, it's reordering
      if (activeTaskPriority === overTaskPriority) {
        isReordering = true
        priorityCard = activeTaskPriority
      } else {
        // Different priority - this is a priority change
        priorityCard = overTaskPriority
      }
    } else {
      // Dropping on a priority card directly
      const overIdStr = over.id ? String(over.id).toLowerCase() : ''
      priorityCard = overIdStr
      if (['none', 'low', 'medium', 'high'].includes(priorityCard)) {
        if (activeTaskPriority === priorityCard) {
          isReordering = true
        }
      }
    }
    
    // Additional check: if we're dropping on a task within the same priority level, it's reordering
    if (!isReordering && overTask) {
      const overTaskPriority = (overTask.priority || 'none').toLowerCase()
      if (activeTaskPriority === overTaskPriority) {
        isReordering = true
        priorityCard = activeTaskPriority
      }
    }
    
    
    if (['none', 'low', 'medium', 'high'].includes(priorityCard)) {
      if (isReordering) {
        // This is reordering within the same priority level
        const priorityTasks = tasksByPriority[priorityCard] || []
        const activeIndex = priorityTasks.findIndex(t => t.id === active.id)
        const overIndex = priorityTasks.findIndex(t => t.id === over.id)
        
        if (activeIndex !== -1 && overIndex !== -1 && activeIndex !== overIndex) {
          // Update the tasks state with the new order immediately
          if (onReorderTasks) {
            onReorderTasks(active.id, over.id, priorityCard)
          }
        }
      } else {
        // This is changing priority level
        if (onDropAssign) {
          onDropAssign(active.id, priorityCard)
        }
      }
    }
  }

  const priorityCards = [
    { key: 'none', label: 'None', color: 'gray', tasks: Array.isArray(tasksByPriority.none) ? tasksByPriority.none : [] },
    { key: 'low', label: 'Low', color: 'green', tasks: Array.isArray(tasksByPriority.low) ? tasksByPriority.low : [] },
    { key: 'medium', label: 'Medium', color: 'yellow', tasks: Array.isArray(tasksByPriority.medium) ? tasksByPriority.medium : [] },
    { key: 'high', label: 'High', color: 'red', tasks: Array.isArray(tasksByPriority.high) ? tasksByPriority.high : [] }
  ]

  // Check if there are no tasks at all (AFTER all hooks have been called)
  if (employeeFilteredTasks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-8">
        <svg className="w-24 h-24 text-gray-300 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
        <h3 className="text-xl font-semibold text-gray-700 mb-2">No Tasks Found</h3>
        <p className="text-gray-500 text-center max-w-md">
          There are no tasks matching your current filters. Try changing the status filter or employee selection.
        </p>
      </div>
    )
  }

  return (
    <div className="px-6 pb-6 pt-3">
      <DndContext
        sensors={sensors}
        collisionDetection={rectIntersection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-4 gap-6">
          {priorityCards.map(card => (
            <DroppablePriorityCard
              key={card.key}
              card={card}
              isOver={overId === card.key}
              overId={overId}
            >
              <div className={`px-4 py-3 border-b border-gray-200 rounded-t-xl ${
                card.color === 'gray' ? 'bg-gray-50' :
                card.color === 'green' ? 'bg-green-50' :
                card.color === 'yellow' ? 'bg-yellow-50' :
                'bg-red-50'
              }`}>
                <h3 className={`font-semibold ${
                  card.color === 'gray' ? 'text-gray-900' :
                  card.color === 'green' ? 'text-green-900' :
                  card.color === 'yellow' ? 'text-yellow-900' :
                  'text-red-900'
                }`}>
                  {String(card.label)} Priority
                </h3>
                <span className={`text-sm ${
                  card.color === 'gray' ? 'text-gray-600' :
                  card.color === 'green' ? 'text-green-600' :
                  card.color === 'yellow' ? 'text-yellow-600' :
                  'text-red-600'
                }`}>
                  ({Array.isArray(card.tasks) ? card.tasks.length : 0} tasks)
                </span>
              </div>
              
              <div className="p-4 space-y-3 min-h-[200px] max-h-[600px] scroll-area scroll-area--paper-thin relative">
                {/* Drop zone indicator */}
                {(overId === card.key) && (
                  <div className="absolute inset-0 border-2 border-dashed border-blue-400 bg-blue-50 bg-opacity-50 rounded-lg z-20 flex items-center justify-center">
                    <div className="text-blue-600 font-semibold text-lg">
                      Drop here to set {String(card.label)} priority
                    </div>
                  </div>
                )}
                {Array.isArray(card.tasks) && card.tasks.length > 0 ? (
                  <SortableContext
                    items={card.tasks.filter(t => t && t.id).map(t => t.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    {card.tasks.filter(task => task && typeof task === 'object' && task.id).map((task, index) => (
                      <SortableTaskItem
                        key={task.id}
                        task={task}
                        index={index}
                        onItemClick={onItemClick}
                        showTaskNumbers={showTaskNumbers}
                      showPriorityColors={showPriorityColors}
                      showImageTags={showImageTags}
                        readOnly={readOnly}
                      />
                    ))}
                  </SortableContext>
                ) : (
                  <div className="text-center py-8 text-gray-500">
                    <svg className="mx-auto h-8 w-8 text-gray-300 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                    </svg>
                    <p className="text-sm">No tasks</p>
                  </div>
                )}
              </div>
            </DroppablePriorityCard>
          ))}
        </div>
        
        <DragOverlay>
          {activeId ? (
            <div className="p-3 bg-blue-50 rounded-lg border-2 border-blue-300 shadow-lg">
              <div className="flex items-start gap-3">
                {showTaskNumbers && (
                  <div className="flex-shrink-0 w-6 h-6 bg-blue-200 text-blue-800 rounded-full flex items-center justify-center text-xs font-semibold">
                    {(() => {
                      const task = validTasks.find(t => t && t.id === activeId)
                      if (!task) return '?'
                      const normalizedPriority = normalizePriority(task.priority)
                      const priorityTasks = tasksByPriority[normalizedPriority] || []
                      const index = priorityTasks.findIndex(t => t && t.id === activeId)
                      return index !== -1 ? index + 1 : '?'
                    })()}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-gray-900 text-sm leading-relaxed break-words">
                    {(() => {
                      const task = validTasks.find(t => t && t.id === activeId)
                      const description = task?.description
                      // Ensure description is a string, not an object
                      if (typeof description === 'string') return description
                      if (typeof description === 'number') return String(description)
                      return 'Task'
                    })()}
                  </p>
                  {(() => {
                    const task = validTasks.find(t => t && t.id === activeId)
                    const employeeName = task?.employee_name
                    // Ensure employee_name is a string, not an object
                    if (typeof employeeName === 'string' && employeeName) {
                      return (
                        <p className="text-xs text-gray-500 mt-1">
                          Assigned to: {employeeName}
                        </p>
                      )
                    }
                    return null
                  })()}
                </div>
              </div>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  )
}
