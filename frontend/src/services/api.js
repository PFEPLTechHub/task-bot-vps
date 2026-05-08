export async function fetchTasks(status, token, scope) {
  const params = new URLSearchParams()
  if (status) params.set('status', status)
  if (scope) params.set('scope', scope)
  if (token) params.set('token', token)
  const query = params.toString() ? `?${params.toString()}` : ''
  const response = await fetch(`/api/tasks${query}`)
  if (response.status === 401) {
    throw new Error('UNAUTHORIZED')
  }
  return response.json()
}

/**
 * Search tasks (optimized for large datasets)
 * @param {string} token - Auth token
 * @param {Object} params - Search parameters
 * @param {string} params.q - Search query
 * @param {string} params.status - Status filter
 * @param {string} params.scope - Scope (team/unified/cc)
 * @param {number} params.limit - Results limit (max 500)
 * @param {number} params.offset - Pagination offset
 * @returns {Promise<Object>} - Search results with tasks array
 */
export async function searchTasks(token, params = {}) {
  const {
    q = '',
    status = null,
    scope = 'unified',
    limit = 100,
    offset = 0
  } = params;

  const queryParams = new URLSearchParams({
    token,
    q: q.trim(),
    limit: Math.min(limit, 500).toString(),
    offset: offset.toString()
  });

  if (status) {
    queryParams.append('status', status);
  }
  if (scope) {
    queryParams.append('scope', scope);
  }

  const response = await fetch(`/api/tasks/search?${queryParams.toString()}`);
  
  if (response.status === 401) {
    throw new Error('UNAUTHORIZED');
  }
  
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Search failed' }));
    throw new Error(error.error || 'Search failed');
  }

  return response.json();
}

export async function fetchTaskById(taskId, token) {
  const params = new URLSearchParams()
  if (token) params.set('token', token)
  const query = params.toString() ? `?${params.toString()}` : ''
  const response = await fetch(`/api/tasks/${taskId}${query}`)
  if (response.status === 401) {
    throw new Error('UNAUTHORIZED')
  }
  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`)
  }
  return response.json()
}

export async function fetchNotes(token) {
  const params = new URLSearchParams()
  if (token) params.set('token', token)
  const query = params.toString() ? `?${params.toString()}` : ''
  const response = await fetch(`/api/notes${query}`)
  if (response.status === 401) {
    throw new Error('UNAUTHORIZED')
  }
  return response.json()
}

export async function fetchTeam(token, scope = 'unified') {
  const params = new URLSearchParams()
  if (token) params.set('token', token)
  if (scope) params.set('scope', scope)
  const query = params.toString() ? `?${params.toString()}` : ''
  const response = await fetch(`/api/team${query}`)
  if (response.status === 401) {
    throw new Error('UNAUTHORIZED')
  }
  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`)
  }
  return response.json()
}

export async function fetchAllUsers(token) {
  const params = new URLSearchParams()
  if (token) params.set('token', token)
  const query = params.toString() ? `?${params.toString()}` : ''
  const response = await fetch(`/api/users${query}`)
  if (response.status === 401) {
    throw new Error('UNAUTHORIZED')
  }
  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`)
  }
  const data = await response.json()
  // Handle both { users: [...] } and direct array formats
  return data.users || data
}

export async function fetchProjects(token) {
  const params = new URLSearchParams()
  if (token) params.set('token', token)
  const query = params.toString() ? `?${params.toString()}` : ''
  const response = await fetch(`/api/projects${query}`)
  if (response.status === 401) {
    throw new Error('UNAUTHORIZED')
  }
  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`)
  }
  const data = await response.json()
  // Handle both old format (array) and new format (object with projects array)
  return data.projects || data
}

export async function createBulkTasks(tasks, token) {
  const response = await fetch('/api/tasks/bulk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tasks, token })
  })
  
  const data = await response.json()
  
  if (!response.ok) {
    throw new Error(data.error || 'Failed to create tasks')
  }
  
  return data
}

export async function searchUsers(query, token, limit = 10) {
  const params = new URLSearchParams()
  if (query) params.set('q', query)
  if (limit) params.set('limit', limit)
  if (token) params.set('token', token)
  const queryString = params.toString()
  const response = await fetch(`/api/users/search${queryString ? `?${queryString}` : ''}`)
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    throw new Error(data.error || 'Failed to search users')
  }
  return response.json()
}

export async function fetchApprovalTasks(token, { status = 'pending_approval', excludeNoPerson = true } = {}) {
  const params = new URLSearchParams()
  if (status) params.set('status', status)
  if (excludeNoPerson) params.set('exclude_no_person', '1')
  if (token) params.set('token', token)
  const queryString = params.toString()
  const response = await fetch(`/api/task-approvals${queryString ? `?${queryString}` : ''}`)
  if (response.status === 401) {
    throw new Error('UNAUTHORIZED')
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    throw new Error(data.error || 'Failed to fetch approval tasks')
  }
  return response.json()
}

export async function fetchEmployeeSubmissions(token, { status = 'pending_approval' } = {}) {
  const params = new URLSearchParams()
  if (status) params.set('status', status)
  if (token) params.set('token', token)
  const queryString = params.toString()
  const response = await fetch(`/api/employee-submissions${queryString ? `?${queryString}` : ''}`)
  if (response.status === 401) {
    throw new Error('UNAUTHORIZED')
  }
  if (response.status === 403) {
    throw new Error('FORBIDDEN')
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    throw new Error(data.error || 'Failed to fetch employee submissions')
  }
  return response.json()
}

export async function createProject(projectData, token) {
  const response = await fetch('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...projectData, token })
  })
  
  const data = await response.json()
  
  if (!response.ok) {
    throw new Error(data.error || 'Failed to create project')
  }
  
  // Backend returns { success: true, project }, so we need to return the project
  return data.project
}

export async function fetchAdminOverview(token) {
  const params = new URLSearchParams()
  if (token) params.set('token', token)
  const query = params.toString() ? `?${params.toString()}` : ''
  const response = await fetch(`/api/admin/overview${query}`)
  if (!response.ok) return { allowed: false }
  return response.json()
}

export async function checkWebUserIdAvailability(webUserId, excludeId, excludeType, token) {
  const params = new URLSearchParams()
  if (webUserId) params.set('web_user_id', webUserId)
  if (excludeId) params.set('exclude_id', excludeId)
  if (excludeType) params.set('exclude_type', excludeType)
  if (token) params.set('token', token)
  const query = params.toString() ? `?${params.toString()}` : ''
  const response = await fetch(`/api/admin/check-web-user-id${query}`)
  if (!response.ok) return { available: false, message: 'Failed to check ID' }
  return response.json()
}

// ============================================================
// USER PROFILE API FUNCTIONS
// ============================================================

export async function getUserProfile(token) {
  const params = new URLSearchParams()
  if (token) params.set('token', token)
  const query = params.toString() ? `?${params.toString()}` : ''
  const response = await fetch(`/api/user/profile${query}`)
  if (!response.ok) {
    const data = await response.json()
    throw new Error(data.error || 'Failed to load profile')
  }
  return response.json()
}

export async function updateUserCredentials(payload, token) {
  const response = await fetch('/api/user/profile/credentials', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, token })
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Failed to update credentials')
  return data
}

export async function uploadProfileImage(imageFile, token) {
  const response = await fetch('/api/user/profile/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageFile, token })
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Failed to upload profile image')
  return data
}

export async function deleteProfileImage(token) {
  const response = await fetch('/api/user/profile/image', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token })
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Failed to delete profile image')
  return data
}

export async function createAdminInvite(payload, token) {
  const response = await fetch('/api/admin/invite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, token })
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Failed to create invite')
  return data
}

export async function assignInvitedToManager(invitedId, managerId, token) {
  const response = await fetch(`/api/admin/invited/${invitedId}/assign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ manager_id: managerId, token })
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Failed to assign invited user')
  return data
}

export async function saveInvitedNonTeam(payload, token) {
  const response = await fetch('/api/admin/invited/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, token })
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Failed to save')
  return data
}

export async function createManagerInvite(payload, token) {
  const response = await fetch('/api/admin/invite-manager', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, token })
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Failed to invite manager')
  return data
}

export async function updateInvitedUser(invitedId, payload, token) {
  const response = await fetch(`/api/admin/invited/${invitedId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, token })
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Failed to update user')
  return data
}

export async function deleteInvitedUser(invitedId, token) {
  const response = await fetch(`/api/admin/invited/${invitedId}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token })
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Failed to delete user')
  return data
}

export async function updateUser(userId, payload, token) {
  const response = await fetch(`/api/admin/users/${userId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, token })
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Failed to update user')
  return data
}

export async function submitDayUpdate(payload, token) {
  const response = await fetch('/api/day-updates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, token })
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Failed to submit day update')
  return data
}

export async function distributeTask(taskData, token) {
  const response = await fetch('/api/tasks/distribute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...taskData, token })
  })
  
  const data = await response.json()
  
  if (!response.ok) {
    throw new Error(data.error || 'Failed to distribute task')
  }
  
  return data
}

export async function createBulkInvites(invites, token) {
  const response = await fetch('/api/admin/bulk-invite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ invites, token })
  })
  
  const data = await response.json()
  
  if (!response.ok) {
    throw new Error(data.error || 'Failed to create bulk invites')
  }
  
  return data
}

export async function validateBulkData(data, token) {
  const response = await fetch('/api/admin/bulk-validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data, token })
  })
  
  const result = await response.json()
  
  if (!response.ok) {
    throw new Error(result.error || 'Failed to validate bulk data')
  }
  
  return result
}

// ==================== MAINTENANCE MODE API ====================

export async function getMaintenanceStatus() {
  const response = await fetch('/api/maintenance/status')
  return response.json()
}

export async function enableMaintenanceMode(token, message) {
  const response = await fetch('/api/maintenance/enable', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, message })
  })
  
  const data = await response.json()
  
  if (!response.ok) {
    throw new Error(data.error || 'Failed to enable maintenance mode')
  }
  
  return data
}

export async function disableMaintenanceMode(token) {
  const response = await fetch('/api/maintenance/disable', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token })
  })
  
  const data = await response.json()
  
  if (!response.ok) {
    throw new Error(data.error || 'Failed to disable maintenance mode')
  }
  
  return data
}

export async function updateMaintenanceMessage(token, message) {
  const response = await fetch('/api/maintenance/message', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, message })
  })
  
  const data = await response.json()
  
  if (!response.ok) {
    throw new Error(data.error || 'Failed to update maintenance message')
  }
  
  return data
}

export async function scheduleMaintenanceMode(token, minutes, message) {
  const response = await fetch('/api/maintenance/schedule', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, minutes, message })
  })
  
  const data = await response.json()
  
  if (!response.ok) {
    throw new Error(data.error || 'Failed to schedule maintenance')
  }
  
  return data
}

export async function enableEmergencyMaintenance(token, message) {
  const response = await fetch('/api/maintenance/emergency', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, message })
  })
  
  const data = await response.json()
  
  if (!response.ok) {
    throw new Error(data.error || 'Failed to enable emergency maintenance')
  }
  
  return data
}

export async function cancelScheduledMaintenance(token) {
  const response = await fetch('/api/maintenance/cancel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token })
  })
  
  const data = await response.json()
  
  if (!response.ok) {
    throw new Error(data.error || 'Failed to cancel maintenance')
  }
  
  return data
}

// Task Manager/Tracker API functions
// Task managers and stages are now stored in the database

export async function getTaskManagers(token) {
  try {
    const params = new URLSearchParams()
    if (token) params.set('token', token)
    const query = params.toString() ? `?${params.toString()}` : ''
    
    const response = await fetch(`/api/task-managers${query}`)
    if (response.status === 401) {
      throw new Error('UNAUTHORIZED')
    }
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      throw new Error(errorData.error || 'Failed to fetch task managers')
    }
    
    return await response.json()
  } catch (error) {
    console.error('Error loading task managers:', error)
    throw error
  }
}

export async function saveTaskManager(taskManager, token) {
  try {
    const isUpdate = taskManager.id && typeof taskManager.id === 'number'
    const url = isUpdate 
      ? `/api/task-managers/${taskManager.id}`
      : '/api/task-managers'
    
    const method = isUpdate ? 'PUT' : 'POST'
    
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: taskManager.name,
        description: taskManager.description,
        token
      })
    })
    
    if (response.status === 401) {
      throw new Error('UNAUTHORIZED')
    }
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      throw new Error(errorData.error || 'Failed to save task manager')
    }
    
    return await response.json()
  } catch (error) {
    console.error('Error saving task manager:', error)
    throw error
  }
}

export async function deleteTaskManager(taskManagerId, token) {
  try {
    const params = new URLSearchParams()
    if (token) params.set('token', token)
    const query = params.toString() ? `?${params.toString()}` : ''
    
    const response = await fetch(`/api/task-managers/${taskManagerId}${query}`, {
      method: 'DELETE'
    })
    
    if (response.status === 401) {
      throw new Error('UNAUTHORIZED')
    }
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      throw new Error(errorData.error || 'Failed to delete task manager')
    }
    
    return await response.json()
  } catch (error) {
    console.error('Error deleting task manager:', error)
    throw error
  }
}

export async function getTaskManagerStages(taskManagerId, token) {
  try {
    const params = new URLSearchParams()
    if (token) params.set('token', token)
    const query = params.toString() ? `?${params.toString()}` : ''
    
    const response = await fetch(`/api/task-managers/${taskManagerId}/stages${query}`)
    if (response.status === 401) {
      throw new Error('UNAUTHORIZED')
    }
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      throw new Error(errorData.error || 'Failed to fetch stages')
    }
    
    return await response.json()
  } catch (error) {
    console.error('Error loading stages:', error)
    throw error
  }
}

export async function saveTaskManagerStage(taskManagerId, stage, token) {
  try {
    const isUpdate = stage.id && typeof stage.id === 'number'
    const url = isUpdate
      ? `/api/task-managers/${taskManagerId}/stages/${stage.id}`
      : `/api/task-managers/${taskManagerId}/stages`
    
    const method = isUpdate ? 'PUT' : 'POST'
    
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: stage.name,
        order: stage.order,
        enable_tracker: stage.enable_tracker,
        token
      })
    })
    
    if (response.status === 401) {
      throw new Error('UNAUTHORIZED')
    }
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      throw new Error(errorData.error || 'Failed to save stage')
    }
    
    return await response.json()
  } catch (error) {
    console.error('Error saving stage:', error)
    throw error
  }
}

export async function deleteTaskManagerStage(taskManagerId, stageId, token) {
  try {
    const params = new URLSearchParams()
    if (token) params.set('token', token)
    const query = params.toString() ? `?${params.toString()}` : ''
    
    const response = await fetch(`/api/task-managers/${taskManagerId}/stages/${stageId}${query}`, {
      method: 'DELETE'
    })
    
    if (response.status === 401) {
      throw new Error('UNAUTHORIZED')
    }
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      throw new Error(errorData.error || 'Failed to delete stage')
    }
    
    return await response.json()
  } catch (error) {
    console.error('Error deleting stage:', error)
    throw error
  }
}

export async function getTaskManagerTasks(taskManagerId, token) {
  // Get all tasks with the TaskManager tag using dedicated endpoint
  // This endpoint bypasses user filtering to show ALL tasks in the Task Manager
  try {
    const params = new URLSearchParams()
    if (token) params.set('token', token)
    const query = params.toString() ? `?${params.toString()}` : ''
    
    const response = await fetch(`/api/task-manager/${taskManagerId}/tasks${query}`)
    if (response.status === 401) {
      throw new Error('UNAUTHORIZED')
    }
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      throw new Error(errorData.error || 'Failed to fetch task manager tasks')
    }
    
    const data = await response.json()
    const managerTasks = data.tasks || []
    
    // Tasks are already sorted by stage_id and task_order from backend
    return managerTasks.map(task => {
      const match = task.description?.match(/\[TaskManager:(\d+)\s+Stage:(\d+)\s+Task\]/)
      const stageId = match ? parseInt(match[2]) : null
      const cleanDescription = task.description?.replace(/\s*\[TaskManager:\d+\s+Stage:\d+\s+Task\]\s*$/, '').trim() || task.description
      
      return {
        ...task,
        stage_id: stageId,
        description: cleanDescription,
        assign_to_id: task.employee_id,
        assign_to_name: task.employee_name || task.employee_first_name || task.employee_username,
        assigned_by_id: task.assigned_by,
        assigned_by_name: task.creator_name || task.creator_first_name || task.creator_username,
        is_completed: task.status === 'completed',
        completed_at: task.completed_at,
        // Preserve and normalize priority
        priority: task.priority ? String(task.priority).toLowerCase() : (task.priority || null),
        // Preserve task_order for sorting
        task_order: task.task_order || 0,
        // Preserve image fields (multiple images - new format)
        images: task.images || (task.image_path ? [{ id: null, image_path: task.image_path, thumbnail_path: task.image_thumbnail_path }] : []),
        // Backward compatibility: single image fields
        image_path: task.image_path,
        image_thumbnail_path: task.image_thumbnail_path,
        image_uploaded_at: task.image_uploaded_at
      }
    })
  } catch (error) {
    console.error('Error loading task manager tasks:', error)
    return []
  }
}

export async function createTaskManagerTask(taskManagerId, stageId, taskData, token) {
  // Create task using bulk API with stage tag
  const stageName = await getStageName(taskManagerId, stageId, token)
  const tag = ` [TaskManager:${taskManagerId} Stage:${stageId} Task]`
  const descriptionWithTag = taskData.description.trim() + tag
  
  const taskPayload = {
    assignee_user_id: taskData.assign_to_id || null,
    assignee_name: taskData.assign_to_name || null,
    employee_id: taskData.assign_to_id || null,
    description: descriptionWithTag,
    due_date: taskData.due_date || null,
    priority: taskData.priority || null,
    project_id: taskData.project_id || null,
    cc_users: taskData.cc_user_ids || [],
    // Multiple images (new format)
    images: taskData.imageFiles && taskData.imageFiles.length > 0 ? taskData.imageFiles : undefined,
    // Backward compatibility: single image
    image_data: taskData.image || (taskData.imageFiles && taskData.imageFiles.length === 1 ? taskData.imageFiles[0].data : null),
    image_name: taskData.image_name || (taskData.imageFiles && taskData.imageFiles.length === 1 ? taskData.imageFiles[0].name : null)
  }
  
  const result = await createBulkTasks([taskPayload], token)
  
  if (result.created > 0 && result.tasks && result.tasks.length > 0) {
    const createdTask = result.tasks[0]
    return {
      ...createdTask,
      stage_id: stageId,
      description: taskData.description.trim(),
      assign_to_id: taskData.assign_to_id,
      assign_to_name: taskData.assign_to_name,
      assigned_by_id: createdTask.assigned_by,
      assigned_by_name: createdTask.creator_name,
      is_completed: false,
      completed_at: null
    }
  }
  
  throw new Error('Failed to create task')
}

export async function updateTaskManagerTask(taskManagerId, taskId, taskData, token) {
  // Get the task first to preserve the stage tag
  try {
    const allTasks = await fetchTasks(null, token, 'team')
    const task = allTasks.tasks?.find(t => t.id === taskId)
    
    if (task) {
      // Extract stage_id from existing tag if present
      const match = task.description?.match(/\[TaskManager:(\d+)\s+Stage:(\d+)\s+Task\]/)
      const stageId = match ? parseInt(match[2]) : null
      
      // If description is being updated and doesn't have tag, add it
      if (taskData.description && stageId) {
        const hasTag = taskData.description.includes('[TaskManager:')
        if (!hasTag) {
          const tag = ` [TaskManager:${taskManagerId} Stage:${stageId} Task]`
          taskData.description = taskData.description.trim() + tag
        }
      }
    }
  } catch (error) {
    console.error('Error fetching task for update:', error)
    // Continue with update even if fetch fails
  }
  
  // Update task using existing API
  const response = await fetch(`/api/tasks/${taskId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...taskData,
      token
    })
  })
  
  const data = await response.json()
  
  if (!response.ok) {
    throw new Error(data.error || 'Failed to update task')
  }
  
  return data
}

export async function deleteTaskManagerTask(taskManagerId, taskId, token) {
  const response = await fetch(`/api/tasks/${taskId}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token })
  })
  
  const data = await response.json()
  
  if (!response.ok) {
    throw new Error(data.error || 'Failed to delete task')
  }
  
  return data
}

export async function getStageName(taskManagerId, stageId, token) {
  const stages = await getTaskManagerStages(taskManagerId, token)
  const stage = stages.find(s => s.id === stageId)
  return stage?.name || `Stage ${stageId}`
}

export async function submitTaskCompletion(taskId, completionData, token) {
  const response = await fetch(`/api/tasks/${taskId}/submit-completion`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...completionData,
      token
    })
  })
  
  const data = await response.json()
  
  if (!response.ok) {
    throw new Error(data.error || 'Failed to submit task completion')
  }
  
  return data
}