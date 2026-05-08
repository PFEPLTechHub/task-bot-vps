import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EyeOff, Calendar as CalendarIcon } from 'lucide-react'
import { CalendarTaskTracker } from './CalendarTaskTracker'
import * as api from '../services/api'
import './Calendar.css'

const PANEL_OVERLAY_PADDING = 24

function formatISO(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function useMonthMatrix(year, month) {
  return useMemo(() => {
    const firstDay = new Date(year, month, 1)
    const start = new Date(firstDay)
    const dayOfWeek = firstDay.getDay()
    const daysToSubtract = dayOfWeek === 0 ? 6 : dayOfWeek - 1
    start.setDate(firstDay.getDate() - daysToSubtract)

    const weeks = []
    const cursor = new Date(start)

    for (let w = 0; w < 6; w++) {
      const days = []
      for (let d = 0; d < 7; d++) {
        days.push({ date: new Date(cursor), inMonth: cursor.getMonth() === month })
        cursor.setDate(cursor.getDate() + 1)
      }
      weeks.push(days)
    }

    return weeks
  }, [year, month])
}

function Panel({ title, subtitle, onClose, children }) {
  return (
    <div className="flex h-full flex-col rounded-[32px] bg-white shadow-[0_18px_60px_rgba(15,23,42,0.16)] ring-1 ring-neutral-100">
      <div className="px-6 pt-4">
        <div className="mx-auto mb-3 h-1.5 w-14 rounded-full bg-neutral-200" />
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-neutral-400">{subtitle}</p>
            <h3 className="text-xl font-semibold text-neutral-900">{title}</h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-full border border-transparent p-1 text-neutral-400 transition hover:border-neutral-200 hover:bg-neutral-50 hover:text-neutral-600"
          >
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-auto px-6 py-5">{children}</div>
    </div>
  )
}

function MiniCalendar({ label, weeks, selectedDate, onPrev, onNext, onSelect, highlightToday = true, condensed = false }) {
  const today = new Date()
  return (
    <div className="flex flex-col">
      <div className={`flex items-center justify-between ${condensed ? 'mb-2' : 'mb-4'}`}>
        <div className="text-sm font-semibold text-neutral-800">{label}</div>
        <div className="flex items-center gap-1">
          <button
            onClick={onPrev}
            className="rounded-full p-1.5 text-neutral-600 transition hover:bg-neutral-100"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <button
            onClick={onNext}
            className="rounded-full p-1.5 text-neutral-600 transition hover:bg-neutral-100"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>
      <div className={`grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-neutral-400 ${condensed ? 'mb-1' : 'mb-2'}`}>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day) => (
          <div key={day} className="py-1">
            {day}
          </div>
        ))}
      </div>
      <div className={`grid grid-cols-7 gap-1 text-[12px] ${condensed ? '' : 'pb-1'}`}>
        {weeks.flat().map(({ date, inMonth }) => {
          const key = formatISO(date)
          const isSelected = formatISO(selectedDate) === key
          const isToday = highlightToday && formatISO(today) === key
          return (
            <button
              key={key}
              onClick={() => onSelect(date)}
              className={`h-8 w-full rounded-full text-[11px] font-medium transition ${
                inMonth ? 'text-neutral-700 hover:bg-neutral-100' : 'text-neutral-300'
              } ${isToday ? 'bg-blue-600 text-white hover:bg-blue-600' : ''} ${
                isSelected && !isToday ? 'bg-neutral-900 text-white hover:bg-neutral-900' : ''
              }`}
            >
              {date.getDate()}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function removeStageEntries(map, taskId) {
  const next = { ...map }
  Object.keys(next).forEach((key) => {
    next[key] = next[key].filter((entry) => entry.taskId !== taskId)
    if (next[key].length === 0) {
      delete next[key]
    }
  })
  return next
}

function addStageEntries(map, task, droppedDate = null) {
  const stages = task.stages || []
  if (!stages.length) return map
  const next = removeStageEntries(map, task.id)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  
  // Use dropped date if provided, otherwise use today
  const defaultDate = droppedDate ? new Date(droppedDate) : today
  defaultDate.setHours(0, 0, 0, 0)
  const defaultDateStr = formatISO(defaultDate)
  
  stages.forEach((stage) => {
    if (!stage.tasks || !Array.isArray(stage.tasks)) return
    
    stage.tasks.forEach((stageTask) => {
      // Check if task is completed - be very explicit about this
      // Only mark as completed if explicitly true or status is 'completed'/'complete'
      const statusLower = String(stageTask.status || '').toLowerCase().trim()
      const isCompleted = 
        stageTask.is_completed === true ||
        stageTask.is_completed === 'true' ||
        stageTask.is_completed === 1 ||
        statusLower === 'completed' || 
        statusLower === 'complete'
      
      // Determine due date - use task's due_date if available, otherwise use dropped date
      let dueDateStr
      let hasNoDate = false
      
      if (!stageTask.due_date || stageTask.due_date === '' || stageTask.due_date === null) {
        // No due date - show on dropped date (or today) in red
        hasNoDate = true
        dueDateStr = defaultDateStr
      } else {
        dueDateStr = String(stageTask.due_date).split('T')[0].split(' ')[0]
        if (!dueDateStr || dueDateStr.length !== 10) {
          // Invalid date format - treat as no date
          hasNoDate = true
          dueDateStr = defaultDateStr
        }
      }
      
      const dueDate = new Date(dueDateStr)
      dueDate.setHours(0, 0, 0, 0)
      
      const isPastDue = dueDate < today
      const isFuture = dueDate > today
      const isToday = dueDate.getTime() === today.getTime()
      
      // Determine status:
      // - Completed tasks → green (complete)
      // - Not completed and past due → red (overdue)
      // - Not completed and future → red (pending) - user wants pending to also be red
      // - Not completed and today → red (overdue)
      // - No due date → red (overdue)
      let status
      if (isCompleted) {
        // Task is completed - show as green
        status = 'complete'
      } else if (hasNoDate) {
        // No due date - show as red (overdue)
        status = 'overdue'
      } else if (isPastDue) {
        // Past due and not completed - show as red (overdue)
        status = 'overdue'
      } else if (isFuture) {
        // Future date and not completed - show as red (pending)
        status = 'pending'
      } else if (isToday) {
        // Today and not completed - show as red (overdue)
        status = 'overdue'
      } else {
        // Default to overdue if we can't determine
        status = 'overdue'
      }
      
      // ALWAYS add the task to the map, regardless of status
      if (!next[dueDateStr]) next[dueDateStr] = []
      const entry = {
        taskId: task.id,
        taskTitle: task.title,
        label: stageTask.description || stage.label || 'Task',
        status: status,
        connectPrev: false,
        connectNext: false,
        assignToName: stageTask.assign_to_name || task.assign_to_name,
        dueDate: dueDateStr,
        stageNumber: stage.id || 0,
        stageTaskId: stageTask.id,
        hasNoDate: hasNoDate // Flag to indicate task has no date
      }
      next[dueDateStr].push(entry)
      console.log('Calendar: Added task entry:', {
        label: entry.label,
        status: entry.status,
        isCompleted: isCompleted,
        dueDate: dueDateStr,
        hasNoDate: hasNoDate,
        taskStatus: stageTask.status,
        is_completed: stageTask.is_completed
      })
    })
  })
  
  return next
}

export default function Calendar({ token, showToast, onBack, currentUserRole, currentUserId }) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth())
  const [slideDirection, setSlideDirection] = useState(null)
  const [isTransitioning, setIsTransitioning] = useState(false)
  const [displayYear, setDisplayYear] = useState(today.getFullYear())
  const [displayMonth, setDisplayMonth] = useState(today.getMonth())
  const [selectedDate, setSelectedDate] = useState(null)
  const [selectedEmployee, setSelectedEmployee] = useState(null)
  const [selectedTask, setSelectedTask] = useState(null)
  const [isMembersPanelOpen, setIsMembersPanelOpen] = useState(true)
  const [panelOrigin, setPanelOrigin] = useState(null)
  const [panelDocked, setPanelDocked] = useState(false)
  const [showTaskTracker, setShowTaskTracker] = useState(false)
  
  const [employees, setEmployees] = useState([])
  const [tasks, setTasks] = useState([])
  const [trackerTasks, setTrackerTasks] = useState([])
  const [trackerTeamMembers, setTrackerTeamMembers] = useState([])
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [stageHighlights, setStageHighlights] = useState({})
  
  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true)
        const authToken = token || sessionStorage.getItem('auth_token') || new URL(window.location.href).searchParams.get('token')
        
        // Fetch employees (users)
        const employeesData = await api.fetchAllUsers(authToken)
        const mappedEmployees = (employeesData.users || employeesData || []).map(emp => ({
          ...emp,
          id: emp.id,
          name: emp.name || `${emp.first_name || ''} ${emp.last_name || ''}`.trim() || emp.username || `Employee ${emp.id}`
        }))
        setEmployees(mappedEmployees)
        
        // Fetch tasks
        const tasksData = await api.fetchTasks(null, authToken, 'unified')
        const mappedTasks = (tasksData.tasks || tasksData || []).map(task => ({
          ...task,
          id: String(task.id),
          emp: task.emp || task.employee_id,
          date: task.date || task.due_date,
          title: task.title || task.description?.substring(0, 50) || 'Task',
          time: task.time || '',
          details: task.details || task.description || '',
          priority: task.priority || 'medium',
          project_id: task.project_id || null,
          assign_to_name: task.assign_to_name || task.employee_name || null,
          employee_name: task.employee_name || task.assign_to_name || null
        }))
        setTasks(mappedTasks)
        
        // Fetch tracker tasks (task managers)
        const trackerTasksData = await api.getTaskManagers(authToken)
        console.log('Calendar: Fetched tracker tasks from API:', trackerTasksData)
        const mappedTrackerTasks = (trackerTasksData || []).map(tm => ({
          id: tm.id,
          title: tm.name,
          description: tm.description,
          status: 'in_progress',
          stages: [],
          task_count: tm.task_count,
          completed_tasks: tm.completed_tasks,
          progress: tm.progress
        }))
        console.log('Calendar: Mapped tracker tasks:', mappedTrackerTasks)
        setTrackerTasks(mappedTrackerTasks)
        
        // Fetch team members for tracker
        const teamData = await api.fetchTeam(authToken, 'unified')
        const teamMembersList = (teamData.team || teamData || []).map(member => ({
          id: member.id,
          name: member.name || `${member.first_name || ''} ${member.last_name || ''}`.trim() || member.username || `User ${member.id}`,
          username: member.username
        }))
        setTrackerTeamMembers(teamMembersList)
        
        // Fetch projects
        const projectsData = await api.fetchProjects(authToken)
        const projectsList = projectsData.projects || projectsData || []
        setProjects(projectsList)
      } catch (error) {
        console.error('Error fetching data:', error)
        showToast?.('error', 'Load Failed', 'Failed to load calendar data. Please check if the backend server is running.')
      } finally {
        setLoading(false)
      }
    }
    
    fetchData()
  }, [token, showToast])

  const weeks = useMonthMatrix(displayYear, displayMonth)
  const miniWeeks = useMonthMatrix(displayYear, displayMonth)

  const currentMonthLabel = new Date(displayYear, displayMonth, 1).toLocaleString('default', {
    month: 'long',
    year: 'numeric'
  })

  const tasksByDate = useMemo(() => {
    const map = {}
    for (const task of tasks) {
      const taskDateRaw = task.date || task.due_date
      if (!taskDateRaw) continue
      
      let dateKey
      if (typeof taskDateRaw === 'string') {
        dateKey = taskDateRaw.split('T')[0].split(' ')[0]
      } else {
        const dateStr = String(taskDateRaw)
        dateKey = dateStr.split('T')[0].split(' ')[0]
      }
      
      if (!dateKey || dateKey.length !== 10) continue
      
      if (!map[dateKey]) {
        map[dateKey] = []
      }
      
      const mappedTask = {
        ...task,
        emp: task.emp || task.employee_id,
        date: dateKey,
        title: task.title || task.description?.substring(0, 50) || 'Task',
        time: task.time || '',
        details: task.details || task.description || ''
      }
      
      map[dateKey].push(mappedTask)
    }
    return map
  }, [tasks])

  const employeesWithTasks = useMemo(() => {
    if (!selectedDate) return []
    const dayKey = formatISO(selectedDate)
    
    const regularTasks = tasksByDate[dayKey] || []
    const trackerStageEntries = stageHighlights[dayKey] || []
    
    const trackerTasksByAssignee = {}
    trackerStageEntries.forEach((entry) => {
      const assigneeName = entry.assignToName || 'Unassigned'
      if (!trackerTasksByAssignee[assigneeName]) {
        trackerTasksByAssignee[assigneeName] = {
          name: assigneeName,
          tasks: []
        }
      }
      const fullTask = trackerTasks.find((t) => t.id === entry.taskId)
      if (fullTask) {
        const assigneeEmp = employees.find((e) => e.name === assigneeName)
        const empId = assigneeEmp ? assigneeEmp.id : 1000
        
        trackerTasksByAssignee[assigneeName].tasks.push({
          id: `tracker-${entry.taskId}-${entry.stageNumber}`,
          title: entry.label,
          emp: empId,
          date: dayKey,
          time: entry.dueDate,
          details: entry.taskTitle,
          description: entry.label,
          status: entry.status === 'complete' ? 'Completed' : 'Pending',
          priority: fullTask.priority || 'Medium'
        })
      }
    })
    
    const regularEmployees = employees.map((emp) => ({
      ...emp,
      tasks: regularTasks.filter((task) => (task.emp === emp.id || task.employee_id === emp.id))
    })).filter((emp) => emp.tasks.length > 0)
    
    const trackerEmployees = Object.values(trackerTasksByAssignee).map((assignee, index) => {
      const existingEmp = employees.find((e) => e.name === assignee.name)
      return {
        id: existingEmp ? existingEmp.id : 1000 + index,
        name: assignee.name,
        tasks: assignee.tasks
      }
    }).filter((emp) => emp.tasks.length > 0)
    
    const allEmployees = [...regularEmployees]
    trackerEmployees.forEach((trackerEmp) => {
      const existing = allEmployees.find((e) => e.name === trackerEmp.name)
      if (existing) {
        existing.tasks = [...existing.tasks, ...trackerEmp.tasks]
      } else {
        allEmployees.push(trackerEmp)
      }
    })
    
    return allEmployees
  }, [selectedDate, tasksByDate, stageHighlights, trackerTasks, employees])

  const showTasks = Boolean(selectedEmployee)
  const showDetails = Boolean(selectedTask)
  const showMembers = isMembersPanelOpen && Boolean(selectedDate)
  const selectedDateLabel = selectedDate ? selectedDate.toDateString() : ''

  const getPanelStyle = (delay = 0) => {
    if (!panelOrigin) {
      return {
        transition: 'transform 0.4s cubic-bezier(0.22, 1, 0.36, 1)',
        transitionDelay: `${delay}s`
      }
    }
    const deltaX = panelOrigin.x - PANEL_OVERLAY_PADDING
    const deltaY = panelOrigin.y - PANEL_OVERLAY_PADDING
    return {
      transform: panelDocked ? 'translate3d(0,0,0) scale(1)' : `translate3d(${deltaX}px, ${deltaY}px, 0) scale(0.92)`,
      transition: 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
      transitionDelay: panelDocked ? `${delay}s` : '0s'
    }
  }

  const handleMonthChange = (direction) => {
    if (isTransitioning) return
    
    const next = new Date(year, month + direction, 1)
    const slideDir = direction > 0 ? 'right' : 'left'
    
    setIsTransitioning(true)
    setSlideDirection(slideDir)
    
    setYear(next.getFullYear())
    setMonth(next.getMonth())
    setDisplayYear(next.getFullYear())
    setDisplayMonth(next.getMonth())
    
    setTimeout(() => {
      setIsTransitioning(false)
      setSlideDirection(null)
    }, 400)
  }

  const layoutRef = useRef(null)
  const taskTrackerRef = useRef(null)
  const calendarGridRef = useRef(null)
  const cellRefs = useRef({})

  const triggerPanelDock = () => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setPanelDocked(true)
      })
    })
  }

  const handleDateSelect = (date, event) => {
    if (layoutRef.current && event) {
      const containerRect = layoutRef.current.getBoundingClientRect()
      const cellRect = event.currentTarget.getBoundingClientRect()
      setPanelOrigin({
        x: cellRect.left - containerRect.left,
        y: cellRect.top - containerRect.top
      })
      setPanelDocked(false)
      triggerPanelDock()
    } else {
      setPanelOrigin(null)
      setPanelDocked(true)
    }

    setSelectedDate(date)
    setSelectedEmployee(null)
    setSelectedTask(null)
    setIsMembersPanelOpen(true)
    setYear(date.getFullYear())
    setMonth(date.getMonth())
  }

  const handleEmployeeClick = (emp) => {
    setSelectedEmployee(emp)
    setSelectedTask(null)
  }

  const handleTaskClick = (task) => {
    setSelectedTask(task)
  }

  const formatTaskPanelTitle = (title, description) => {
    const source = title || description || ''
    if (!source) return 'Task'
    
    let cleaned = source.replace(/\n/g, ' ').replace(/\r/g, ' ')
    cleaned = cleaned.replace(/\[TaskManager:[^\]]*\]/gi, '')
    cleaned = cleaned.replace(/\[TaskManager:[^\]]*/gi, '')
    cleaned = cleaned.replace(/\[[^\]]*\]/g, '')
    cleaned = cleaned.replace(/\[[^\]]*/g, '')
    cleaned = cleaned.replace(/\s+/g, ' ').trim()
    
    return cleaned || 'Task'
  }

  const handleCloseMembers = () => {
    setIsMembersPanelOpen(false)
    setSelectedEmployee(null)
    setSelectedTask(null)
    setSelectedDate(null)
    setPanelDocked(false)
  }

  const handleCloseTasks = () => {
    setSelectedEmployee(null)
    setSelectedTask(null)
  }

  const handleCloseDetails = () => {
    setSelectedTask(null)
  }

  const handleClearTrackerHighlights = () => {
    setStageHighlights({})
  }

  const handleTrackerTaskUpdate = async (updatedTask) => {
    try {
      // Update local state
      setTrackerTasks((prev) => {
        const exists = prev.some((task) => task.id === updatedTask.id)
        return exists
          ? prev.map((task) => (task.id === updatedTask.id ? updatedTask : task))
          : [...prev, updatedTask]
      })
      
      // Update stage highlights if needed
      if (updatedTask.stages && updatedTask.stages.length > 0) {
        setStageHighlights((prev) => {
          const hadEntries = Object.values(prev).some((entries) =>
            entries.some((entry) => entry.taskId === updatedTask.id)
          )
          if (!hadEntries) return prev
          const cleaned = removeStageEntries(prev, updatedTask.id)
          return addStageEntries(cleaned, updatedTask)
        })
      }
    } catch (error) {
      console.error('Error updating tracker task:', error)
      showToast?.('error', 'Update Failed', 'Failed to update task')
    }
  }

  const handleTrackerTaskDelete = async (taskId) => {
    try {
      setTrackerTasks((prev) => prev.filter((task) => task.id !== taskId))
      setStageHighlights((prev) => removeStageEntries(prev, taskId))
      showToast?.('success', 'Deleted', 'Task deleted successfully')
    } catch (error) {
      console.error('Error deleting tracker task:', error)
      showToast?.('error', 'Delete Failed', 'Failed to delete task')
    }
  }

  const handleTaskDrop = async (event, date) => {
    event.preventDefault()
    event.stopPropagation()
    console.log('Calendar: handleTaskDrop called with date:', date)
    
    // Try multiple ways to get the task ID
    let taskId = event.dataTransfer.getData('tracker-task-id')
    if (!taskId) {
      taskId = event.dataTransfer.getData('text/plain')
    }
    if (!taskId) {
      console.log('No task ID found in drop event. Available types:', event.dataTransfer.types)
      return
    }
    
    console.log('Calendar: Dropped task ID:', taskId)
    const baseTask = trackerTasks.find((t) => t.id === Number(taskId))
    if (!baseTask) {
      console.log('Task not found for id:', taskId, 'Available tasks:', trackerTasks.map(t => t.id))
      return
    }
    
    if (!date) {
      console.log('No date provided to handleTaskDrop')
      return
    }
    
    console.log('Calendar: Processing drop for task:', baseTask.title, 'on date:', date)
    
    // Load stages and tasks for the task (same logic as CalendarTaskTracker)
    try {
      const authToken = token || sessionStorage.getItem('auth_token') || new URL(window.location.href).searchParams.get('token')
      
      // Load existing stages from backend (same as TaskManager and CalendarTaskTracker)
      let stagesData = []
      try {
        stagesData = await api.getTaskManagerStages(baseTask.id, authToken)
      } catch (error) {
        console.error('Error loading stages from backend:', error)
        stagesData = []
      }

      // Load tasks (same as TaskManager and CalendarTaskTracker)
      let tasksData = []
      try {
        tasksData = await api.getTaskManagerTasks(baseTask.id, authToken)
      } catch (taskError) {
        console.error('Error loading tasks:', taskError)
        tasksData = []
      }

      // Sort stages by order (same as TaskManager and CalendarTaskTracker)
      const sortedStages = stagesData.sort((a, b) => (a.order || 0) - (b.order || 0))

      // Group tasks by stage using stage_id (same as TaskManager and CalendarTaskTracker)
      const stageTasks = sortedStages.map(stage => {
        // Filter tasks by stage_id (same as TaskManager uses)
        const stageTaskList = tasksData
          .filter(task => task.stage_id === stage.id)
          .map(task => {
            // Clean description (same as TaskManager)
            const cleanDescription = task.description?.replace(/\s*\[TaskManager:\d+\s+Stage:\d+\s+Task\]\s*$/, '').trim() || task.description
            return {
              ...task,
              description: cleanDescription
            }
          })
        
        return {
          ...stage,
          tasks: stageTaskList
        }
      })
      
      const taskWithStages = {
        ...baseTask,
        stages: stageTasks
      }
      
      if (!taskWithStages.stages || taskWithStages.stages.length === 0) {
        return
      }
      
      // For tasks without due dates, set them to the dropped date
      const droppedDateStr = formatISO(date)
      taskWithStages.stages.forEach(stage => {
        if (stage.tasks && Array.isArray(stage.tasks)) {
          stage.tasks.forEach(task => {
            if (!task.due_date) {
              // Set the dropped date as the due date for tasks without dates
              task.due_date = droppedDateStr
            }
          })
        }
      })
      
      setStageHighlights((prev) => {
        // Pass the dropped date so tasks without dates show on the dropped date
        const updated = addStageEntries(prev, taskWithStages, date)
        return updated
      })
      setShowTaskTracker(false)
    } catch (error) {
      console.error('Error loading task stages:', error)
      showToast?.('error', 'Error', 'Failed to load task stages')
    }
  }

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        taskTrackerRef.current &&
        !taskTrackerRef.current.contains(event.target) &&
        showTaskTracker
      ) {
        setShowTaskTracker(false)
      }
    }

    if (showTaskTracker) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => {
        document.removeEventListener('mousedown', handleClickOutside)
      }
    }
  }, [showTaskTracker])

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#f8fafc]">
        <div className="text-center">
          <div className="mb-4 inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-blue-600 border-r-transparent"></div>
          <p className="text-neutral-600">Loading calendar data...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-screen flex-col bg-[#f8fafc] text-neutral-900">
      <header className="flex items-center justify-between border-b border-neutral-200 bg-white px-6 py-3">
        <div className="flex items-center gap-2">
          {onBack && (
            <button
              onClick={onBack}
              className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-100 transition-colors"
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              Back
            </button>
          )}
        </div>
        <div className="flex items-center gap-3">
          <div className="relative" ref={taskTrackerRef}>
            <button 
              onClick={() => setShowTaskTracker((prev) => !prev)}
              className={`flex items-center gap-2 rounded-full border border-neutral-200 px-3 py-1.5 text-sm font-semibold text-neutral-700 shadow-sm transition-all duration-200 hover:bg-neutral-50 hover:scale-105 hover:shadow-md active:scale-95 ${
                showTaskTracker ? 'bg-blue-50 border-blue-300' : ''
              }`}
            >
              Task tracker
              <svg
                className={`h-4 w-4 transition-transform duration-300 ${showTaskTracker ? 'rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {showTaskTracker && (
              <div className="absolute right-0 top-full z-50 mt-3 w-[800px] max-h-[600px] overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-2xl">
                <CalendarTaskTracker
                  onClose={() => setShowTaskTracker(false)}
                  tasks={trackerTasks}
                  teamMembers={trackerTeamMembers}
                  projects={projects}
                  onTaskUpdate={handleTrackerTaskUpdate}
                  onTaskDelete={handleTrackerTaskDelete}
                  token={token}
                  showToast={showToast}
                />
              </div>
            )}
          </div>
          {Object.keys(stageHighlights).length > 0 && (
            <button 
              onClick={handleClearTrackerHighlights}
              className="flex items-center gap-1.5 rounded-full border border-neutral-200 px-3 py-1.5 text-xs font-semibold text-neutral-600 shadow-sm transition-all duration-200 hover:bg-neutral-50 hover:scale-105 hover:shadow-md active:scale-95 hover:text-rose-600 hover:border-rose-300"
              title="Hide tracker highlights"
            >
              <EyeOff size={14} />
              Hide Trackers
            </button>
          )}
        </div>
      </header>

      <div ref={layoutRef} className="relative flex flex-1 overflow-hidden">
        <aside className="flex w-72 flex-col border-r border-neutral-200 bg-white px-5 py-4">
          {!showMembers ? (
            <>
              <MiniCalendar
                label={currentMonthLabel}
                weeks={miniWeeks}
                selectedDate={selectedDate ?? today}
                onPrev={() => handleMonthChange(-1)}
                onNext={() => handleMonthChange(1)}
                onSelect={handleDateSelect}
              />
            </>
          ) : (
            <div className="flex h-full items-center justify-center px-4 text-center text-sm text-neutral-400">
              Panels are pinned over the calendar. Use the header dropdown to change dates.
            </div>
          )}
        </aside>

        <main className="flex flex-1 flex-col">
          <div className="flex flex-1 overflow-hidden">
            <section className="flex flex-1 flex-col bg-white overflow-hidden">
              <div className="sticky top-0 z-10 grid grid-cols-7 bg-white border-b border-gray-200">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
                  <div key={day} className="border-r border-gray-200 last:border-r-0 p-2 text-center text-xs font-medium text-gray-600">
                    {day.toUpperCase()}
                  </div>
                ))}
              </div>
              <div
                className="relative flex-1 overflow-y-auto overflow-x-hidden"
                ref={calendarGridRef}
              >
                <div 
                  key={`${displayYear}-${displayMonth}`}
                  className={`grid h-full grid-cols-7 ${
                    isTransitioning && slideDirection === 'right' 
                      ? 'animate-slideInFromRight' 
                      : isTransitioning && slideDirection === 'left'
                      ? 'animate-slideInFromLeft'
                      : ''
                  }`}
                  style={{
                    willChange: isTransitioning ? 'transform, opacity' : 'auto'
                  }}
                >
                  {weeks.flat().map(({ date, inMonth }) => {
                    const key = formatISO(date)
                    const isToday = key === formatISO(today)
                    const isSelected = selectedDate ? key === formatISO(selectedDate) : false
                    const stageEntries = stageHighlights[key] || []
                    const hasTrackerStages = stageEntries.length > 0
                    const regularTasksForDate = tasksByDate[key] || []
                    const hasRegularTasks = regularTasksForDate.length > 0
                    const dayNumber = date.getDate()
                    
                    let bgColor = inMonth ? 'bg-white' : 'bg-gray-50'
                    let borderColor = 'border-gray-200'
                    
                    const cellDate = new Date(key)
                    cellDate.setHours(0, 0, 0, 0)
                    const todayDate = new Date()
                    todayDate.setHours(0, 0, 0, 0)
                    const isCellFuture = cellDate > todayDate
                    
                    let allCompleted = false
                    if (hasTrackerStages && stageEntries.length > 0) {
                      const hasOverdue = stageEntries.some((entry) => entry.status === 'overdue')
                      const hasPending = stageEntries.some((entry) => entry.status === 'pending')
                      allCompleted = stageEntries.every((entry) => entry.status === 'complete')
                      
                      if (allCompleted) {
                        // All tasks completed - green
                        bgColor = 'bg-emerald-50'
                        borderColor = 'border-emerald-400'
                      } else if (hasOverdue || hasPending) {
                        // Has overdue or pending tasks - red (user wants pending to also be red)
                        bgColor = 'bg-rose-50'
                        borderColor = 'border-rose-400'
                      }
                    }
                    
                    return (
                      <button
                        ref={(el) => {
                          if (el) {
                            cellRefs.current[key] = el
                          } else {
                            delete cellRefs.current[key]
                          }
                        }}
                        key={key}
                        onClick={(event) => handleDateSelect(date, event)}
                        onDragOver={(event) => {
                          event.preventDefault()
                          event.currentTarget.classList.add('bg-blue-50')
                        }}
                        onDragLeave={(event) => {
                          event.currentTarget.classList.remove('bg-blue-50')
                        }}
                        onDrop={(event) => {
                          event.currentTarget.classList.remove('bg-blue-50')
                          handleTaskDrop(event, date)
                        }}
                        className={`group relative border-r border-b ${borderColor} ${hasTrackerStages ? 'border-2' : ''} p-2.5 flex flex-col text-left transition-colors ${
                          bgColor
                        } ${!inMonth ? 'text-gray-400' : ''} ${isSelected ? 'ring-2 ring-blue-400' : ''} hover:bg-opacity-80`}
                      >
                        <div className="mb-1.5 flex items-center justify-between">
                          <span
                            className={`text-sm font-bold ${
                              isToday
                                ? 'bg-blue-600 text-white rounded-full h-7 w-7 flex items-center justify-center'
                                : inMonth
                                ? 'text-gray-900'
                                : 'text-gray-400'
                            }`}
                          >
                            {dayNumber}
                          </span>
                          {hasTrackerStages && (
                            <span
                              className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                                allCompleted
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {allCompleted ? 'On Track' : 'Pending'}
                            </span>
                          )}
                        </div>
                        
                        {hasTrackerStages && stageEntries.length > 0 && (
                          <div className="mt-2 space-y-2">
                            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-gray-200">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${
                                  allCompleted ? 'bg-emerald-500' : 'bg-gray-400'
                                }`}
                                style={{ width: `${Math.round((stageEntries.filter((e) => e.status === 'complete').length / stageEntries.length) * 100)}%` }}
                              />
                            </div>
                            
                            <div className="space-y-1.5">
                              {stageEntries.map((entry, index) => {
                                const isComplete = entry.status === 'complete'
                                const isPending = entry.status === 'pending'
                                const isOverdue = entry.status === 'overdue'
                                const hasNoDate = entry.hasNoDate === true
                                
                                return (
                                  <div
                                    key={`${entry.taskId}-${entry.stageTaskId || index}`}
                                    className={`rounded-lg border p-2 text-left ${
                                      isComplete
                                        ? 'border-emerald-200 bg-emerald-50/50'
                                        : hasNoDate
                                        ? 'border-red-300 bg-red-50/50'
                                        : isPending
                                        ? 'border-rose-200 bg-rose-50/50'
                                        : 'border-rose-200 bg-rose-50/50'
                                    }`}
                                  >
                                    <div className="flex items-start gap-2">
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2">
                                          <p className="text-xs font-semibold text-gray-900 line-clamp-1">
                                            {entry.label}
                                          </p>
                                          <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                                            isComplete
                                              ? 'bg-emerald-100 text-emerald-700'
                                              : hasNoDate
                                              ? 'bg-red-100 text-red-700'
                                              : isPending
                                              ? 'bg-rose-100 text-rose-700'
                                              : 'bg-rose-100 text-rose-700'
                                          }`}>
                                            {isComplete ? 'Completed' : hasNoDate ? 'No Date' : isPending ? 'Pending' : 'Overdue'}
                                          </span>
                                        </div>
                                        <p className="mt-0.5 text-[10px] text-gray-600">
                                          {entry.assignToName || 'Unassigned'}
                                        </p>
                                      </div>
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )}
                        
                        {hasRegularTasks && !hasTrackerStages && (
                          <div className="flex justify-center gap-0.5 mt-0.5">
                            {regularTasksForDate.slice(0, 3).map((task, idx) => (
                              <div
                                key={task.id || idx}
                                className="h-1.5 w-1.5 rounded-full bg-blue-500"
                                title={task.title || task.description}
                              />
                            ))}
                            {regularTasksForDate.length > 3 && (
                              <div className="h-1.5 w-1.5 rounded-full bg-blue-300" title={`+${regularTasksForDate.length - 3} more tasks`} />
                            )}
                          </div>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            </section>
          </div>
        </main>

        {showMembers && (
          <div className="pointer-events-none absolute inset-0 z-30 px-6 pt-6">
            <div className="flex gap-4">
              <div
                className="pointer-events-auto w-80 animate-modalDrop transition-all duration-300"
                style={getPanelStyle(0)}
              >
                <Panel title={selectedDateLabel} subtitle="Members" onClose={handleCloseMembers}>
                  <div className="space-y-3">
                    {employeesWithTasks.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-neutral-200 px-4 py-10 text-center text-sm text-neutral-400">
                        No members with tasks
                      </div>
                    ) : (
                      employeesWithTasks.map((emp) => (
                        <button
                          key={emp.id}
                          onClick={() => handleEmployeeClick(emp)}
                          className="flex w-full items-center gap-3 rounded-2xl border border-neutral-200 bg-neutral-50 px-3 py-3 text-left transition hover:-translate-y-0.5 hover:bg-neutral-100"
                        >
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-100 text-sm font-semibold text-blue-700">
                            {emp.name.charAt(0)}
                          </div>
                          <div className="flex-1">
                            <p className="text-sm font-semibold text-neutral-900">{emp.name}</p>
                          </div>
                          <div className="text-xs font-semibold text-neutral-500">{emp.tasks.length}</div>
                        </button>
                      ))
                    )}
                  </div>
                </Panel>
              </div>

              {showTasks && (
                <div
                  className="pointer-events-auto w-80 animate-modalDrop transition-all duration-300"
                  style={{ ...getPanelStyle(0.05), animationDelay: '0.05s' }}
                >
                  <Panel title={selectedEmployee?.name ?? ''} subtitle="Tasks" onClose={handleCloseTasks}>
                    <div className="space-y-3">
                      {selectedEmployee?.tasks.map((task) => (
                        <button
                          key={task.id}
                          onClick={() => handleTaskClick(task)}
                          className="w-full rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-left transition hover:-translate-y-0.5 hover:bg-neutral-100"
                        >
                          <div className="mb-1 flex items-center justify-between">
                            <p className="text-sm font-semibold text-neutral-900">
                              {formatTaskPanelTitle(task.title, task.description)}
                            </p>
                            <span className="text-xs font-medium text-neutral-500">{task.time}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </Panel>
                </div>
              )}

              {showDetails && (
                <div
                  className="pointer-events-auto w-[420px] animate-modalDrop transition-all duration-300"
                  style={{ ...getPanelStyle(0.1), animationDelay: '0.1s' }}
                >
                  <Panel title="View Task" subtitle="Details" onClose={handleCloseDetails}>
                    <div className="flex flex-col gap-4">
                      <div>
                        <p className="text-xs font-semibold text-neutral-500">Description</p>
                        <div className="mt-1 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-800">
                          {selectedTask?.description}
                        </div>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-neutral-500">Assign to</p>
                        <div className="mt-1 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-800">
                          {selectedEmployee?.name}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <p className="text-xs font-semibold text-neutral-500">Due Date</p>
                          <div className="mt-1 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-800">
                            {(() => {
                              const dueDate = selectedTask?.due_date || selectedTask?.date;
                              if (!dueDate) return '—';
                              try {
                                const date = new Date(dueDate);
                                if (isNaN(date.getTime())) return '—';
                                return date.toLocaleDateString('en-US', {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric'
                                });
                              } catch {
                                return '—';
                              }
                            })()}
                          </div>
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-neutral-500">Priority</p>
                          <div className="mt-1 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-800">
                            {selectedTask?.priority}
                          </div>
                        </div>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-neutral-500">Project</p>
                        <div className="mt-1 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-800">
                          {(() => {
                            if (!selectedTask?.project_id) return '—'
                            const project = projects.find(p => p.id === selectedTask.project_id)
                            return project ? project.name : '—'
                          })()}
                        </div>
                      </div>
                    </div>
                  </Panel>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

