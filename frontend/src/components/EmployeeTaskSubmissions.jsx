import React, { useState, useEffect } from 'react'
import { Clock, User, RefreshCw, X } from 'lucide-react'
import { TaskModal } from './TaskModal'
import { fetchEmployeeSubmissions } from '../services/api'

export function EmployeeTaskSubmissions({ token, showToast, team, projects, currentUserRole }) {
  const [submittedTasks, setSubmittedTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedTask, setSelectedTask] = useState(null)
  const [showTaskModal, setShowTaskModal] = useState(false)
  const [completionImageModal, setCompletionImageModal] = useState(null) // { task, index, images }

  // Fetch submitted tasks
  const fetchSubmittedTasks = async () => {
    try {
      setLoading(true)
      const data = await fetchEmployeeSubmissions(token, { status: 'pending_approval' })
      setSubmittedTasks(data.tasks || [])
    } catch (error) {
      console.error('Error fetching submitted tasks:', error)
      if (error.message === 'UNAUTHORIZED') {
        showToast('error', 'Error', 'Your session has expired. Please log in again.')
      } else if (error.message === 'FORBIDDEN') {
        showToast('error', 'Error', 'This feature is only available for employees')
      } else {
        showToast('error', 'Error', 'Failed to fetch submitted tasks')
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchSubmittedTasks()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const handleViewTask = (task) => {
    setSelectedTask(task)
    setShowTaskModal(true)
  }

  const handleViewCompletionImage = (task, imageIndex = 0) => {
    // Support both new format (completion_images array) and old format (completion_image_path)
    const completionImages = task.completion_images && task.completion_images.length > 0
      ? task.completion_images
      : (task.completion_image_path ? [{ image_path: task.completion_image_path, thumbnail_path: task.completion_image_thumbnail_path }] : [])
    
    if (completionImages.length > 0) {
      setCompletionImageModal({ task, index: imageIndex, images: completionImages })
    }
  }

  const getStatusBadge = (status) => {
    switch (status) {
      case 'pending_approval':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">Pending Approval</span>
      case 'completed':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">Approved</span>
      case 'rejected':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">Rejected</span>
      default:
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800">{status}</span>
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex items-center gap-3">
          <RefreshCw size={20} className="animate-spin text-blue-600" />
          <span className="text-gray-600">Loading submitted tasks...</span>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">My Task Submissions</h1>
          <p className="text-gray-600 mt-1">
            View tasks you have submitted for approval
          </p>
        </div>
        <button
          onClick={fetchSubmittedTasks}
          className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors"
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-yellow-100 rounded-lg">
              <Clock size={20} className="text-yellow-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-yellow-800">Awaiting Review</p>
              <p className="text-2xl font-bold text-yellow-900">{submittedTasks.length}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Tasks Table */}
      {submittedTasks.length === 0 ? (
        <div className="text-center py-12">
          <Clock size={48} className="text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-900 mb-2">No pending submissions</h3>
          <p className="text-gray-500">You don't have any tasks waiting for approval at the moment.</p>
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Task Description
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Assigned By
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Your Response
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Image
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {submittedTasks.map((task) => (
                  <tr key={task.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4">
                      <div className="text-sm text-gray-900 max-w-xs">
                        <button
                          onClick={() => handleViewTask(task)}
                          className="text-left hover:text-blue-600 transition-colors line-clamp-2"
                        >
                          <span className="whitespace-pre-wrap">{task.description?.replace(/\s*\[TaskManager:\d+\s+Stage:\d+\s+Task\]\s*$/g, '').trim() || task.description}</span>
                        </button>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <div className="flex-shrink-0 h-8 w-8">
                          <div className="h-8 w-8 rounded-full bg-blue-100 flex items-center justify-center">
                            <User size={16} className="text-blue-600" />
                          </div>
                        </div>
                        <div className="ml-3">
                          <div className="text-sm font-medium text-gray-900">
                            {task.creator_name || 'Unknown'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-sm text-gray-900 max-w-xs line-clamp-2">
                        {task.completion_reply || 'No response'}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {(() => {
                        // Support both new format (completion_images array) and old format (completion_image_path)
                        const completionImages = task.completion_images && task.completion_images.length > 0
                          ? task.completion_images
                          : (task.completion_image_path ? [{ image_path: task.completion_image_path, thumbnail_path: task.completion_image_thumbnail_path }] : [])
                        
                        if (completionImages.length > 0) {
                          return (
                            <div className="flex items-center gap-1">
                              {completionImages.slice(0, 3).map((img, index) => {
                                const imagePath = img.thumbnail_path || img.image_path
                                const imageUrl = imagePath.startsWith('http') 
                                  ? imagePath 
                                  : `${window.location.origin}${imagePath}`
                                return (
                                  <img
                                    key={img.id || index}
                                    src={imageUrl}
                                    alt={`Completion image ${index + 1}`}
                                    className="h-8 w-8 rounded object-cover cursor-pointer hover:opacity-75 border border-gray-200"
                                    onClick={() => handleViewCompletionImage(task, index)}
                                    title={`Click to view image ${index + 1} of ${completionImages.length}`}
                                  />
                                )
                              })}
                              {completionImages.length > 3 && (
                                <span 
                                  className="h-8 w-8 rounded bg-gray-100 border border-gray-200 flex items-center justify-center text-xs font-medium text-gray-600 cursor-pointer hover:bg-gray-200"
                                  onClick={() => handleViewCompletionImage(task, 0)}
                                  title={`Click to view all ${completionImages.length} images`}
                                >
                                  +{completionImages.length - 3}
                                </span>
                              )}
                            </div>
                          )
                        }
                        return <span className="text-gray-400 text-sm">No image</span>
                      })()}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {getStatusBadge(task.status)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                      <button
                        onClick={() => handleViewTask(task)}
                        className="text-blue-600 hover:text-blue-900 transition-colors"
                      >
                        View Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Completion Image Lightbox Modal */}
      {completionImageModal && completionImageModal.images && completionImageModal.images.length > 0 && (
        <div
          className="fixed inset-0 bg-black bg-opacity-95 flex items-center justify-center z-[60] p-2"
          onClick={() => setCompletionImageModal(null)}
        >
          <div className="relative w-full h-full flex items-center justify-center">
            <button
              className="absolute top-4 right-4 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg"
              onClick={() => setCompletionImageModal(null)}
            >
              <X size={28} />
            </button>
            
            {/* Navigation Arrows */}
            {completionImageModal.images.length > 1 && (
              <>
                <button
                  className="absolute left-4 top-1/2 -translate-y-1/2 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg text-2xl font-bold"
                  onClick={(e) => {
                    e.stopPropagation()
                    const prevIndex = completionImageModal.index > 0 
                      ? completionImageModal.index - 1 
                      : completionImageModal.images.length - 1
                    setCompletionImageModal({ ...completionImageModal, index: prevIndex })
                  }}
                >
                  ←
                </button>
                <button
                  className="absolute right-4 top-1/2 -translate-y-1/2 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg text-2xl font-bold"
                  onClick={(e) => {
                    e.stopPropagation()
                    const nextIndex = completionImageModal.index < completionImageModal.images.length - 1 
                      ? completionImageModal.index + 1 
                      : 0
                    setCompletionImageModal({ ...completionImageModal, index: nextIndex })
                  }}
                >
                  →
                </button>
              </>
            )}
            
            {/* Image Counter */}
            {completionImageModal.images.length > 1 && (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 px-6 py-3 bg-black bg-opacity-70 text-white rounded-lg z-10 text-lg font-semibold">
                {completionImageModal.index + 1} / {completionImageModal.images.length}
              </div>
            )}
            
            {(() => {
              const currentImage = completionImageModal.images[completionImageModal.index]
              const imagePath = currentImage.image_path
              const imageUrl = imagePath.startsWith('http')
                ? imagePath
                : `${window.location.origin}${imagePath}`
              
              return (
                <img
                  src={imageUrl}
                  alt={`Completion image ${completionImageModal.index + 1} full size`}
                  className="max-w-[95vw] max-h-[95vh] w-auto h-auto object-contain rounded-lg mx-auto"
                  onClick={(e) => e.stopPropagation()}
                />
              )
            })()}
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
            // Update the task in the list
            setSubmittedTasks(prev =>
              prev.map(task => (task.id === updatedTask.id ? updatedTask : task))
            )
            setShowTaskModal(false)
            setSelectedTask(null)
          }}
          onDelete={() => {
            // Remove from list if deleted
            setSubmittedTasks(prev => prev.filter(task => task.id !== selectedTask.id))
            setShowTaskModal(false)
            setSelectedTask(null)
          }}
          readOnly={true} // Employee can only view, not edit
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

