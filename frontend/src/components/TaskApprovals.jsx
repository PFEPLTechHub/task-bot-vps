import React, { useState, useEffect, useMemo } from 'react'
import { CheckCircle, XCircle, User, RefreshCw, Clock, X } from 'lucide-react'
import { TaskModal } from './TaskModal'
import { fetchApprovalTasks } from '../services/api'

export function TaskApprovals({ token, showToast, team, projects, currentUserRole }) {
  const [allPendingTasks, setAllPendingTasks] = useState([])
  const [pendingTasks, setPendingTasks] = useState([])
  const [approvedTasks, setApprovedTasks] = useState([])
  const [furtherInspectionTasks, setFurtherInspectionTasks] = useState([])
  const [showFurtherInspection, setShowFurtherInspection] = useState(false)
  const [showApproved, setShowApproved] = useState(false)
  const [loadingPending, setLoadingPending] = useState(true)
  const [loadingApproved, setLoadingApproved] = useState(false)
  const [selectedTask, setSelectedTask] = useState(null)
  const [showTaskModal, setShowTaskModal] = useState(false)
  const [processingTask, setProcessingTask] = useState(null)
  const [completionImageModal, setCompletionImageModal] = useState(null)
  const [employeeFilter, setEmployeeFilter] = useState('')

  // visible count for the "Show more" feature (starts with 10)
  const [visibleCount, setVisibleCount] = useState(10)

  const getEmployeeDisplayName = (task) => {
    if (!task) return 'Unknown Employee'
    const trimmedName = task.employee_name?.trim()
    if (trimmedName && trimmedName.toLowerCase() !== 'no person' && trimmedName.toLowerCase() !== 'no_person') {
      return trimmedName
    }
    const trimmedUsername = task.employee_username?.trim()
    if (trimmedUsername) return trimmedUsername
    if (task.employee_id) return `Employee ${task.employee_id}`
    return 'Unknown Employee'
  }

  const employeeOptions = useMemo(() => {
    // include both pending and approved names so filter dropdown works across views
    const source = [...allPendingTasks, ...approvedTasks]
    if (!source.length) return []
    const uniqueNames = new Set()
    source.forEach(task => {
      uniqueNames.add(getEmployeeDisplayName(task))
    })
    return Array.from(uniqueNames).sort((a, b) => a.localeCompare(b))
  }, [allPendingTasks, approvedTasks])

  const fetchPendingTasks = async () => {
    try {
      setLoadingPending(true)
      const data = await fetchApprovalTasks(token, { status: 'pending_approval', excludeNoPerson: true })
      const filteredTasks = (data.tasks || []).filter(task =>
        task.status === 'pending_approval' &&
        task.employee_id !== 0 &&
        task.employee_name !== 'no_person' &&
        task.employee_name !== 'No Person' &&
        task.can_current_user_approve
      )
      const storedIds = JSON.parse(localStorage.getItem('furtherInspectionTaskIds') || '[]')
      const pending = filteredTasks.filter(task => !storedIds.includes(task.id))
      const flagged = filteredTasks.filter(task => storedIds.includes(task.id))
      setAllPendingTasks(pending)
      setFurtherInspectionTasks(flagged)
    } catch (error) {
      console.error('Error fetching pending tasks:', error)
      showToast('error', 'Error', 'Failed to fetch pending tasks')
    } finally {
      setLoadingPending(false)
    }
  }

  // fetch previously approved tasks; when silent=true do not show toast on failure
  // returns true on success, false on failure
  const fetchPreviouslyApprovedTasks = async (silent = true) => {
    try {
      setLoadingApproved(true)

      const response = await fetch(`/api/users/completed-tasks?token=${token}`)
      // defensive JSON parse
      let data = {}
      try {
        data = await response.json()
      } catch (err) {
        // If parse fails, treat as empty result and fallback to local storage
        console.warn('Failed to parse completed-tasks response, falling back to local storage', err)
        if (!silent) {
          // only show a friendly message (not the raw route error)
          showToast('error', 'Error', 'Could not load completed tasks from server; showing saved results if available')
        }
        const fromStorage = JSON.parse(localStorage.getItem('previouslyApprovedTasks') || '[]')
        setApprovedTasks(Array.isArray(fromStorage) ? fromStorage : [])
        return false
      }

      // If route missing (404) treat as "no server route" and fallback silently
      if (!response.ok) {
        if (response.status === 404) {
          console.warn('Completed-tasks route returned 404 — falling back to local storage')
          const fromStorage = JSON.parse(localStorage.getItem('previouslyApprovedTasks') || '[]')
          setApprovedTasks(Array.isArray(fromStorage) ? fromStorage : [])
          // do not show the "Route not found" toast to avoid noisy errors
          return false
        }
        // other non-OK: show toast when requested
        if (!silent) {
          showToast('error', 'Error', data.error || 'Failed to fetch previously approved tasks')
        }
        return false
      }

      // robustly handle possible response shapes
      const raw = data.tasks || data.completedTasks || data.completed || data.items || []
      const approved = (Array.isArray(raw) ? raw : []).filter(task =>
        task.employee_id !== 0 &&
        task.employee_name !== 'no_person' &&
        task.employee_name !== 'No Person'
      )

      console.log('Previously approved tasks (fetched):', approved)
      setApprovedTasks(approved)
      // persist approved tasks so they remain visible after exiting
      try {
        localStorage.setItem('previouslyApprovedTasks', JSON.stringify(approved))
      } catch (err) {
        console.warn('Failed to persist previously approved tasks to localStorage', err)
      }
      return true
    } catch (error) {
      // network / unexpected error — fallback to local storage when possible
      console.error('Error fetching previously approved tasks:', error)
      if (!silent) {
        showToast('error', 'Error', 'Failed to fetch previously approved tasks')
      }
      const fromStorage = JSON.parse(localStorage.getItem('previouslyApprovedTasks') || '[]')
      setApprovedTasks(Array.isArray(fromStorage) ? fromStorage : [])
      return false
    } finally {
      setLoadingApproved(false)
    }
  }

  useEffect(() => {
    if (showApproved) {
      // when viewing previously approved tasks, use the approvedTasks array
      if (!employeeFilter) setPendingTasks(approvedTasks)
      else setPendingTasks(approvedTasks.filter(task => getEmployeeDisplayName(task) === employeeFilter))
    } else if (!showFurtherInspection) {
      if (!employeeFilter) setPendingTasks(allPendingTasks)
      else setPendingTasks(allPendingTasks.filter(task => getEmployeeDisplayName(task) === employeeFilter))
    } else {
      if (!employeeFilter) setPendingTasks(furtherInspectionTasks)
      else setPendingTasks(furtherInspectionTasks.filter(task => getEmployeeDisplayName(task) === employeeFilter))
    }

    // reset visible count whenever the pendingTasks list changes
    setVisibleCount(10)
  }, [allPendingTasks, furtherInspectionTasks, approvedTasks, employeeFilter, showFurtherInspection, showApproved])

  useEffect(() => {
    if (employeeFilter && !employeeOptions.includes(employeeFilter)) {
      setEmployeeFilter('')
    }
  }, [employeeFilter, employeeOptions])

  useEffect(() => {
    // initial load: pending tasks (spinner) + previously approved tasks (silent)
    fetchPendingTasks()

    // load persisted approved tasks first so UI shows them even if server route is missing
    try {
      const fromStorage = JSON.parse(localStorage.getItem('previouslyApprovedTasks') || '[]')
      if (Array.isArray(fromStorage) && fromStorage.length > 0) {
        setApprovedTasks(fromStorage)
      }
    } catch (err) {
      console.warn('Failed to read previously approved tasks from localStorage', err)
    }

    // silent fetch to refresh approved tasks from server if available
    fetchPreviouslyApprovedTasks(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  useEffect(() => {
    // when user explicitly opens Previously approved, do a visible fetch and show errors if any (except route-not-found)
    if (showApproved) {
      fetchPreviouslyApprovedTasks(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showApproved, token])

  const handleApprove = async (taskId) => {
    setProcessingTask(taskId)
    try {
      const response = await fetch(`/api/tasks/${taskId}/approve-completion?token=${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      })
      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to approve task')
      }

      showToast('success', 'Approved', 'Task completion has been approved')

      // find the original task locally
      const approvedLocal = allPendingTasks.find(t => t.id === taskId)

      // remove from pending lists
      setAllPendingTasks(prev => prev.filter(task => task.id !== taskId))
      setFurtherInspectionTasks(prev => {
        const newList = prev.filter(task => task.id !== taskId)
        localStorage.setItem('furtherInspectionTaskIds', JSON.stringify(newList.map(task => task.id)))
        return newList
      })

      // add to local approved list immediately so "Previously approved" shows it without waiting for server
      if (approvedLocal) {
        const newApproved = { ...approvedLocal, status: 'approved' }
        setApprovedTasks(prev => {
          const updated = [newApproved, ...prev]
          try {
            localStorage.setItem('previouslyApprovedTasks', JSON.stringify(updated))
          } catch (err) {
            console.warn('Failed to persist newly approved task to localStorage', err)
          }
          return updated
        })
        if (showApproved) {
          setPendingTasks(prev => [newApproved, ...prev])
        }
      }

      // background sync of approved list but silent — swallow any errors here to avoid showing toast during approve flow
      try {
        await fetchPreviouslyApprovedTasks(true)
      } catch (err) {
        console.error('Background sync for approved tasks failed (ignored):', err)
      }
    } catch (error) {
      console.error('Error approving task:', error)
      showToast('error', 'Error', error.message || 'Failed to approve task')
    } finally {
      setProcessingTask(null)
    }
  }

  const handleReject = async (taskId) => {
    const reason = prompt('Please provide a reason for rejection:')
    if (!reason || !reason.trim()) {
      showToast('error', 'Error', 'Rejection reason is required')
      return
    }
    setProcessingTask(taskId)
    try {
      const response = await fetch(`/api/tasks/${taskId}/reject-completion?token=${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rejection_reason: reason.trim() })
      })
      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to reject task')
      }
      showToast('success', 'Rejected', 'Task completion has been rejected')
      setAllPendingTasks(prev => prev.filter(task => task.id !== taskId))
      setFurtherInspectionTasks(prev => {
        const newList = prev.filter(task => task.id !== taskId)
        localStorage.setItem('furtherInspectionTaskIds', JSON.stringify(newList.map(task => task.id)))
        return newList
      })
    } catch (error) {
      console.error('Error rejecting task:', error)
      showToast('error', 'Error', error.message || 'Failed to reject task')
    } finally {
      setProcessingTask(null)
    }
  }

  const handleFurtherInspection = (task) => {
    setFurtherInspectionTasks(prev => {
      const newList = [...prev, task]
      localStorage.setItem('furtherInspectionTaskIds', JSON.stringify(newList.map(t => t.id)))
      return newList
    })
    setAllPendingTasks(prev => prev.filter(t => t.id !== task.id))
  }

  const handleViewTask = (task) => {
    setSelectedTask(task)
    setShowTaskModal(true)
  }

  const handleViewCompletionImage = (task) => {
    if (task.completion_image_path) setCompletionImageModal(task)
  }

  // show spinner only when pending approvals are loading
  if (loadingPending) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex items-center gap-3">
          <RefreshCw size={20} className="animate-spin text-blue-600" />
          <span className="text-gray-600">Loading pending approvals...</span>
        </div>
      </div>
    )
  }

  // pagination / show-more logic
  const canShowMore = visibleCount < pendingTasks.length
  const canShowLess = visibleCount > 10
  const visibleTasks = pendingTasks.slice(0, visibleCount)

  const handleShowMore = () => setVisibleCount(prev => Math.min(prev + 10, pendingTasks.length))
  const handleShowLess = () => setVisibleCount(10)

  // derive task-filter select value
  const taskFilterValue = showApproved ? 'previously_approved' : (showFurtherInspection ? 'further_inspection' : '')

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Task Approvals</h1>
          <p className="text-gray-600 mt-1">Review and approve/reject task completion submissions</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => { fetchPendingTasks(); fetchPreviouslyApprovedTasks(true); }}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors"
          >
            <RefreshCw size={16} />
            Refresh
          </button>

          {/* Show more / show less button (top-right) */}
          <div className="flex items-center gap-2">
            {canShowLess && (
              <button
                onClick={handleShowLess}
                className="px-3 py-2 text-sm font-medium bg-gray-100 border border-gray-200 rounded-md hover:bg-gray-200 transition-colors"
              >
                Show less
              </button>
            )}

            <button
              onClick={handleShowMore}
              disabled={!canShowMore}
              className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${canShowMore ? 'bg-indigo-600 text-white hover:bg-indigo-700' : 'bg-gray-100 text-gray-400 cursor-not-allowed'}`}
            >
              Show more
              {canShowMore && <span className="ml-2 text-xs font-medium">(+10)</span>}
            </button>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-yellow-100 rounded-lg">
              <Clock size={20} className="text-yellow-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-yellow-800">Pending Review</p>
              <p className="text-2xl font-bold text-yellow-900">{allPendingTasks.length}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Filters */}
      {(allPendingTasks.length > 0 || furtherInspectionTasks.length > 0 || approvedTasks.length > 0) && (
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <label htmlFor="employee-filter" className="text-sm font-medium text-gray-700">Filter by person</label>
            <select
              id="employee-filter"
              value={employeeFilter}
              onChange={(event) => setEmployeeFilter(event.target.value)}
              className="w-64 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">All people</option>
              {employeeOptions.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
          </div>

          <div className="flex items-center gap-3">
            <label htmlFor="task-filter" className="text-sm font-medium text-gray-700">Filter</label>
            <select
              id="task-filter"
              value={taskFilterValue}
              onChange={(event) => {
                const v = event.target.value
                setShowFurtherInspection(v === 'further_inspection')
                setShowApproved(v === 'previously_approved')
              }}
              className="w-48 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">All tasks</option>
              <option value="further_inspection">Further Inspection</option>
              <option value="previously_approved">Previously approved</option>
            </select>
          </div>

          {employeeFilter && (
            <button type="button" onClick={() => setEmployeeFilter('')} className="self-start text-sm font-medium text-blue-600 hover:text-blue-700">
              Clear filter
            </button>
          )}
        </div>
      )}

      {/* Tasks Table */}
      {pendingTasks.length === 0 ? (
        showFurtherInspection ? (
          furtherInspectionTasks.length === 0 ? (
            <div className="text-center py-12">
              <CheckCircle size={48} className="text-yellow-500 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">No tasks for further inspection</h3>
              <p className="text-gray-500">All flagged tasks have been processed or none have been flagged yet.</p>
            </div>
          ) : (
            <div className="text-center py-12">
              <User size={48} className="text-blue-500 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">No matches found</h3>
              <p className="text-gray-500">No tasks in further inspection for the selected person.</p>
            </div>
          )
        ) : showApproved ? (
          approvedTasks.length === 0 ? (
            <div className="text-center py-12">
              <CheckCircle size={48} className="text-green-500 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">No previously approved tasks</h3>
              <p className="text-gray-500">No tasks have been previously approved yet.</p>
            </div>
          ) : (
            <div className="text-center py-12">
              <User size={48} className="text-blue-500 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">No matches found</h3>
              <p className="text-gray-500">No previously approved tasks for the selected person.</p>
            </div>
          )
        ) : allPendingTasks.length === 0 ? (
          <div className="text-center py-12">
            <CheckCircle size={48} className="text-green-500 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">All caught up!</h3>
            <p className="text-gray-500">No pending task approvals at the moment.</p>
          </div>
        ) : (
          <div className="text-center py-12">
            <User size={48} className="text-blue-500 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No matches found</h3>
            <p className="text-gray-500">No pending approvals for the selected person.</p>
          </div>
        )
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          {/* scrollable container with sticky header */}
          <div className="max-h-[420px] overflow-y-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50 sticky top-0">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Person Name</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Description</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Response</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Image</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {visibleTasks.map((task) => (
                  <tr key={task.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <div className="flex-shrink-0 h-8 w-8">
                          <div className="h-8 w-8 rounded-full bg-blue-100 flex items-center justify-center">
                            <User size={16} className="text-blue-600" />
                          </div>
                        </div>
                        <div className="ml-3">
                          <div className="text-sm font-medium text-gray-900">{getEmployeeDisplayName(task)}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-sm text-gray-900 max-w-lg">
                        <button
                          onClick={() => handleViewTask(task)}
                          className="text-left hover:text-blue-600 transition-colors line-clamp-3"
                        >
                          <span className="whitespace-pre-wrap">{task.description}</span>
                        </button>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-sm text-gray-900 max-w-lg line-clamp-3">
                        {task.completion_reply || 'No response'}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {task.completion_image_path ? (
                        <div className="flex space-x-1">
                          <img
                            src={task.completion_image_thumbnail_path || task.completion_image_path}
                            alt="Completion image"
                            className="h-8 w-8 rounded object-cover cursor-pointer hover:opacity-75"
                            onClick={() => handleViewCompletionImage(task)}
                          />
                        </div>
                      ) : (
                        <span className="text-gray-400 text-sm">No image</span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                      <div className="flex items-center gap-2">
                        {/* if viewing previously approved list, show static Approved badge, otherwise show action buttons */}
                        {showApproved ? (
                          <span className="inline-flex items-center gap-1 px-3 py-1.5 text-sm font-medium text-green-800 bg-green-100 rounded-md">
                            Approved
                          </span>
                        ) : (
                          <>
                            <button
                              onClick={() => handleApprove(task.id)}
                              disabled={processingTask === task.id}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-green-600 rounded-md hover:bg-green-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              <CheckCircle size={14} /> Approve
                            </button>
                            <button
                              onClick={() => handleReject(task.id)}
                              disabled={processingTask === task.id}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-red-600 rounded-md hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              <XCircle size={14} /> Reject
                            </button>
                            {!showFurtherInspection && (
                              <button
                                onClick={() => handleFurtherInspection(task)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-yellow-600 rounded-md hover:bg-yellow-700 transition-colors"
                              >
                                <Clock size={14} /> Further Inspection
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* footer with visible count and quick controls */}
          <div className="px-4 py-3 border-t border-gray-100 flex items-center justify-between">
            <div className="text-sm text-gray-600">Showing {Math.min(visibleCount, pendingTasks.length)} of {pendingTasks.length} {showApproved ? 'previously approved' : 'pending'} approvals</div>
            <div className="flex items-center gap-2">
              {canShowMore && (
                <button onClick={handleShowMore} className="px-3 py-2 text-sm font-medium bg-indigo-600 text-white rounded-md hover:bg-indigo-700 transition-colors">Show 10 more</button>
              )}
              {canShowLess && (
                <button onClick={handleShowLess} className="px-3 py-2 text-sm font-medium bg-gray-100 rounded-md hover:bg-gray-200 transition-colors">Collapse</button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Completion Image Lightbox Modal */}
      {completionImageModal && (
        <div className="fixed inset-0 bg-black bg-opacity-90 flex items-center justify-center z-[60] p-4" onClick={() => setCompletionImageModal(null)}>
          <div className="relative max-w-7xl max-h-[90vh]">
            <button className="absolute top-4 right-4 p-2 bg-white rounded-full hover:bg-gray-100 transition-colors z-10" onClick={() => setCompletionImageModal(null)}>
              <X size={24} />
            </button>
            <img src={completionImageModal.completion_image_path} alt="Completion image full size" className="max-w-full max-h-[90vh] object-contain rounded-lg" onClick={(e) => e.stopPropagation()} />
          </div>
        </div>
      )}

      {/* Task Modal */}
      {showTaskModal && selectedTask && (
        <TaskModal
          task={selectedTask}
          onClose={() => {
            setShowTaskModal(false)
            setSelectedTask(null)
          }}
          onSave={(updatedTask) => {
            setAllPendingTasks(prev => prev.map(task => (task.id === updatedTask.id ? updatedTask : task)))
            setShowTaskModal(false)
            setSelectedTask(null)
          }}
          onDelete={() => {
            setAllPendingTasks(prev => prev.filter(task => task.id !== selectedTask.id))
            setShowTaskModal(false)
            setSelectedTask(null)
          }}
          readOnly={false}
          team={team}
          projects={projects}
          currentUserRole={currentUserRole}
          token={token}
          showToast={showToast}
          hideStatusButton={true}
        />
      )}
    </div>
  )
}
