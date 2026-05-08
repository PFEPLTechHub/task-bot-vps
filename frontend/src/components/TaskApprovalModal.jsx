import React, { useState } from 'react'
import { X, CheckCircle, XCircle, MessageSquare, Image as ImageIcon, User, Calendar, AlertCircle } from 'lucide-react'

// Utility function to clean task descriptions by removing internal tags
const cleanTaskDescription = (description) => {
  if (!description || typeof description !== 'string') return description || ''
  // Remove [TaskManager:ID Stage:ID Task] tag from end of description
  return description.replace(/\s*\[TaskManager:\d+\s+Stage:\d+\s+Task\]\s*$/g, '').trim() || description
}

export function TaskApprovalModal({ 
  task, 
  onClose, 
  onApprove, 
  onReject, 
  token, 
  showToast 
}) {
  const [isProcessing, setIsProcessing] = useState(false)
  const [rejectionReason, setRejectionReason] = useState('')
  const [showRejectForm, setShowRejectForm] = useState(false)
  const [showCompletionImageModal, setShowCompletionImageModal] = useState(null) // { index, images } or null

  const handleApprove = async () => {
    setIsProcessing(true)
    try {
      const response = await fetch(`/api/tasks/${task.id}/approve-completion?token=${token}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({})
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to approve completion')
      }

      showToast('success', 'Approval Successful', 'Task completion has been approved')
      onApprove()
      onClose()
    } catch (error) {
      console.error('Error approving completion:', error)
      showToast('error', 'Approval Failed', error.message || 'Failed to approve task completion')
    } finally {
      setIsProcessing(false)
    }
  }

  const handleReject = async () => {
    if (!rejectionReason.trim()) {
      showToast('error', 'Validation Error', 'Please provide a reason for rejection')
      return
    }

    setIsProcessing(true)
    try {
      const response = await fetch(`/api/tasks/${task.id}/reject-completion?token=${token}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ 
          rejection_reason: rejectionReason.trim()
        })
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to reject completion')
      }

      showToast('success', 'Rejection Successful', 'Task completion has been rejected')
      onReject()
      onClose()
    } catch (error) {
      console.error('Error rejecting completion:', error)
      showToast('error', 'Rejection Failed', error.message || 'Failed to reject task completion')
    } finally {
      setIsProcessing(false)
    }
  }

  const formatDate = (dateString) => {
    if (!dateString) return 'No due date'
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    })
  }

  if (!task) return null

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-4xl max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-yellow-100 rounded-full flex items-center justify-center">
              <MessageSquare size={20} className="text-yellow-600" />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-gray-900">Review Task Completion</h2>
              <p className="text-sm text-gray-500">Approve or reject employee's completion submission</p>
            </div>
          </div>
          <button
            className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            onClick={onClose}
            disabled={isProcessing}
          >
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto max-h-[calc(90vh-140px)]">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Left Column - Task Details */}
            <div className="space-y-6">
              {/* Task Information */}
              <div className="bg-gray-50 rounded-lg p-4">
                <h3 className="font-medium text-gray-900 mb-3">Task Information</h3>
                <div className="space-y-2 text-sm">
                  <div className="flex items-center gap-2">
                    <User size={16} className="text-gray-400" />
                    <span className="text-gray-600">Employee:</span>
                    <span className="font-medium">{task.employee_name || 'Unknown'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Calendar size={16} className="text-gray-400" />
                    <span className="text-gray-600">Due Date:</span>
                    <span className="font-medium">{formatDate(task.due_date)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-gray-600">Priority:</span>
                    <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                      task.priority === 'high' ? 'bg-red-100 text-red-800' :
                      task.priority === 'medium' ? 'bg-yellow-100 text-yellow-800' :
                      task.priority === 'low' ? 'bg-green-100 text-green-800' :
                      'bg-gray-100 text-gray-800'
                    }`}>
                      {task.priority || 'None'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Task Description */}
              <div>
                <h3 className="font-medium text-gray-900 mb-3">Task Description</h3>
                <div className="bg-white border border-gray-200 rounded-lg p-4">
                  <p className="text-sm text-gray-700 whitespace-pre-wrap break-words">{cleanTaskDescription(task.description)}</p>
                </div>
              </div>

              {/* Employee Reply */}
              <div>
                <h3 className="font-medium text-gray-900 mb-3">Employee Completion Reply</h3>
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <p className="text-sm text-gray-800 whitespace-pre-wrap break-words">{task.completion_reply}</p>
                </div>
              </div>
            </div>

            {/* Right Column - Completion Image and Actions */}
            <div className="space-y-6">
              {/* Completion Images */}
              <div>
                <h3 className="font-medium text-gray-900 mb-3">
                  Completion Attachments {(() => {
                    const completionImages = task.completion_images && task.completion_images.length > 0
                      ? task.completion_images
                      : (task.completion_image_path ? [{ image_path: task.completion_image_path, thumbnail_path: task.completion_image_thumbnail_path }] : [])
                    return completionImages.length > 0 ? `(${completionImages.length})` : ''
                  })()}
                </h3>
                {(() => {
                  // Support both new format (completion_images array) and old format (completion_image_path)
                  const completionImages = task.completion_images && task.completion_images.length > 0
                    ? task.completion_images
                    : (task.completion_image_path ? [{ image_path: task.completion_image_path, thumbnail_path: task.completion_image_thumbnail_path }] : [])
                  
                  if (completionImages.length > 0) {
                    return (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                          {completionImages.map((img, index) => {
                            const imagePath = img.thumbnail_path || img.image_path
                            const fullImagePath = img.image_path
                            const imageUrl = imagePath.startsWith('http') 
                              ? imagePath 
                              : `${window.location.origin}${imagePath}`
                            const fullImageUrl = fullImagePath.startsWith('http')
                              ? fullImagePath
                              : `${window.location.origin}${fullImagePath}`
                            
                            return (
                              <div
                                key={img.id || index}
                                className="relative rounded-lg overflow-hidden border border-gray-200 cursor-pointer hover:opacity-90 transition-opacity group"
                                onClick={() => {
                                  setShowCompletionImageModal({ index, images: completionImages })
                                }}
                              >
                                <img
                                  src={imageUrl}
                                  alt={`Completion attachment ${index + 1}`}
                                  className="w-full h-48 object-cover"
                                />
                                <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-10 transition-all flex items-center justify-center">
                                  <span className="text-white font-medium opacity-0 group-hover:opacity-100 text-sm">
                                    Click to view full size
                                  </span>
                                </div>
                                {completionImages.length > 1 && (
                                  <span className="absolute top-2 right-2 px-2 py-1 bg-blue-600 text-white text-xs rounded">
                                    {index + 1} / {completionImages.length}
                                  </span>
                                )}
                              </div>
                            )
                          })}
                        </div>
                        <p className="text-xs text-gray-500 text-center">
                          Click any image to view full size
                        </p>
                      </div>
                    )
                  }
                  return (
                    <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
                      <ImageIcon size={48} className="text-gray-400 mx-auto mb-3" />
                      <p className="text-sm text-gray-500">No image provided</p>
                    </div>
                  )
                })()}
              </div>

              {/* Approval Actions */}
              <div className="space-y-4">
                <h3 className="font-medium text-gray-900">Review Decision</h3>
                
                {!showRejectForm ? (
                  <div className="space-y-3">
                    <button
                      onClick={handleApprove}
                      disabled={isProcessing}
                      className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <CheckCircle size={20} />
                      Approve Completion
                    </button>
                    
                    <button
                      onClick={() => setShowRejectForm(true)}
                      disabled={isProcessing}
                      className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <XCircle size={20} />
                      Reject Completion
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Reason for Rejection *
                      </label>
                      <textarea
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        rows={3}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent resize-none"
                        placeholder="Please provide specific feedback on what needs to be changed..."
                        disabled={isProcessing}
                      />
                    </div>
                    
                    <div className="flex gap-3">
                      <button
                        onClick={handleReject}
                        disabled={isProcessing || !rejectionReason.trim()}
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <XCircle size={18} />
                        {isProcessing ? 'Rejecting...' : 'Reject with Reason'}
                      </button>
                      
                      <button
                        onClick={() => setShowRejectForm(false)}
                        disabled={isProcessing}
                        className="px-4 py-2 text-gray-700 bg-gray-100 border border-gray-300 rounded-lg hover:bg-gray-200 transition-colors disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Processing Indicator */}
              {isProcessing && (
                <div className="flex items-center justify-center gap-2 p-4 bg-blue-50 border border-blue-200 rounded-lg">
                  <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                  <span className="text-sm text-blue-700">Processing...</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-gray-200 bg-gray-50">
          <div className="text-sm text-gray-500">
            Review the employee's completion details before making a decision
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
            disabled={isProcessing}
          >
            Close
          </button>
        </div>
      </div>

      {/* Completion Image Lightbox Modal */}
      {showCompletionImageModal && showCompletionImageModal.images && showCompletionImageModal.images.length > 0 && (
        <div 
          className="fixed inset-0 bg-black bg-opacity-95 flex items-center justify-center z-[60] p-2"
          onClick={() => setShowCompletionImageModal(null)}
        >
          <div className="relative w-full h-full flex items-center justify-center">
            <button
              className="absolute top-4 right-4 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg"
              onClick={() => setShowCompletionImageModal(null)}
            >
              <X size={28} />
            </button>
            
            {/* Navigation Arrows */}
            {showCompletionImageModal.images.length > 1 && (
              <>
                <button
                  className="absolute left-4 top-1/2 -translate-y-1/2 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg text-2xl font-bold"
                  onClick={(e) => {
                    e.stopPropagation()
                    const prevIndex = showCompletionImageModal.index > 0 
                      ? showCompletionImageModal.index - 1 
                      : showCompletionImageModal.images.length - 1
                    setShowCompletionImageModal({ ...showCompletionImageModal, index: prevIndex })
                  }}
                >
                  ←
                </button>
                <button
                  className="absolute right-4 top-1/2 -translate-y-1/2 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg text-2xl font-bold"
                  onClick={(e) => {
                    e.stopPropagation()
                    const nextIndex = showCompletionImageModal.index < showCompletionImageModal.images.length - 1 
                      ? showCompletionImageModal.index + 1 
                      : 0
                    setShowCompletionImageModal({ ...showCompletionImageModal, index: nextIndex })
                  }}
                >
                  →
                </button>
              </>
            )}
            
            {/* Image Counter */}
            {showCompletionImageModal.images.length > 1 && (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 px-6 py-3 bg-black bg-opacity-70 text-white rounded-lg z-10 text-lg font-semibold">
                {showCompletionImageModal.index + 1} / {showCompletionImageModal.images.length}
              </div>
            )}
            
            {(() => {
              const currentImage = showCompletionImageModal.images[showCompletionImageModal.index]
              const imagePath = currentImage.image_path
              const imageUrl = imagePath.startsWith('http')
                ? imagePath
                : `${window.location.origin}${imagePath}`
              
              return (
                <img 
                  src={imageUrl} 
                  alt={`Completion attachment ${showCompletionImageModal.index + 1} full size`}
                  className="max-w-[95vw] max-h-[95vh] w-auto h-auto object-contain rounded-lg mx-auto"
                  onClick={(e) => e.stopPropagation()}
                />
              )
            })()}
          </div>
        </div>
      )}
    </div>
  )
}
